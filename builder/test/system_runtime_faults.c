// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

#define _GNU_SOURCE
#include <errno.h>
#include <glob.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

// Linked only into the chroot test. Interpose at the exact operation instead
// of racing a second process against filesystem traversal.
int __real_fchmod(int fd, mode_t mode);

int __wrap_fchmod(int fd, mode_t mode) {
  if (mode == 04755 && access("/fail-permissions", F_OK) == 0) {
    errno = EPERM;
    return -1;
  }
  if (mode == 04755 && access("/replacement", F_OK) == 0) {
    glob_t paths = {0};
    if (glob("/var/lib/muon/apps/sample-app/linux-amd64/.muon-prepare-*/"
             "runtime/chrome-sandbox", 0, NULL, &paths) != 0 ||
        paths.gl_pathc != 1 ||
        unlink(paths.gl_pathv[0]) != 0 ||
        link("/replacement", paths.gl_pathv[0]) != 0 ||
        rename("/replacement", "/swapped") != 0) {
      _exit(90);
    }
    globfree(&paths);
  }
  return __real_fchmod(fd, mode);
}

int __real_muon_sha256_file_hex(const char *path, char *output);

int __wrap_muon_sha256_file_hex(const char *path, char *output) {
  const int result = __real_muon_sha256_file_hex(path, output);
  if (result == 0 && strstr(path, "/Release/chrome-sandbox") != NULL &&
      access("/substitute", F_OK) == 0 && rename("/substitute", path) != 0) {
    _exit(91);
  }
  return result;
}

int __real_muon_write_text_file(const char *path, const char *content);

int __wrap_muon_write_text_file(const char *path, const char *content) {
  if (strstr(path, "/.muon-runtime-ready.json") != NULL &&
      access("/fail-marker", F_OK) == 0) {
    errno = ENOSPC;
    return -1;
  }
  return __real_muon_write_text_file(path, content);
}

int __real_renameat2(int oldfd, const char *oldpath, int newfd,
                     const char *newpath, unsigned int flags);

int __wrap_renameat2(int oldfd, const char *oldpath, int newfd,
                     const char *newpath, unsigned int flags) {
  if (access("/fail-publish", F_OK) == 0) {
    errno = EOPNOTSUPP;
    return -1;
  }
  return __real_renameat2(oldfd, oldpath, newfd, newpath, flags);
}
