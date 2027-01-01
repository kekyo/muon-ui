/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "services/muon_service_io.h"
#include "services/muon_service_files.h"
#include "services/muon_service_http.h"
#include <yyjson.h>
#include <cstdlib>
#include <set>

struct MuonServiceIoState {
  std::string directory;
  MuonServiceIoSettings settings;
  std::function<void(std::function<void()>)> post;
  MuonServiceIoDelay delay;
  size_t active_http = 0;
  std::shared_ptr<MuonServiceServer> server;
  std::shared_ptr<MuonServiceIoBackend> sqlite;
  bool closing_server = false, closing_sqlite = false;
  std::set<std::shared_ptr<MuonServiceIoCancellation>> pending;
  bool closed = false;
  std::vector<std::function<void()>> waiters;
};

MuonServiceIo::MuonServiceIo(std::string directory, MuonServiceIoSettings settings,
    std::function<void(std::function<void()>)> post, MuonServiceIoDelay delay) : state_(std::make_shared<MuonServiceIoState>()) {
  state_->directory = std::move(directory);
  state_->settings = std::move(settings);
  state_->delay = std::move(delay);
  state_->post = std::move(post);
}

static void Drained(const std::shared_ptr<MuonServiceIoState>& state) {
  if (!state->closed || !state->pending.empty() || state->closing_server || state->closing_sqlite) return;
  auto waiters = std::move(state->waiters);
  for (auto& waiter : waiters) waiter();
}

static std::string NotificationCommand(const MuonServiceIoSettings& settings, const MuonServiceIoRequest& request) {
  const auto parse = [](const std::string& value) {
    return std::unique_ptr<yyjson_doc, decltype(&yyjson_doc_free)>(
        yyjson_read(value.data(), value.size(), 0), yyjson_doc_free);
  };
  const auto grants = parse(settings.policy);
  const auto permission = yyjson_obj_get(yyjson_doc_get_root(grants.get()), "notifications");
  if (settings.service_id.empty() || !yyjson_is_true(yyjson_obj_get(permission, "post")))
    throw MuonServiceIoError("permission-denied", "Notification access is disabled for this service");
  if (!settings.notification) throw MuonServiceIoError("unsupported", "Notifications are unavailable");
  if (!request.body.empty() || request.parameters.size() > 65536)
    throw MuonServiceIoError("invalid-input", "Invalid notification payload");
  const auto input = parse(request.parameters);
  const auto root = yyjson_doc_get_root(input.get());
  const auto value = yyjson_obj_get(root, "id");
  if (!yyjson_is_str(value) || !yyjson_get_len(value))
    throw MuonServiceIoError("invalid-input", "A service notification requires an ID");
  size_t index, total;
  yyjson_val *key, *field;
  yyjson_obj_foreach(root, index, total, key, field) {
    if (field != value && std::string_view(yyjson_get_str(key), yyjson_get_len(key)) == "id")
      throw MuonServiceIoError("invalid-input", "Duplicate notification ID");
  }
  const auto id = "service:" + settings.service_id + ":" + std::string(yyjson_get_str(value), yyjson_get_len(value));
  if (id.find('\0') != std::string::npos) throw MuonServiceIoError("invalid-input", "Invalid notification ID");
  if (request.operation == "notifications.cancel") return id;
  const auto copy = std::unique_ptr<yyjson_mut_doc, decltype(&yyjson_mut_doc_free)>(
      yyjson_doc_mut_copy(input.get(), nullptr), yyjson_mut_doc_free);
  if (!copy || !yyjson_mut_obj_replace(yyjson_mut_doc_get_root(copy.get()),
      yyjson_mut_str(copy.get(), "id"), yyjson_mut_str(copy.get(), id.c_str()))) throw std::bad_alloc();
  const auto json = std::unique_ptr<char, decltype(&std::free)>(yyjson_mut_write(copy.get(), 0, nullptr), std::free);
  if (!json) throw std::bad_alloc();
  return json.get();
}

