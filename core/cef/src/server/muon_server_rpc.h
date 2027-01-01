/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once
#include "plugins/muon_plugin_metadata.h"
#include "rpc/muon_rpc.h"

/** Replaces the server command owner with the IPC-authenticated page identity.
 * @param request Authorized invocation, modified only for the builtin server dispatcher.
 * @param functions Host-registered function metadata used to identify the dispatcher.
 */
void BindMuonServerOwner(MuonRpcCallRequest& request,
                        const std::vector<MuonFunctionMetadata>& functions);
