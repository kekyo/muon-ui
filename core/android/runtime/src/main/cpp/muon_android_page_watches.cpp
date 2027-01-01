/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "muon_android_page_watches.h"
#include "muon_android_file_watch.h"
#include "muon_android_utf.h"
#include "muon_cardio_post.h"

#include <stdexcept>

struct PendingWatchCall {
  cardio::cancellation_source cancel;
  std::string starting_token;
};

struct PageWatchLease {
  std::shared_ptr<MuonAndroidFileWatch> watch;
  std::shared_ptr<PendingWatchCall> waiting;
};

struct MuonAndroidPageWatches {
  std::shared_ptr<cardio::dispatcher_host_android_auto> dispatcher;
  std::function<void(std::function<void()>)> submit;
  std::map<std::string, std::shared_ptr<PageWatchLease>> leases;
  std::map<uint32_t, std::shared_ptr<PendingWatchCall>> calls;
  uint64_t next = 1;
};

std::shared_ptr<MuonAndroidPageWatches> CreateMuonAndroidPageWatches(
    std::shared_ptr<cardio::dispatcher_host_android_auto> dispatcher, std::function<void(std::function<void()>)> submit) {
  auto state = std::make_shared<MuonAndroidPageWatches>();
  state->dispatcher = std::move(dispatcher);
  state->submit = std::move(submit);
  return state;
}

size_t CountMuonAndroidPageWatches(const std::shared_ptr<MuonAndroidPageWatches>& state) {
  return state ? state->leases.size() : 0;
}

void CancelMuonAndroidPageWatch(const std::shared_ptr<MuonAndroidPageWatches>& state, uint32_t id) {
  if (!state) return;
  auto removed = state->calls.extract(id);
  if (removed) {
    const auto& call = removed.mapped();
    if (!call->starting_token.empty()) state->leases.erase(call->starting_token);
    call->cancel.cancel();
  }
}

void CloseMuonAndroidPageWatches(const std::shared_ptr<MuonAndroidPageWatches>& state) {
  if (!state) return;
  state->leases.clear();
  state->submit = {};
  auto calls = std::move(state->calls);
  for (const auto& call : calls) call.second->cancel.cancel();
}

template<class Work>
static cardio::promise<std::invoke_result_t<Work>> OnFileWorker(MuonAndroidPageWatches& state, cardio::cancellation cancel, Work work) {
  auto source = std::make_shared<cardio::promise_source<std::invoke_result_t<Work>>>();
  auto result = source->get_promise();
  state.submit([source, cancel = std::move(cancel), work = std::move(work)] {
    try {
      cancel.throw_if_cancellation_requested();
      source->resolve(work());
    }
    catch (...) { source->reject(std::current_exception()); }
  });
  return result;
}

static std::string EventsJson(const std::vector<MuonAndroidFileWatchEvent>& events) {
  std::string json = "{\"events\":[";
  for (const auto& event : events) {
    if (json.back() != '[') json += ',';
    json += "{\"eventType\":";
    muon_internal::AppendJsonString(&json, event.event_type);
    json += ",\"filename\":";
    if (event.filename) {
      MuonAndroidValidateUtf8(*event.filename);
      muon_internal::AppendJsonString(&json, *event.filename);
    } else json += "null";
    json += '}';
  }
  return json + "]}";
}

static void Reply(const MuonRpcHostCompletion& complete, MuonRpcCallResult& result, std::string json) {
  result.success = true;
  result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
  result.value.string_value = std::move(json);
  complete(result);
}

