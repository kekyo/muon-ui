/* muon - A multi-platform framework for building native applications with web technologies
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
