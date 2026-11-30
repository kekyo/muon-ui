/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "rpc/muon_rpc_host.h"

#include <unistd.h>

/** Complete an Android environment call that can run entirely in the native host.
 * @param request Authorized call from the common RPC host.
 * @param completion Receives the result for a handled operation.
 * @returns True when the operation was handled.
 */
inline bool TryCompleteMuonAndroidEnvironmentCall(
    const MuonRpcCallRequest& request, const MuonRpcHostCompletion& completion) {
  if (request.capability.function_path != "muon.environments.getProcessId") return false;
  MuonRpcCallResult result;
  result.owner = request.owner;
  result.call_id = request.call_id;
  if (request.arguments.size() == 1 && request.arguments[0].type.type == MUON_TYPE_STRING &&
      request.arguments[0].string_value == "[]") {
    result.success = true;
    result.value.type = CreateMuonPrimitiveType(MUON_TYPE_U32);
    result.value.u32_value = static_cast<uint32_t>(getpid());
  } else {
    result.error_message = "getProcessId does not accept arguments";
  }
  completion(result);
  return true;
}
