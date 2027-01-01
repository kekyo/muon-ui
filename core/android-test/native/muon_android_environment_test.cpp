/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "muon_android_environment.h"

#include <unistd.h>
#include <iostream>

int main() {
  const auto path = std::string{"muon.environments.getProcessId"};
  const auto config_path = std::string{"muon.environments.getConfigValues"};
  const auto config = std::string{R"({"title":"施錠🔑","message":"first\nsecond"})"};
  auto results = std::vector<MuonRpcCallResult>{};
  MuonRpcHostServices services;
  services.invoke_plugin = [](const MuonRpcCallRequest&, MuonRpcHostCompletion) {};
  services.invoke_platform = [&](const MuonRpcCallRequest& request, MuonRpcHostCompletion completion) {
    TryCompleteMuonAndroidEnvironmentCall(request, config, completion);
  };
  services.cancel_call = [](const MuonRpcCallCancel&) {};
  services.release_plugin_proxy = [](const MuonRpcPluginProxyRelease&) {};
  services.release_context = [](const MuonRpcContextReleased&) {};
  services.send_result = [&](const MuonRpcCallResult& result) { results.push_back(result); };
  auto host = std::shared_ptr<MuonRpcHost>{};
  auto policy = std::shared_ptr<MuonPluginPolicy>{};
  auto error = std::string{};
  if (!CreateMuonPluginPolicy({path, config_path}, &policy, &error) ||
      !CreateMuonRpcHost(MuonRpcHostMode::Validate, {{1, path, MuonRpcRouteKind::Platform},
                         {2, config_path, MuonRpcRouteKind::Platform}},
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
  if (!host->DispatchCall(call) || results.size() != 1 || !results[0].success ||
      results[0].value.type.type != MUON_TYPE_U32 ||
      results[0].value.u32_value != static_cast<uint32_t>(getpid())) {
    std::cerr << "The native host did not return its PID without Android SDK operations\n";
    return 1;
  }
  call.call_id++;
  MuonRpcValue extra;
  extra.type = CreateMuonPrimitiveType(MUON_TYPE_I32);
  extra.i32_value = 123;
  call.arguments.push_back(extra);
  if (!host->DispatchCall(call) || results.size() != 2 || results[1].success) {
    std::cerr << "Unexpected getProcessId argument accepted\n";
    return 1;
  }
  call.call_id++;
  call.function_id = 2;
  call.capability.function_path = config_path;
  call.arguments.clear();
  if (!host->DispatchCall(call) || results.size() != 3 || !results[2].success ||
      results[2].value.type.type != MUON_TYPE_STRING || results[2].value.string_value != config) {
    std::cerr << "The native host did not return the packaged configuration without Android SDK operations\n";
    return 1;
  }
  call.call_id++;
  call.capability.id = "ungranted";
  bool invoked = false;
  host->DispatchCall(call, [&](const auto&, auto) { invoked = true; });
  if (invoked || results.size() != 4 || results.back().success) {
    std::cerr << "A call carrying transport-owned arguments bypassed capability validation\n";
    return 1;
  }
  return 0;
}
