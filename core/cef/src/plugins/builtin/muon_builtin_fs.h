/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "muon_plugin_api.h"

#include <string>
#include <vector>

/**
 * Initializes the built-in filesystem plugin runtime.
 *
 * @param context Plugin initialization context supplied by muon.
 * @param error_message Receives an initialization diagnostic.
 * @return true when the runtime is ready.
 */
bool InitializeMuonBuiltinFs(const muon_plugin_init_context* context,
                              std::string* error_message);

/**
 * Shuts down the built-in filesystem plugin runtime.
 */
void ShutdownMuonBuiltinFs();

/**
 * Releases filesystem state owned by a released renderer V8 context.
 */
void ReleaseMuonBuiltinFsContext(int renderer_context_id);

/**
 * JavaScript-visible namespace metadata for built-in filesystem functions.
 */
extern const muon_plugin_namespace kMuonBuiltinFsNamespace;

/**
 * Returns metadata for JavaScript-visible built-in filesystem functions.
 */
const muon_plugin_metadata* GetMuonBuiltinFsPluginMetadata();

/** @return The page-scoped native document picker and file operations. */
const muon_plugin_metadata* GetMuonBuiltinDocumentsMetadata();

struct MuonConfig;
/** Validate a launcher request and enqueue its accepted files and URLs. */
bool QueueMuonActivation(const MuonConfig& config, const std::vector<std::string>& args);

namespace muon_internal {
/** Shared file operation entry points for host-authorized paths. */
extern "C" void muon_builtin_fs_read_file(muon_completion_func completion,
    const char* path, const char* options, muon_native_function abort_watcher);
/** Writes the supplied buffer to an authorized path. */
extern "C" void muon_builtin_fs_write_file(muon_completion_func completion,
    const char* path, muon_buffer_view data, const char* options, muon_native_function abort_watcher);
/** Copies between authorized paths with optional progress and cancellation. */
extern "C" void muon_builtin_fs_copy_file(muon_completion_func completion,
    const char* source, const char* destination, const char* options,
    muon_native_function progress, muon_native_function abort_watcher);
}
