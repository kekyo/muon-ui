/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once
#include <android/asset_manager.h>
#include <string>

/** Reads a QuickJS bundle from the APK on the service I/O worker.
 * @param manager Asset manager retained by the service process.
 * @param filename APK asset path from the service configuration.
 * @return Raw bytes for .qbc modules, otherwise validated UTF-8 including any embedded NUL.
 * @throws std::exception For missing, unreadable, malformed or oversized assets. */
std::string ReadMuonAndroidServiceSource(AAssetManager* manager, const std::string& filename);
