/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "browser/muon_default_title_bar_icon.h"
#include "browser/muon_default_title_bar_icon_generated.h"

#include <string>

bool LoadDefaultMuonTitleBarIcon(MuonTitleBarIcon* icon,
                                 std::string* error_message) {
  return LoadMuonTitleBarIconFromPngBytes(
      muon_internal::kMuonDefaultTitleBarIconPng.data(),
      muon_internal::kMuonDefaultTitleBarIconPng.size(),
      "embedded default title bar icon", icon, error_message);
}
