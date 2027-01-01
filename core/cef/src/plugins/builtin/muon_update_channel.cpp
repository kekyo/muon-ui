/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "plugins/builtin/muon_update_channel.h"

#include "plugins/builtin/muon_builtin_completion.h"
#include "plugins/builtin/muon_builtin_environments.h"
#include "services/muon_service_transport.h"
#include <charconv>
#include <cstdlib>
#include <cstring>
#include <stdexcept>
#include <deque>
#include <map>
#include <memory>
#include <utility>

#ifdef _WIN32
#include <windows.h>
#endif

namespace muon_internal {

struct UpdateRequest {
  muon_completion_func completion;
  bool return_void;
  std::string watch_id;
};

struct UpdateWatch {
  std::string owner;
  muon_completion_func pending = nullptr;
};

// All continuations and plugin callbacks run on the browser dispatcher.
struct UpdateChannel {
  MuonServiceTransport transport;
  std::map<int, UpdateRequest> requests;
  std::map<std::string, UpdateWatch> watches;
  std::deque<std::string> writes;
  std::string latest;
  unsigned long long revision = 0;
  int serial = 0;
  bool closed = false;
  bool reading = false;
  bool writing = false;
  bool started = false;
  muon_plugin_stop_completion stop = nullptr;
  void* stop_data = nullptr;

  void FinishStop() {
    if (stop && !reading && !writing) std::exchange(stop, nullptr)(stop_data);
  }

  void Close() {
    if (!closed) {
      closed = true;
      transport.close();
      auto outstanding = std::move(requests);
      auto subscriptions = std::move(watches);
      for (auto& [id, request] : outstanding)
        CompleteMuonError(request.completion, "Launcher channel closed");
      for (auto& [id, watch] : subscriptions)
        if (watch.pending) CompleteMuonString(watch.pending, "null");
    }
    FinishStop();
  }

  std::string Event(const std::string& id) const {
    return "{\"id\":\"" + id + "\",\"revision\":" + std::to_string(revision) +
           ",\"state\":" + latest + "}";
  }

