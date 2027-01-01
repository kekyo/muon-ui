/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include <filesystem>

/**
 * Resolves the running muon executable path.
 *
 * @param path Receives the platform-reported executable path.
 * @return true when the executable path could be resolved.
 */
bool GetMuonExecutablePath(std::filesystem::path* path);

/**
 * Returns the directory that contains the running muon executable.
 *
 * @remarks Falls back to the current working directory when the platform
 * executable path cannot be resolved.
 */
std::filesystem::path GetMuonExecutableDirectory();

/** Resolves the main bundle resources for the browser or a nested CEF helper. */
auto GetMuonMacOSResourcesDirectory(const std::filesystem::path& executable_directory)
    -> std::filesystem::path;
