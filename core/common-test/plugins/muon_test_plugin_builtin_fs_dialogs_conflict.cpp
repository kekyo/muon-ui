/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "muon_plugin_api.h"

extern "C" void builtin_fs_dialogs_conflict_function(
    muon_completion_func completion) {
  completion(nullptr, nullptr);
}

static const muon_type_descriptor type_void = {
    MUON_TYPE_VOID,
    nullptr,
};

static const muon_plugin_function_metadata
    builtin_fs_dialogs_conflict_functions[] = {
    {
        "conflict",
        reinterpret_cast<muon_native_function>(
            &builtin_fs_dialogs_conflict_function),
        {0, nullptr, &type_void},
        nullptr,
    },
};

static const muon_plugin_function_metadata* const
    builtin_fs_dialogs_conflict_function_pointers[] = {
    &builtin_fs_dialogs_conflict_functions[0],
    nullptr,
};

static const muon_plugin_namespace
    builtin_fs_dialogs_conflict_namespaces[] = {
    {
        "muon.fs.dialogs",
        nullptr,
        builtin_fs_dialogs_conflict_function_pointers,
    },
};

static const muon_plugin_namespace* const
    builtin_fs_dialogs_conflict_namespace_pointers[] = {
    &builtin_fs_dialogs_conflict_namespaces[0],
    nullptr,
};

static const muon_plugin_metadata builtin_fs_dialogs_conflict_metadata = {
    builtin_fs_dialogs_conflict_namespace_pointers,
    nullptr,
    nullptr,
};

extern "C" const muon_plugin_metadata* muon_init_plugin(
    const muon_plugin_init_context* context) {
  (void)context;
  return &builtin_fs_dialogs_conflict_metadata;
}
