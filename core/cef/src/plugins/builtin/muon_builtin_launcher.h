/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "muon_plugin_api.h"
#include "plugins/muon_plugin_metadata.h"
#include "rpc/muon_rpc.h"
#include <map>

#include <string>
#include <memory>

class MuonPluginPolicy;

/**
 * JavaScript-visible namespace metadata for built-in launcher functions.
 */
extern const muon_plugin_namespace kMuonBuiltinLauncherNamespace;

/**
 * Sets the default CEF version policy used by built-in launcher settings.
 */
void InitializeMuonBuiltinLauncher(const std::string& default_version_policy,
    const std::string& mode, std::shared_ptr<MuonPluginPolicy> policy,
    const std::map<std::string, std::shared_ptr<MuonPluginPolicy>>& capabilities);

/** Supply the authenticated subscription owner and capability to native calls. */
void BindMuonLauncherCaller(MuonRpcCallRequest& request,
    const std::vector<MuonFunctionMetadata>& functions);

/** Acknowledge the first browser creation once per launcher session. */
void NotifyMuonLauncherStarted();

/**
 * Returns metadata for JavaScript-visible built-in launcher functions.
 */
const muon_plugin_metadata* GetMuonBuiltinLauncherPluginMetadata();