std::function<void()> MuonServiceIo::Run(MuonServiceIoRequest request, std::function<void(MuonServiceIoReply)> complete) {
  const auto state = state_;
  const bool http = request.operation == "http.request";
  const bool foreground = request.operation == "android.setForegroundServiceTypes";
  const bool notification = request.operation == "notifications.post" || request.operation == "notifications.cancel";
  const auto cancel = std::make_shared<MuonServiceIoCancellation>();
  const auto reply = std::make_shared<MuonServiceIoReply>();
  const bool sqlite = request.operation.starts_with("sqlite.");
  const bool cleanup = request.operation == "sqlite.close" || request.operation == "sqlite.release";
  const bool full = (!cleanup && state->pending.size() >= 64) || (http && state->active_http >= 8);
  if (state->closed || full || (!notification && (foreground ? !state->settings.set_foreground_types : !state->settings.submit))) {
    reply->code = state->closed ? "cancelled" : full ? "resource-exhausted" : "permission-denied";
    reply->message = "Service I/O admission is closed";
    state->post([reply, complete = std::move(complete)] { complete(std::move(*reply)); });
    return [] {};
  }
  if (notification) {
    state->pending.insert(cancel);
    const auto finish = [state, cancel, complete = std::move(complete)](MuonServiceIoReply result) {
      state->post([state, cancel, complete, result = std::move(result)]() mutable {
        if (!state->pending.erase(cancel)) return;
        complete(std::move(result));
        Drained(state);
      });
    };
    state->post([state, cancel, request = std::move(request), finish] {
      if (cancel->cancelled.load()) return finish({"null", {}, "cancelled", "Notification cancelled"});
      try {
        auto command = NotificationCommand(state->settings, request);
        state->settings.notification(request.operation == "notifications.cancel", std::move(command), finish);
      } catch (const MuonServiceIoError& error) {
        finish({"null", {}, error.code, error.what()});
      } catch (const std::exception& error) {
        finish({"null", {}, "io-error", error.what()});
      }
    });
    return [cancel] { cancel->Cancel(); };
  }
  if (foreground) {
    state->pending.insert(cancel);
    state->post([state, cancel, request = std::move(request), complete = std::move(complete)] {
      MuonServiceIoReply result;
      if (cancel->cancelled.load()) result = {"null", {}, "cancelled", "Service operation was cancelled"};
      else if (!request.body.empty()) result = {"null", {}, "invalid-input", "Foreground types take no binary input"};
      else {
        try { result = state->settings.set_foreground_types(request.parameters); }
        catch (const std::exception& error) { result = {"null", {}, "io-error", error.what()}; }
      }
      state->pending.erase(cancel);
      complete(std::move(result));
      Drained(state);
    });
    return [cancel] { cancel->Cancel(); };
  }
  if (sqlite || request.operation.starts_with("server.")) {
    auto& backend = sqlite ? state->sqlite : state->server;
    if (!backend && sqlite && state->settings.sqlite) backend = state->settings.sqlite();
    if (!backend && !sqlite && state->settings.server) backend = state->settings.server(state->settings.policy);
    if (!backend) {
      state->post([complete = std::move(complete)] { complete({"null", {}, "permission-denied", "Service I/O is not allowed"}); });
      return [] {};
    }
    state->pending.insert(cancel);
    auto finish = [state, cancel, sqlite, complete = std::move(complete)](MuonServiceIoReply result) {
      state->post([state, cancel, sqlite, complete, result = std::move(result)]() mutable {
        if (!state->pending.erase(cancel)) return;
        cancel->Bind({});
        // A completed SQLite commit wins over a subsequent cancellation.
        if (!sqlite && cancel->cancelled.load()) result = {"null", {}, "cancelled", "Listener operation cancelled"};
        complete(std::move(result));
        Drained(state);
      });
    };
    try { cancel->Bind(backend->run(std::move(request), finish)); }
    catch (const std::exception& error) { finish({"null", {}, "io-error", error.what()}); }
    return [cancel] { cancel->Cancel(); };
  }
  std::function<void()> stop_timer;
  if (http) {
    try {
      const auto timeout = MuonServiceHttpTimeout(request.parameters);
      if (state->delay) stop_timer = state->delay(std::chrono::milliseconds(timeout), [cancel] { cancel->Cancel(true); });
    } catch (const std::exception& error) {
      reply->code = "invalid-input"; reply->message = error.what();
      state->post([reply, complete = std::move(complete)] { complete(std::move(*reply)); });
      return [] {};
    }
    ++state->active_http;
  }
  state->pending.insert(cancel);
  auto finish = [state, cancel, reply, http, stop_timer = std::move(stop_timer), complete = std::move(complete)](std::string error) {
    state->post([state, cancel, reply, http, stop_timer, complete, error = std::move(error)] {
      if (!state->pending.contains(cancel)) return;
      if (stop_timer) stop_timer();
      if (http) --state->active_http;
      if (!error.empty()) { reply->code = "io-error"; reply->message = error; }
      state->pending.erase(cancel);
      complete(std::move(*reply));
      Drained(state);
    });
  };
  try {
    state->settings.submit([state, cancel, reply, http, request = std::move(request)] {
      try {
        cancel->Check();
        if (http) *reply = RunMuonServiceHttp(state->settings.policy, request, state->settings.http, *cancel, state->settings.http_approvals);
        else *reply = RunMuonServiceFile(state->directory, state->settings.policy, request, cancel->cancelled);
      }
      catch (const MuonServiceIoError& error) { reply->code = error.code; reply->message = error.what(); }
      catch (const std::exception& error) { reply->code = "io-error"; reply->message = error.what(); }
      cancel->Bind({});
      if (http && cancel->cancelled.load()) {
        try { cancel->Check(); } catch (const MuonServiceIoError& error) { reply->code = error.code; reply->message = error.what(); }
      }
    }, finish);
  } catch (const std::exception& error) { finish(error.what()); }
  return [cancel] { cancel->Cancel(); };
}

void MuonServiceIo::Close(std::function<void()> drained) {
  state_->closed = true;
  state_->waiters.push_back(std::move(drained));
  if (state_->sqlite && !state_->closing_sqlite) {
    state_->closing_sqlite = true;
    state_->sqlite->close([state = state_] { state->sqlite.reset(); state->closing_sqlite = false; Drained(state); });
  }
  if (state_->server && !state_->closing_server) {
    state_->closing_server = true;
    state_->server->close([state = state_] { state->server.reset(); state->closing_server = false; Drained(state); });
  }
  for (const auto& cancel : state_->pending) cancel->Cancel();
  Drained(state_);
}
