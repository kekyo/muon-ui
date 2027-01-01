/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once
#include "muon_plugin_api.h"
#include <cardio.h>
#include <functional>
#include <string>
struct MuonConfig;
/** Relays notification operations using a trusted page owner and a native-only request. */
using MuonNotificationHostCall = std::function<cardio::promise<std::string>(std::string, std::string)>;
/** @param config Application notification settings.
 * @param host Shared persistent notification owner when services can outlive the UI. */
void InitializeMuonBuiltinNotifications(const MuonConfig& config, MuonNotificationHostCall host = {});
/** Sets application presentation after a durably accepted notification interaction. */
void SetMuonBuiltinNotificationActivationHandler(std::function<void(std::string)> callback);
/** Returns enabled Linux/Windows notification metadata, or nullptr when disabled. */
const muon_plugin_metadata* GetMuonBuiltinNotificationsMetadata();
/** Releases the builtin after its asynchronous plugin stop callback has completed. */
void ShutdownMuonBuiltinNotifications();
