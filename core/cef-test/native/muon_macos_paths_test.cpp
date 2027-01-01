/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "config/muon_paths.h"

#include <iostream>

auto main() -> int {
  const auto contents = std::filesystem::path("/Users/demo/Muon App.app/Contents");
  for (const auto* suffix : {"", " (Renderer)", " (GPU)", " (Plugin)", " (Alerts)"}) {
    const auto name = std::string("Muon App Helper") + suffix;
    const auto helper = contents / "Frameworks" / (name + ".app") / "Contents" / "MacOS";
    if (GetMuonMacOSResourcesDirectory(helper) != contents / "Resources") {
      std::cerr << "Helper did not resolve main app resources: " << helper << '\n';
      return 1;
    }
  }
  if (GetMuonMacOSResourcesDirectory(contents / "MacOS") != contents / "Resources") {
    std::cerr << "Browser did not resolve main app resources\n";
    return 1;
  }
  return 0;
}
