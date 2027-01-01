/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "browser/muon_title_bar.h"

#include <string>

/**
 * Loads the embedded default PNG title bar icon.
 *
 * @param icon Receives the loaded icon.
 * @param error_message Receives a validation diagnostic.
 * @return true when the embedded PNG icon was loaded.
 */
bool LoadDefaultMuonTitleBarIcon(MuonTitleBarIcon* icon,
                                 std::string* error_message);
