/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "browser/muon_window_title.h"

static constexpr char kWindowTitle[] = "muon";
static constexpr char kDevToolsWindowTitle[] = "muon DevTools";

const char* GetMuonDefaultWindowTitle() {
  return kWindowTitle;
}

const char* GetMuonDevToolsWindowTitle() {
  return kDevToolsWindowTitle;
}

std::string GetMuonWindowTitleOrDefault(const std::string& page_title) {
  return page_title.empty() ? GetMuonDefaultWindowTitle() : page_title;
}
