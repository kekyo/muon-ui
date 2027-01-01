/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once

#include "muon_plugin_api.h"
#include <string>

namespace muon_internal {

/** Adopt the private endpoint before CEF starts any child processes. */
void OpenLauncherChannel();
bool HasLauncherChannel();
void RequestLauncherUpdate(muon_completion_func completion, std::string command,
                           bool return_void = false);
void WatchLauncherUpdate(muon_completion_func completion, const char* request,
                         const char* owner);
void ReleaseLauncherWatches(const char* owner);
void StopLauncherChannel(muon_plugin_stop_completion completion, void* data);

}  // namespace muon_internal
