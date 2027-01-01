/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once

#include <filesystem>
#include <system_error>
#ifdef _WIN32
#include <windows.h>
#else
#include <fcntl.h>
#include <sys/file.h>
#include <unistd.h>
#endif

/**
 * Retain a deployed runtime while a resident host outlives the browser.
 * The launcher creates the lease outside the replaceable directory. A
 * development service host has no corresponding file.
 */
class MuonRuntimeLease final {
 public:
  MuonRuntimeLease() = default;
  MuonRuntimeLease(const MuonRuntimeLease&) = delete;
  MuonRuntimeLease& operator=(const MuonRuntimeLease&) = delete;

  ~MuonRuntimeLease() {
#ifdef _WIN32
    if (file_ != INVALID_HANDLE_VALUE) CloseHandle(file_);
#else
    if (fd_ >= 0) close(fd_);
#endif
  }

  /** Acquire from the service file dispatcher before loading any plugins. */
  void Acquire() {
#ifdef _WIN32
    std::wstring executable(32768, L'\0');
    const auto count = GetModuleFileNameW(nullptr, executable.data(), executable.size());
    if (!count || count == executable.size())
      throw std::system_error(GetLastError(), std::system_category(), "resolve service runtime");
    executable.resize(count);
    auto directory = std::filesystem::path(executable).parent_path();
#else
    auto directory = std::filesystem::read_symlink("/proc/self/exe").parent_path();
#endif
    const auto file = directory / "cef-update" / "in-use";
    if (TryAcquire(file)) return;
    if (directory.filename() == "runtime")
      TryAcquire(directory.parent_path() / "cef-update" / "in-use");
  }

 private:
  bool TryAcquire(const std::filesystem::path& path) {
#ifdef _WIN32
    file_ = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                        nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file_ == INVALID_HANDLE_VALUE) {
      const auto error = GetLastError();
      if (error == ERROR_FILE_NOT_FOUND || error == ERROR_PATH_NOT_FOUND) return false;
      throw std::system_error(error, std::system_category(), "open runtime lease");
    }
    OVERLAPPED offset{};
    if (!LockFileEx(file_, LOCKFILE_FAIL_IMMEDIATELY, 0, 1, 0, &offset))
      throw std::system_error(GetLastError(), std::system_category(), "acquire runtime lease");
#else
    fd_ = open(path.c_str(), O_RDONLY | O_CLOEXEC | O_NOFOLLOW);
    if (fd_ < 0 && errno == ENOENT) return false;
    if (fd_ < 0 || flock(fd_, LOCK_SH | LOCK_NB) < 0)
      throw std::system_error(errno, std::generic_category(), "acquire runtime lease");
#endif
    return true;
  }
#ifdef _WIN32
  HANDLE file_ = INVALID_HANDLE_VALUE;
#else
  int fd_ = -1;
#endif
};
