/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "muon_android_environment.h"

#include <unistd.h>
#include <iostream>

int main() {
  const auto path = std::string{"muon.environments.getProcessId"};
  auto results = std::vector<MuonRpcCallResult>{};
  MuonRpcHostServices services;
  services.invoke_plugin = [](const MuonRpcCallRequest&, MuonRpcHostCompletion) {};
  services.invoke_platform = TryCompleteMuonAndroidEnvironmentCall;
  services.cancel_call = [](const MuonRpcCallCancel&) {};
  services.release_plugin_proxy = [](const MuonRpcPluginProxyRelease&) {};
  services.release_context = [](const MuonRpcContextReleased&) {};
  services.send_result = [&](const MuonRpcCallResult& result) { results.push_back(result); };
  auto host = std::shared_ptr<MuonRpcHost>{};
  auto policy = std::shared_ptr<MuonPluginPolicy>{};
  auto error = std::string{};
  if (!CreateMuonPluginPolicy({path}, &policy, &error) ||
      !CreateMuonRpcHost(MuonRpcHostMode::Validate, {{1, path, MuonRpcRouteKind::Platform}},
                         {{"environment", policy}}, std::move(services), &host, &error)) {
    std::cerr << error << '\n';
    return 1;
  }
  MuonRpcCallRequest call;
  call.owner = {1, "main", 1};
  call.call_id = 1;
  call.function_id = 1;
  call.capability.id = "environment";
  call.capability.function_path = path;
  MuonRpcValue args;
  args.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
  args.string_value = "[]";
  call.arguments.push_back(args);
  if (!host->DispatchCall(call) || results.size() != 1 || !results[0].success ||
      results[0].value.type.type != MUON_TYPE_U32 ||
      results[0].value.u32_value != static_cast<uint32_t>(getpid())) {
    std::cerr << "The native host did not return its PID without Android SDK operations\n";
    return 1;
  }
  call.call_id++;
  call.arguments.front().string_value = "[123]";
  if (!host->DispatchCall(call) || results.size() != 2 || results[1].success) {
    std::cerr << "Unexpected getProcessId argument accepted\n";
    return 1;
  }
  return 0;
}
