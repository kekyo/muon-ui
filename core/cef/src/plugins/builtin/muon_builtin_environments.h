/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "muon_plugin_api.h"

#include "config/muon_config.h"

/** Version and API hash of the CEF library loaded by this process. */
struct MuonLoadedCef {
  std::string version;
  std::string api_hash;
};
MuonLoadedCef GetMuonLoadedCef();

/**
 * JavaScript-visible namespace metadata for built-in environment functions.
 */
extern const muon_plugin_namespace kMuonBuiltinEnvironmentsNamespace;

/**
 * Stores the application configuration returned by getConfigValues().
 *
 * @param config Application-defined string key-value configuration.
 */
void InitializeMuonBuiltinEnvironments(
    const std::vector<MuonStringConfigEntry>& config);

/**
 * Returns metadata for JavaScript-visible built-in environment functions.
 */
const muon_plugin_metadata* GetMuonBuiltinEnvironmentsPluginMetadata();
