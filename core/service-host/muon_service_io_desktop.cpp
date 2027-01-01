/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "muon_service_io_desktop.h"
#include "services/muon_service_http.h"
#include "muon_service_http_desktop.h"
#include "services/muon_service_server.h"
#include "muon_service_policy.h"
#include <cstdlib>

static cardio::promise<void> FileWork(std::function<void()> work, std::function<void(std::string)> completed) {
  std::string error;
  try { co_await RunMuonServiceFileWork(std::move(work)); }
  catch (const std::exception& failure) { error = failure.what(); }
  completed(std::move(error));
}

MuonServiceIoSettings CreateDesktopMuonServiceIo(yyjson_val* policy, std::filesystem::path approvals) {
  MuonServiceIoSettings settings;
  if (policy) {
    if (!yyjson_is_obj(policy)) throw std::invalid_argument("Invalid service I/O permissions");
    const auto encoded = std::unique_ptr<char, decltype(&std::free)>(yyjson_val_write(policy, 0, nullptr), &std::free);
    if (!encoded) throw std::bad_alloc();
    settings.policy = encoded.get();
  }
#if defined(MUON_SERVICE_MACOS)
  settings.http = [](const MuonServiceHttpHop&, MuonServiceIoCancellation&) -> MuonServiceHttpResult {
    throw std::runtime_error("Service HTTP is unavailable on macOS");
  };
#else
  settings.http = RunDesktopMuonServiceHttp;
#endif
  settings.http_approvals = std::make_shared<MuonServiceHttpApprovals>(settings.policy, std::move(approvals));
  settings.server = CreateMuonServiceListeners;
  settings.submit = [](std::function<void()> work, std::function<void(std::string)> completed) {
    cardio::fire_and_forget(FileWork(std::move(work), std::move(completed)));
  };
  return settings;
}

void DesktopMuonHttpApprovals::operator()(std::string id, std::string operation, std::string origin,
    std::function<void(std::string, std::string)> complete) const {
  const auto found = services.find(id);
  if (found == services.end()) { complete({}, "Unknown service"); return; }
  auto reply = std::make_shared<std::string>();
  cardio::fire_and_forget(FileWork(
      [policy = found->second, operation, origin, reply] { *reply = policy->Command(operation, origin); },
      [reply, complete](std::string error) { complete(std::move(*reply), std::move(error)); }));
}
