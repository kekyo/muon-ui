/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "plugins/builtin/muon_builtin_fs_helpers.h"

#include <cerrno>
#include <cstdio>
#include <fcntl.h>
#include <limits>
#include <memory>
#include <system_error>
#include <unistd.h>

namespace muon_internal {

using PosixInput = std::unique_ptr<std::FILE, int (*)(std::FILE*)>;

/** Opens a binary input on a worker and owns it until completion. */
inline auto OpenPosixInput(const std::filesystem::path& path) -> PosixInput {
  PosixInput file(std::fopen(path.c_str(), "rb"), &std::fclose);
  if (!file) throw std::system_error(errno, std::generic_category(), "open");
  return file;
}

/** Reads at most the requested byte count, including a short read at EOF. */
inline auto ReadPosixFile(const PosixInput& file, uint64_t offset,
                          void* data, size_t size) -> size_t {
  if (!size) return 0;
  if (offset > static_cast<uint64_t>(std::numeric_limits<off_t>::max())) {
    throw std::runtime_error("Read position is too large");
  }
  if (fseeko(file.get(), static_cast<off_t>(offset), SEEK_SET) != 0) {
    throw std::system_error(errno, std::generic_category(), "seek");
  }
  const auto read = std::fread(data, 1, size, file.get());
  if (std::ferror(file.get())) throw std::system_error(errno, std::generic_category(), "read");
  return read;
}

/** Applies the normal, append or positional write semantics of muon.fs. */
inline void WritePosixFile(const std::filesystem::path& path, const void* data,
                           size_t size, MuonFsWriteOptions options, bool append) {
  if (options.has_position &&
      options.position > static_cast<uint64_t>(std::numeric_limits<off_t>::max())) {
    throw std::runtime_error("Write position is too large");
  }
  const auto flags = O_WRONLY | O_CLOEXEC | O_CREAT |
      (append ? O_APPEND : options.has_position ? 0 : O_TRUNC);
  const auto fd = open(path.c_str(), flags, 0666);
  if (fd < 0) throw std::system_error(errno, std::generic_category(), "open");
  int error = 0;
  if (options.has_position && lseek(fd, static_cast<off_t>(options.position), SEEK_SET) < 0) {
    error = errno;
  }
  for (size_t offset = 0; !error && offset < size;) {
    const auto count = write(fd, static_cast<const char*>(data) + offset, size - offset);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) error = count < 0 ? errno : EIO;
    else offset += static_cast<size_t>(count);
  }
  if (close(fd) != 0 && !error) error = errno;
  if (error) throw std::system_error(error, std::generic_category(), "write");
}

}  // namespace muon_internal
