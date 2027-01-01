/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "muon_plugin_api.h"

#include <array>
#include <string>
#include <vector>

namespace muon_internal {
/** @param functions File or document namespace entries. @returns A null-terminated ABI table. */
template <size_t Count>
constexpr auto MuonFileFunctionPointers(const muon_plugin_function_metadata (&functions)[Count]) {
  std::array<const muon_plugin_function_metadata*, Count + 1> pointers{};
  for (size_t index = 0; index < Count; ++index) pointers[index] = &functions[index];
  return pointers;
}
}  // namespace muon_internal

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

#if !defined(__APPLE__)
/** @return The page-scoped native document picker and file operations. */
const muon_plugin_metadata* GetMuonBuiltinDocumentsMetadata();

struct MuonConfig;
/** Publish the declared handlers before the plugin dispatcher starts. */
void InitializeMuonBuiltinActivation(const MuonConfig& config);
/** Validate a launcher request and enqueue its accepted files and URLs. */
bool QueueMuonActivation(const MuonConfig& config, const std::vector<std::string>& args);
#endif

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
