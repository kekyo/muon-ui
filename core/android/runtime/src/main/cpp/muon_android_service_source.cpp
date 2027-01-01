/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "muon_android_service_source.h"
#include "muon_android_utf.h"
#include <array>
#include <memory>
#include <stdexcept>

std::string ReadMuonAndroidServiceSource(AAssetManager* manager, const std::string& filename) {
  const auto asset = std::unique_ptr<AAsset, decltype(&AAsset_close)>(
      AAssetManager_open(manager, filename.c_str(), AASSET_MODE_STREAMING), AAsset_close);
  if (!asset) throw std::runtime_error("Cannot open service source: " + filename);
  constexpr size_t limit = 8 * 1024 * 1024;
  const auto length = AAsset_getLength64(asset.get());
  if (length < 0) throw std::runtime_error("Cannot determine service source length: " + filename);
  if (length > static_cast<int64_t>(limit)) throw std::length_error("Service source exceeds 8 MiB");
  std::string source;
  source.reserve(static_cast<size_t>(length));
  std::array<char, 16384> buffer;
  for (;;) {
    const int count = AAsset_read(asset.get(), buffer.data(), buffer.size());
    if (count < 0) throw std::runtime_error("Cannot read service source: " + filename);
    if (count == 0) break;
    if (static_cast<size_t>(count) > limit - source.size()) throw std::length_error("Service source exceeds 8 MiB");
    source.append(buffer.data(), static_cast<size_t>(count));
  }
  if (source.size() != static_cast<size_t>(length)) throw std::runtime_error("Incomplete service source: " + filename);
  if (!filename.ends_with(".qbc")) MuonAndroidValidateUtf8(source);
  return source;
}
