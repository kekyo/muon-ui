/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#pragma once
#include "muon_plugin_api.h"
struct MuonConfig;
/** @param config Application profile and validated page grants. */
void InitializeMuonBuiltinSqlite(const MuonConfig& config);
/** @return Page-scoped SQLite plugin metadata. */
const muon_plugin_metadata* GetMuonBuiltinSqliteMetadata();
