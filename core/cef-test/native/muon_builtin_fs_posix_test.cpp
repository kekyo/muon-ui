/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "plugins/builtin/muon_builtin_fs_posix.h"

#include <iostream>
#include <unistd.h>

auto main() -> int {
  const auto path = std::filesystem::temp_directory_path() /
      ("muon-fs-" + std::to_string(getpid()));
  try {
    const auto data = std::string{"\0\1\2\3", 4};
    muon_internal::WritePosixFile(path, data.data(), data.size(), {}, false);
    muon_internal::WritePosixFile(path, "x", 1, {true, 2}, false);
    muon_internal::WritePosixFile(path, "!", 1, {}, true);
    std::string result(5, ' ');
    auto file = muon_internal::OpenPosixInput(path);
    const auto size = muon_internal::ReadPosixFile(file, 0, result.data(), result.size());
    if (size != 5 || result != std::string{"\0\1x\3!", 5}) {
      throw std::runtime_error("Binary contents or positional write failed");
    }
    if (muon_internal::ReadPosixFile(file, 4, result.data(), 2) != 1 || result[0] != '!') {
      throw std::runtime_error("Short read at EOF failed");
    }
    std::filesystem::remove(path);
    try {
      muon_internal::OpenPosixInput(path);
      throw std::runtime_error("Unexpected open of missing file");
    } catch (const std::system_error&) {
      return 0;
    }
  } catch (const std::exception& error) {
    std::filesystem::remove(path);
    std::cerr << error.what() << '\n';
    return 1;
  }
}
