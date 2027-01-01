/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "muon_service_notifications.h"
#include "muon_filesystem.h"
#include <yyjson.h>
#include <chrono>
#include <cstdio>
#if defined(_WIN32)
#include "notifications/muon_notification_windows.h"
#include "muon_service_windows_argument.h"
#include <windows.h>
#else
#include "notifications/muon_notification_linux.h"
#include <glib.h>
#endif

using namespace muon_internal;

void MuonServiceNotifications::Start(const std::string& startup, const std::filesystem::path& profile) {
  if (startup.empty() || service_) return;
  const auto doc = std::unique_ptr<yyjson_doc, decltype(&yyjson_doc_free)>(
      yyjson_read(startup.data(), startup.size(), 0), yyjson_doc_free);
  const auto root = yyjson_doc_get_root(doc.get());
  const auto config = yyjson_obj_get(root, "notifications");
  if (!config) return;
  const auto read = [](yyjson_val* value) {
    if (!yyjson_is_str(value)) throw std::invalid_argument("Invalid notification startup metadata");
    return std::string(yyjson_get_str(value), yyjson_get_len(value));
  };
  const auto field = [&](const char* key) { return read(yyjson_obj_get(config, key)); };
  command_ = {read(yyjson_obj_get(root, "executable")), "--muon-notification-activation"};
  const auto arguments = yyjson_obj_get(root, "arguments");
  for (size_t i = 0; i < yyjson_arr_size(arguments); ++i) {
    auto argument = read(yyjson_arr_get(arguments, i));
    if (argument != "--muon-autostart") command_.push_back(std::move(argument));
  }
#if defined(_WIN32)
  auto backend = CreateMuonWindowsNotificationBackend({field("appId"), field("displayName"),
      field("icon"), field("activator"), field("launcher")});
#else
  auto backend = CreateMuonLinuxNotificationBackend(field("appId"), field("desktopId"),
      field("appId"), field("launcher"));
#endif
  service_ = std::make_shared<Service>(FilesystemPathToUtf8(profile / "notifications.json"),
      field("category"), std::move(backend), [] {
        return std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()).count();
      }, [this](std::string startup_id) { Present(std::move(startup_id)); });
  service_->Start();
}

void MuonServiceNotifications::Present(std::string startup_id) {
  if (stopping_) return;
  if (!waiters_.empty()) {
    auto waiter = waiters_.extract(waiters_.begin());
    waiter.mapped()(QuoteMuonNotificationString(startup_id), {});
    return;
  }
  const bool launching = pending_.has_value();
  pending_ = std::move(startup_id);
  if (launching) return;
  // Only trusted startup metadata is passed to the launcher. The action and its
  // data are already durable and must be consumed via the existing event API.
#if defined(_WIN32)
  const auto executable = FilesystemPathFromUtf8(command_.front());
  std::wstring line;
  for (const auto& item : command_) {
    if (!line.empty()) line += L" ";
    line += QuoteMuonServiceWindowsArgument(FilesystemPathFromUtf8(item).native());
  }
  STARTUPINFOW startup{};
  startup.cb = sizeof(startup);
  PROCESS_INFORMATION process{};
  if (CreateProcessW(executable.c_str(), line.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &startup, &process)) {
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    return;
  }
#else
  std::vector<char*> arguments;
  for (auto& item : command_) arguments.push_back(item.data());
  arguments.push_back(nullptr);
  if (g_spawn_async(nullptr, arguments.data(), nullptr, G_SPAWN_DEFAULT, nullptr, nullptr, nullptr, nullptr)) return;
#endif
  pending_.reset();
  std::fprintf(stderr, "Unable to present a service notification\n");
}

cardio::promise<void> MuonServiceNotifications::Dispatch(std::shared_ptr<Service> service, std::string owner,
    std::string action, std::string value, Reply complete) {
  std::string result = "null", failure;
  try {
    if (!service) throw std::runtime_error("Notifications are disabled");
    if (action == "post") co_await service->Post(std::move(value));
    else if (action == "cancel") co_await service->Cancel(std::move(value));
    else if (action == "getStatus") result = co_await service->GetStatus(std::move(value));
    else if (action == "getCapabilities") result = co_await service->GetCapabilities();
    else if (action == "getPendingEvents") result = co_await service->GetPendingEvents();
    else if (action == "acknowledgeEvent") co_await service->AcknowledgeEvent(std::move(value));
    else if (action == "watchEvents") result = co_await service->WatchEvents(std::move(value), std::move(owner));
    else throw std::invalid_argument("Unknown notification operation");
  } catch (const std::exception& error) { failure = error.what(); }
  complete(std::move(result), std::move(failure));
}

void MuonServiceNotifications::Bind(const std::string& id, MuonServiceIoSettings& io) {
  io.service_id = id;
  io.notification = [this](bool cancel, std::string input, auto complete) {
    cardio::fire_and_forget(Dispatch(service_, {}, cancel ? "cancel" : "post", std::move(input),
        [complete](std::string, std::string error) {
      if (error.empty()) { complete({}); return; }
      const auto code = error.find("disabled") != std::string::npos ? "permission-denied" :
          error.find("unavailable") != std::string::npos ? "unsupported" : "io-error";
      complete({"null", {}, code, std::move(error)});
    }));
  };
}

MuonServiceUiPolicy MuonServiceNotifications::Connect(MuonServiceUiPolicy ui) {
  ui.notification = [this](std::string owner, std::string action, std::string value, Reply complete) {
    if (action == "awaitActivation" && service_) {
      if (pending_) {
        auto token = std::move(*pending_);
        pending_.reset();
        complete(QuoteMuonNotificationString(token), {});
      } else if (waiters_.contains(owner)) complete({}, "Already waiting for a notification");
      else waiters_.emplace(owner, std::move(complete));
      return;
    }
    cardio::fire_and_forget(Dispatch(service_, std::move(owner), std::move(action), std::move(value), std::move(complete)));
  };
  ui.release_notifications = [this](const std::string& owner) {
    waiters_.erase(owner);
    if (service_) service_->ReleaseOwner(owner);
  };
  return ui;
}

cardio::promise<void> MuonServiceNotifications::Stop(std::function<void()> resume) {
  try { co_await service_->Stop(); }
  catch (const std::exception& error) { std::fprintf(stderr, "Notification shutdown: %s\n", error.what()); }
  service_.reset();
  resume();
}

bool MuonServiceNotifications::Drain(std::function<void()> resume) {
  if (!service_) return true;
  if (!stopping_) {
    stopping_ = true;
    cardio::fire_and_forget(Stop(std::move(resume)));
  }
  return false;
}
