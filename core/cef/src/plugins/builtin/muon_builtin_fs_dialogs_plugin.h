/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "muon_plugin_api.h"
#include "ui/muon_ui_fs_dialogs.h"

#include <functional>
#include <string>

namespace muon_internal {
/** Opens a picker on behalf of an operation that consumes its results in the host.
 * @param completion Completion for native errors and aborts.
 * @param kind File or directory picker type.
 * @param options_json Picker settings and trusted modal owner.
 * @param abort_watcher Optional cancellation registration.
 * @param selected Handles the selected JSON array in place of returning paths.
 */
void RunMuonFsDialogsOperation(muon_completion_func completion, muon_ui_fs_dialog_kind kind,
    const char* options_json, muon_native_function abort_watcher,
    std::function<void(const char*)> selected = {});
}

/**
 * Internal options key used to associate a modal dialog with its opener.
 */
inline constexpr char kMuonFsDialogsOwnerBrowserIdOption[] =
    "__muonOwnerBrowserId";

/**
 * Internal options key used to associate a modal dialog with a native owner
 * window handle.
 */
inline constexpr char kMuonFsDialogsOwnerWindowHandleOption[] =
    "__muonOwnerWindowHandle";

/** Native display backend of the owner's handle, supplied by the browser. */
inline constexpr char kMuonFsDialogsOwnerWindowBackendOption[] =
    "__muonOwnerWindowBackend";

/**
 * Optional internal symbol exported by the built-in filesystem dialogs plugin.
 */
inline constexpr char kMuonFsDialogsCancelOwnerBrowserSymbol[] =
    "muon_builtin_fs_dialogs_cancel_owner_browser";

/**
 * Cancels active modal filesystem dialogs opened by the given browser.
 */
using MuonFsDialogsCancelOwnerBrowserFunction = void (*)(int owner_browser_id);

/**
 * Initializes the filesystem dialogs plugin runtime.
 *
 * @param context Plugin initialization context supplied by muon.
 * @param error_message Receives an initialization diagnostic.
 * @return true when the runtime is ready.
 */
bool InitializeMuonBuiltinFsDialogs(const muon_plugin_init_context* context,
                                    std::string* error_message);

/**
 * Shuts down the filesystem dialogs plugin runtime.
 */
void ShutdownMuonBuiltinFsDialogs();

/**
 * Cancels active modal filesystem dialogs for a browser owner.
 *
 * @param owner_browser_id CEF browser identifier for the opener window.
 */
extern "C" void muon_builtin_fs_dialogs_cancel_owner_browser(
    int owner_browser_id);

/**
 * JavaScript-visible namespace metadata for filesystem dialogs.
 */
extern const muon_plugin_namespace kMuonBuiltinFsDialogsNamespace;

/**
 * Returns metadata for JavaScript-visible filesystem dialog functions.
 *
 * @return Filesystem dialog plugin metadata.
 */
const muon_plugin_metadata* GetMuonBuiltinFsDialogsPluginMetadata();
