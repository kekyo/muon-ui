/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "plugins/builtin/muon_builtin.h"

#include "plugins/builtin/muon_builtin_launcher.h"
#include "plugins/builtin/muon_update_channel.h"
#include "plugins/builtin/muon_builtin_environments.h"
#include "plugins/builtin/muon_builtin_executor.h"
#include "plugins/builtin/muon_builtin_fs.h"

static const muon_plugin_namespace* const builtin_namespaces[] = {
    &kMuonBuiltinFsNamespace,
    &kMuonBuiltinEnvironmentsNamespace,
    &kMuonBuiltinExecutorNamespace,
    &kMuonBuiltinLauncherNamespace,
    nullptr,
};

static const muon_plugin_metadata builtin_metadata = {
    builtin_namespaces,
    &muon_internal::StopLauncherChannel,
    &muon_internal::ReleaseLauncherWatches,
};

const muon_plugin_metadata* GetMuonBuiltinPluginMetadata() {
  return &builtin_metadata;
}
