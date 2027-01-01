/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include <stdint.h>

#if defined(_WIN32)
#if defined(MUON_UI_BUILDING_LIBRARY)
#define MUON_UI_API __declspec(dllexport)
#else
#define MUON_UI_API __declspec(dllimport)
#endif
#else
#define MUON_UI_API __attribute__((visibility("default")))
#endif

#ifdef __cplusplus
extern "C" {
#endif

/**
 * Native filesystem dialog operation type exposed by libmuon-ui.
 */
typedef enum muon_ui_fs_dialog_kind {
  MUON_UI_FS_DIALOG_SELECT_FILE = 0,
  MUON_UI_FS_DIALOG_SELECT_FILES = 1,
  MUON_UI_FS_DIALOG_SELECT_DIRECTORY = 2,
  MUON_UI_FS_DIALOG_SELECT_DIRECTORIES = 3,
  MUON_UI_FS_DIALOG_SELECT_SAVE_FILE = 4,
} muon_ui_fs_dialog_kind;

/**
 * Opaque handle, valid until the operation's completion callback begins.
 */
typedef struct muon_ui_fs_dialog_operation*
    muon_ui_fs_dialog_operation_handle;

/**
 * Completion callback for filesystem dialog operations.
 *
 * @param user_data Callback state supplied to muon_ui_fs_dialogs_run.
 * @param result_json JSON string array on success, or null on failure.
 * @param error_message UTF-8 error message on failure, or null on success.
 */
typedef void (*muon_ui_fs_dialog_completion)(
    void* user_data,
    const char* result_json,
    const char* error_message);

/**
 * Initializes libmuon-ui filesystem dialogs.
 *
 * @return 0 on success.
 */
MUON_UI_API int muon_ui_fs_dialogs_initialize(void);

/**
 * Shuts down libmuon-ui filesystem dialogs and cancels active operations.
 */
MUON_UI_API void muon_ui_fs_dialogs_shutdown(void);

/**
 * Runs a filesystem dialog asynchronously on the UI thread.
 *
 * All functions in this API must be called on the UI thread. Completion runs
 * on the same thread, after this function returns and the dialog is closed.
 *
 * @param kind Dialog operation to run.
 * @param options_json JSON object string with normalized dialog options.
 * @param owner_browser_id CEF browser identifier associated with the dialog.
 * @param completion Completion callback.
 * @param user_data Callback state passed to completion.
 * @param out_operation Receives an operation handle for cancellation.
 * @return 0 when the operation was accepted.
 */
MUON_UI_API int muon_ui_fs_dialogs_run(
    muon_ui_fs_dialog_kind kind,
    const char* options_json,
    int owner_browser_id,
    muon_ui_fs_dialog_completion completion,
    void* user_data,
    muon_ui_fs_dialog_operation_handle* out_operation);

/**
 * Cancels an active filesystem dialog operation on the UI thread.
 *
 * @param operation Active handle. Completion may run before this call returns.
 */
MUON_UI_API void muon_ui_fs_dialogs_cancel(
    muon_ui_fs_dialog_operation_handle operation);

/**
 * Cancels active filesystem dialogs owned by a browser on the UI thread.
 *
 * @param owner_browser_id Owner identifier supplied when starting the dialog.
 */
MUON_UI_API void muon_ui_fs_dialogs_cancel_owner_browser(
    int owner_browser_id);

/**
 * Presents the visible modal dialog currently used by an owner on the UI thread.
 *
 * Nested GTK confirmations take priority over their file chooser. This does not
 * create a dialog, revive a hidden operation, or change the owner's block count.
 * On Windows the native IFileDialog owner already handles activation.
 *
 * @param owner_browser_id Owner identifier supplied when starting the dialog.
 * @param event_time Native user-event timestamp, or 0 when unavailable. On X11
 * the server time is obtained immediately for a request without a timestamp.
 * @return 1 when a visible GTK dialog was presented; otherwise 0.
 */
MUON_UI_API int muon_ui_fs_dialogs_present_owner_browser(
    int owner_browser_id, uint32_t event_time);

#ifdef __cplusplus
}
#endif

