/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "services/muon_service_rpc.h"

void BindMuonServiceOwner(MuonRpcCallRequest& request,
    const std::vector<MuonFunctionMetadata>& functions) {
  if (request.kind != MuonRpcCallKind::Plugin || request.arguments.size() != 2) return;
  for (const auto& function : functions) {
    if (function.id == request.function_id && ((function.plugin_namespace == "muon.sqlite" &&
        function.public_name == "open") || (function.plugin_namespace == "muon.services" &&
        (function.public_name == "acquire" || function.public_name == "release" ||
         function.public_name == "getState" || function.public_name == "setAutostart" ||
         function.public_name == "requestHttpOrigin" ||
         function.public_name == "getApprovedHttpOrigins" ||
         function.public_name == "revokeHttpOrigin" ||
         function.public_name == "watchState" || function.public_name == "rpc")))) {
      auto owner = MuonRpcValue{};
      owner.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
      owner.string_value = CreateMuonRpcOwnerKey(request.owner);
      request.arguments[1] = std::move(owner);
      return;
    }
  }
}