static cardio::promise<void> RunWatch(std::shared_ptr<MuonAndroidPageWatches> state,
    std::shared_ptr<PageWatchLease> lease, std::shared_ptr<PendingWatchCall> call,
    std::string path, MuonRpcCallResult result, MuonRpcHostCompletion complete) {
  const bool starting = !path.empty();
  const auto cancel = call->cancel.get_cancellation();
  std::string json;
  try {
    if (starting) {
      auto ready = OnFileWorker(*state, cancel, [path, cancel] { return OpenMuonAndroidFileWatch(path, cancel); });
      auto watch = co_await ready;
      cancel.throw_if_cancellation_requested();
      lease->watch = std::move(watch);
      json = "{}";
    } else {
      while (true) {
        co_await WaitMuonAndroidFileWatch(lease->watch, cancel);
        if (cancel.is_cancellation_requested()) break;
        auto ready = OnFileWorker(*state, cancel, [watch = lease->watch, cancel] { return ReadMuonAndroidFileWatch(watch, cancel); });
        auto events = co_await ready;
        if (cancel.is_cancellation_requested()) break;
        if (!events.empty()) {
          json = EventsJson(events);
          break;
        }
      }
    }
  } catch (const std::exception& error) {
    result.error_message = error.what();
  }
  lease->waiting.reset();
  if (cancel.is_cancellation_requested() || !result.error_message.empty()) {
    if (starting) state->leases.erase(call->starting_token);
    if (result.error_message.empty()) result.error_message = "Android filesystem watcher was closed";
  }
  const auto found = state->calls.find(result.call_id);
  if (found != state->calls.end() && found->second == call) {
    state->calls.erase(found);
    if (result.error_message.empty()) Reply(complete, result, std::move(json));
    else complete(result);
  }
}

void InvokeMuonAndroidPageWatch(const std::shared_ptr<MuonAndroidPageWatches>& state,
    const std::string& directory, const MuonRpcCallRequest& request, const MuonAndroidWireMessage& message,
    MuonRpcHostCompletion complete) {
  MuonRpcCallResult result;
  result.owner = request.owner;
  result.call_id = request.call_id;
  try {
    auto* args = yyjson_obj_get(yyjson_doc_get_root(message.document.get()), "arguments");
    if (yyjson_arr_size(args) != 1 || !message.attachments.empty()) throw std::invalid_argument("Invalid watch arguments");
    auto* options = yyjson_arr_get_first(args);
    const auto operation = MuonAndroidWireString(options, "operation");
    auto token = MuonAndroidWireString(options, "token");
    std::shared_ptr<PageWatchLease> lease;
    std::string path;
    if (operation == "acquire") {
      if (state->leases.size() >= 16) throw std::runtime_error("Android filesystem watcher limit is 16 per WebView");
      token = std::to_string(state->next++);
      state->leases.emplace(token, std::make_shared<PageWatchLease>());
      Reply(complete, result, "{\"token\":\"" + token + "\"}");
      return;
    } else if (operation == "release") {
      auto removed = state->leases.extract(token);
      if (removed && removed.mapped()->waiting) removed.mapped()->waiting->cancel.cancel();
      Reply(complete, result, "{}");
      return;
    } else if (operation == "start" || operation == "next") {
      const auto entry = state->leases.find(token);
      if (entry == state->leases.end()) throw std::invalid_argument("Unknown filesystem watcher");
      lease = entry->second;
      if (lease->waiting) throw std::invalid_argument("A filesystem watch call is already waiting");
      if (operation == "start") {
        if (lease->watch) throw std::invalid_argument("Filesystem watcher is already started");
        path = ResolveMuonAndroidFilePath(directory, yyjson_obj_get(options, "path"));
      } else if (!lease->watch) throw std::invalid_argument("Filesystem watcher has not started");
    } else throw std::invalid_argument("Unknown filesystem watch operation");
    CancelMuonAndroidPageWatch(state, request.call_id);
    auto call = std::make_shared<PendingWatchCall>();
    if (operation == "start") call->starting_token = token;
    state->calls.emplace(request.call_id, call);
    lease->waiting = call;
    muon_internal::MuonCurrentDispatcherScope owner(state->dispatcher.get());
    cardio::fire_and_forget(RunWatch(state, lease, call, std::move(path), std::move(result), std::move(complete)));
  } catch (const std::exception& error) {
    result.error_message = error.what();
    complete(result);
  }
}
