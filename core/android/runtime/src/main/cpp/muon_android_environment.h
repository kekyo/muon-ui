/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "rpc/muon_rpc_host.h"

#include <unistd.h>

/** Identify environment queries handled directly by the Android native host.
 * @param path Fully qualified function path from the package catalog.
 * @returns True for an environment query without SDK arguments.
 */
inline bool IsMuonAndroidNativeEnvironmentCall(const std::string& path) {
  return path == "muon.environments.getProcessId";
}

/** Complete an Android environment call that can run entirely in the native host.
 * @param request Authorized call from the common RPC host.
 * @param completion Receives the result for a handled operation.
 * @returns True when the operation was handled.
 */
inline bool TryCompleteMuonAndroidEnvironmentCall(
    const MuonRpcCallRequest& request, const MuonRpcHostCompletion& completion) {
  if (!IsMuonAndroidNativeEnvironmentCall(request.capability.function_path)) return false;
  MuonRpcCallResult result;
  result.owner = request.owner;
  result.call_id = request.call_id;
  if (request.arguments.empty()) {
    result.success = true;
    result.value.type = CreateMuonPrimitiveType(MUON_TYPE_U32);
    result.value.u32_value = static_cast<uint32_t>(getpid());
  } else {
    result.error_message = "getProcessId does not accept arguments";
  }
  completion(result);
  return true;
}