  void Receive(const std::string& line) {
    const auto space = line.find(' ');
    int id = -1;
    if (space == std::string::npos ||
        std::from_chars(line.data(), line.data() + space, id).ec != std::errc())
      throw std::runtime_error("Invalid launcher response");
    const auto payload = line.substr(space + 1);
    if (!id) {
      latest = payload;
      ++revision;
      for (auto& [watch_id, watch] : watches)
        if (watch.pending)
          CompleteMuonString(std::exchange(watch.pending, nullptr), Event(watch_id));
      return;
    }
    const auto entry = requests.extract(id);
    if (!entry) return;
    const auto& request = entry.mapped();
    if (!request.completion) return;
    if (payload == "null") {
      CompleteMuonError(request.completion, "Launcher refused the request");
    } else if (request.return_void) {
      CompleteMuonVoid(request.completion);
    } else if (!request.watch_id.empty()) {
      latest = payload;
      CompleteMuonString(request.completion, Event(request.watch_id));
    } else CompleteMuonString(request.completion, payload);
  }
};

static std::shared_ptr<UpdateChannel> channel;

static cardio::promise<void> ReadResponses(std::shared_ptr<UpdateChannel> state) {
  state->reading = true;
  std::string input;
  try {
    while (!state->closed) {
      auto chunk = co_await state->transport.read();
      if (chunk.empty()) break;
      input += chunk;
      if (input.size() > 65536) break;
      for (auto end = input.find('\n'); end != std::string::npos; end = input.find('\n')) {
        state->Receive(input.substr(0, end));
        input.erase(0, end + 1);
      }
    }
  } catch (const std::exception&) {
    // Closing the transport cancels outstanding I/O.
  }
  state->reading = false;
  state->Close();
}

static cardio::promise<void> WriteRequests(std::shared_ptr<UpdateChannel> state) {
  state->writing = true;
  try {
    while (!state->closed && !state->writes.empty()) {
      auto line = std::move(state->writes.front());
      state->writes.pop_front();
      co_await state->transport.write(std::move(line));
    }
  } catch (const std::exception&) {
    state->Close();
  }
  state->writing = false;
  state->FinishStop();
}

void OpenLauncherChannel() {
#if !defined(__APPLE__)
  const auto* text = std::getenv("MUON_UPDATE_CHANNEL");
  if (!text) return;
  std::uintptr_t value = 0;
  const auto end = text + std::strlen(text);
  const auto parsed = std::from_chars(text, end, value);
  if (parsed.ec != std::errc() || parsed.ptr != end || value < 3) return;
#ifdef _WIN32
  SetEnvironmentVariableW(L"MUON_UPDATE_CHANNEL", nullptr);
#else
  unsetenv("MUON_UPDATE_CHANNEL");
#endif
  auto state = std::make_shared<UpdateChannel>();
  state->transport = AdoptMuonLauncherTransport(value);
  channel = std::move(state);
#endif
}

bool HasLauncherChannel() { return channel != nullptr; }

static void Send(UpdateRequest request, const std::string& command) {
  if (!channel || channel->closed || command.size() > 8000 ||
      command.find_first_of("\r\n") != std::string::npos) {
    CompleteMuonError(request.completion, "Launcher channel unavailable");
    return;
  }
  auto state = channel;
  const auto id = ++state->serial;
  state->requests.emplace(id, std::move(request));
  state->writes.push_back(std::to_string(id) + " " + command + "\n");
  if (!state->reading) cardio::fire_and_forget(ReadResponses(state));
  if (!state->writing) cardio::fire_and_forget(WriteRequests(state));
}

void RequestLauncherUpdate(muon_completion_func completion, std::string command,
                           bool return_void) {
  Send({completion, return_void, {}}, command);
}

void WatchLauncherUpdate(muon_completion_func completion, const char* request,
                         const char* owner) {
  if (!channel || channel->closed || !owner || !*owner || !request) {
    CompleteMuonError(completion, "CEF update watch unavailable");
    return;
  }
  const std::string command(request);
  if (command == "open") {
    const auto id = std::to_string(channel->serial + 1);
    channel->watches.emplace(id, UpdateWatch{owner});
    Send({completion, false, id}, "get");
    return;
  }
  const auto end = command.find(' ', 6);
  const auto id = command.size() >= 6 ? command.substr(6, end - 6) : "";
  auto found = channel->watches.find(id);
  if (found == channel->watches.end() || found->second.owner != owner) {
    CompleteMuonError(completion, "Unknown CEF update watch");
    return;
  }
  if (command.starts_with("close ")) {
    auto pending = found->second.pending;
    channel->watches.erase(found);
    if (pending) CompleteMuonString(pending, "null");
    CompleteMuonString(completion, "null");
  } else if (command.starts_with("after ") && end != std::string::npos &&
             !found->second.pending) {
    if (command.substr(end + 1) != std::to_string(channel->revision))
      CompleteMuonString(completion, channel->Event(id));
    else found->second.pending = completion;
  } else CompleteMuonError(completion, "Invalid CEF update watch request");
}

void ReleaseLauncherWatches(const char* owner) {
  if (!channel || !owner) return;
  for (auto it = channel->watches.begin(); it != channel->watches.end();) {
    if (it->second.owner == owner) {
      const auto pending = it->second.pending;
      it = channel->watches.erase(it);
      if (pending) CompleteMuonString(pending, "null");
    } else ++it;
  }
}

void StopLauncherChannel(muon_plugin_stop_completion completion, void* data) {
  if (auto state = std::exchange(channel, nullptr)) {
    state->stop = completion;
    state->stop_data = data;
    state->Close();
  } else completion(data);
}

}  // namespace muon_internal

void NotifyMuonLauncherStarted() {
  const auto& channel = muon_internal::channel;
  if (!channel || channel->started) return;
  channel->started = true;
  const auto runtime = GetMuonLoadedCef();
  muon_internal::RequestLauncherUpdate(nullptr,
      "started " + runtime.version + " " + runtime.api_hash);
}
