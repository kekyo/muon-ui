/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

/** Identifies a CEF subprocess before loading the macOS framework. */
auto IsMuonMacOSHelper(int argc, char* argv[]) -> bool;

/** Keeps the macOS sandbox and framework loaded for the entire CEF lifetime. */
auto RunMuonMacOS(int argc, char* argv[], int (*run)(int, char**)) -> int;
