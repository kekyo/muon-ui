// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

#ifndef _WIN32
#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif
#ifndef _XOPEN_SOURCE
#define _XOPEN_SOURCE 700
#endif
#define _POSIX_C_SOURCE 200809L
#endif

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/xattr.h>
#include <unistd.h>

#include "common.h"
#include "launcher_config.h"
#include "prepare.h"

#ifndef PATH_MAX
#define PATH_MAX 4096
#endif

#ifndef MUON_RUNTIME_HELPER_SOURCE_ROOT
#define MUON_RUNTIME_HELPER_SOURCE_ROOT "/usr/lib"
#endif

#ifndef MUON_RUNTIME_HELPER_SYSTEM_ROOT
#define MUON_RUNTIME_HELPER_SYSTEM_ROOT "/var/lib/muon/apps"
#endif

#ifndef MUON_RUNTIME_HELPER_CEF_CACHE
#define MUON_RUNTIME_HELPER_CEF_CACHE "/var/cache/muon/cef"
#endif

#define MUON_RUNTIME_HELPER_NAME "muon-runtime-helper"
#define MUON_RUNTIME_HELPER_DIST_DIR "dist-muon"

extern char **environ;

typedef struct {
  char *package_name;
  char *target;
  char *source_runtime_dir;
  char *system_runtime_dir;
  char *cache_dir;
} MuonRuntimeHelperPlan;

static const char *path_file_name(const char *path) {
  const char *slash = strrchr(path, '/');
  return slash == NULL ? path : slash + 1;
}

static int path_is_absolute(const char *path) {
  return path != NULL && path[0] == '/';
}

static int path_is_direct_child_of(const char *path, const char *parent) {
  const size_t parent_length = strlen(parent);
  return strncmp(path, parent, parent_length) == 0 &&
         path[parent_length] == '/' &&
         strchr(path + parent_length + 1, '/') == NULL;
}

static char *canonical_path(const char *path) {
  char buffer[PATH_MAX];
  if (realpath(path, buffer) == NULL) {
    muon_print_errno(path);
    return NULL;
  }
  return muon_duplicate_path_string(buffer);
}

static int component_is_safe_package_name(const char *value) {
  if (value == NULL || value[0] == '\0') {
    return 0;
  }
  const char first = value[0];
  if (first < 'a' || first > 'z') {
    return 0;
  }
  for (const char *cursor = value; *cursor != '\0'; cursor += 1) {
    const int digit = *cursor >= '0' && *cursor <= '9';
    const int lower = *cursor >= 'a' && *cursor <= 'z';
    if (!digit && !lower && *cursor != '+' && *cursor != '.' &&
        *cursor != '-') {
      return 0;
    }
  }
  return 1;
}

static int component_is_supported_linux_target(const char *value) {
  return strcmp(value, "linux-amd64") == 0 ||
         strcmp(value, "linux-armhf") == 0 ||
         strcmp(value, "linux-arm64") == 0;
}

static void helper_plan_init(MuonRuntimeHelperPlan *plan) {
  memset(plan, 0, sizeof(*plan));
}

static void helper_plan_free(MuonRuntimeHelperPlan *plan) {
  free(plan->package_name);
  free(plan->target);
  free(plan->source_runtime_dir);
  free(plan->system_runtime_dir);
  free(plan->cache_dir);
  helper_plan_init(plan);
}

static char *create_system_runtime_dir(const char *package_name,
                                       const char *target) {
  char *package_dir =
      muon_path_join(MUON_RUNTIME_HELPER_SYSTEM_ROOT, package_name);
  char *target_dir = package_dir == NULL ? NULL : muon_path_join(package_dir, target);
  char *runtime_dir = target_dir == NULL ? NULL : muon_path_join(target_dir, "runtime");
  free(package_dir);
  free(target_dir);
  return runtime_dir;
}

int muon_runtime_helper_plan_from_path(const char *helper_path,
                                       MuonRuntimeHelperPlan *plan) {
  helper_plan_init(plan);
  if (!path_is_absolute(helper_path)) {
    muon_print_error("muon-runtime-helper: helper path is not absolute.\n");
    return -1;
  }
  char *canonical_helper = canonical_path(helper_path);
  char *canonical_source_root = canonical_path(MUON_RUNTIME_HELPER_SOURCE_ROOT);
  char *source_runtime_dir =
      canonical_helper == NULL ? NULL : muon_parent_directory(canonical_helper);
  char *dist_dir =
      source_runtime_dir == NULL ? NULL : muon_parent_directory(source_runtime_dir);
  char *package_dir = dist_dir == NULL ? NULL : muon_parent_directory(dist_dir);
  char *source_root = package_dir == NULL ? NULL : muon_parent_directory(package_dir);
  if (canonical_helper == NULL || canonical_source_root == NULL ||
      source_runtime_dir == NULL || dist_dir == NULL || package_dir == NULL ||
      source_root == NULL) {
    free(canonical_helper);
    free(canonical_source_root);
    free(source_runtime_dir);
    free(dist_dir);
    free(package_dir);
    free(source_root);
    return -1;
  }
  const char *helper_name = path_file_name(canonical_helper);
  const char *target = path_file_name(source_runtime_dir);
  const char *dist_name = path_file_name(dist_dir);
  const char *package_name = path_file_name(package_dir);
  int result = 0;
  if (strcmp(helper_name, MUON_RUNTIME_HELPER_NAME) != 0 ||
      strcmp(dist_name, MUON_RUNTIME_HELPER_DIST_DIR) != 0 ||
      strcmp(source_root, canonical_source_root) != 0 ||
      !path_is_direct_child_of(package_dir, canonical_source_root) ||
      !component_is_safe_package_name(package_name) ||
      !component_is_supported_linux_target(target)) {
    muon_print_error("muon-runtime-helper: invalid helper placement: %s\n",
                     canonical_helper);
    result = -1;
  } else {
    plan->package_name = muon_duplicate_string(package_name);
    plan->target = muon_duplicate_string(target);
    plan->source_runtime_dir = muon_duplicate_string(source_runtime_dir);
    plan->system_runtime_dir = create_system_runtime_dir(package_name, target);
    plan->cache_dir = muon_duplicate_string(MUON_RUNTIME_HELPER_CEF_CACHE);
    if (plan->package_name == NULL || plan->target == NULL ||
        plan->source_runtime_dir == NULL || plan->system_runtime_dir == NULL ||
        plan->cache_dir == NULL) {
      helper_plan_free(plan);
      result = -1;
    }
  }
  free(canonical_helper);
  free(canonical_source_root);
  free(source_runtime_dir);
  free(dist_dir);
  free(package_dir);
  free(source_root);
  return result;
}

int muon_runtime_helper_validate_source_runtime(const char *path) {
  struct stat entry;
  if (stat(path, &entry) != 0) {
    muon_print_errno(path);
    return -1;
  }
  if (!S_ISDIR(entry.st_mode) || entry.st_uid != 0 ||
      (entry.st_mode & 022) != 0) {
    muon_print_error(
        "muon-runtime-helper: source runtime must be a root-owned, non-user-writable directory: %s\n",
        path);
    return -1;
  }
  return 0;
}

static int validate_helper_binary(const char *path) {
  struct stat entry;
  if (stat(path, &entry) != 0) {
    muon_print_errno(path);
    return -1;
  }
  if (!S_ISREG(entry.st_mode) || entry.st_uid != 0 ||
      (entry.st_mode & S_ISUID) == 0 || (entry.st_mode & 0111) == 0) {
    muon_print_error(
        "muon-runtime-helper: helper must be root-owned and setuid executable: %s\n",
        path);
    return -1;
  }
  return 0;
}

static int reset_environment(void) {
  umask(0022);
  environ = NULL;
  return setenv("PATH", "/usr/sbin:/usr/bin:/sbin:/bin", 1) != 0 ||
         setenv("HOME", "/var/lib/muon", 1) != 0 ||
         setenv("LC_ALL", "C", 1) != 0
             ? -1
             : 0;
}

static const int directory_flags =
    O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC;

static int is_protected(const struct stat *entry) {
  return entry->st_uid == 0 && (entry->st_mode & 0022) == 0;
}

// Only descend through directories whose entries cannot be replaced by a
// caller. mkdirat's mode also caps permissions inherited from a default ACL.
static int open_system_directory(const char *path) {
  if (!path_is_absolute(path)) return -1;
  char *copy = muon_duplicate_string(path);
  if (copy == NULL) return -1;
  int parent = open("/", directory_flags);
  char *state = NULL;
  for (char *name = strtok_r(copy, "/", &state); parent >= 0 && name != NULL;
       name = strtok_r(NULL, "/", &state)) {
    if (!strcmp(name, ".") || !strcmp(name, "..") ||
        (mkdirat(parent, name, 0755) != 0 && errno != EEXIST)) {
      close(parent);
      parent = -1;
      break;
    }
    const int child = openat(parent, name, directory_flags);
    close(parent);
    struct stat entry;
    if (child < 0 || fstat(child, &entry) != 0 || !is_protected(&entry)) {
      if (child >= 0) close(child);
      parent = -1;
      break;
    }
    parent = child;
  }
  free(copy);
  return parent;
}

// The shared downloader and launcher configuration writer create files by
// name. A default ACL could override their umask on later writes.
static int has_no_default_acl(int fd) {
  return fgetxattr(fd, "system.posix_acl_default", NULL, 0) < 0 &&
         (errno == ENODATA || errno == ENOTSUP);
}

static int set_permissions(int fd, const struct stat *entry, mode_t mode) {
  // Only fresh files created by the helper inside its private workspace can
  // reach this function. Changing ownership can clear setuid, so do it first.
  struct stat result;
  if (entry->st_uid != 0 ||
      (entry->st_gid != 0 && fchown(fd, 0, 0) != 0) ||
      fchmod(fd, mode) != 0 || fstat(fd, &result) != 0 ||
      result.st_uid != 0 || result.st_gid != 0 ||
      (result.st_mode & 07777) != mode ||
      (S_ISREG(result.st_mode) && result.st_nlink != 1)) {
    return -1;
  }
  return 0;
}

static int finalize_file(int parent, const char *name,
                         const char *sandbox_sha256) {
  const int fd = openat(parent, name,
                        O_RDONLY | O_NONBLOCK | O_NOFOLLOW | O_CLOEXEC);
  if (fd < 0) return -1;
  int result = -1;
  struct stat entry;
  if (fstat(fd, &entry) != 0 || !S_ISREG(entry.st_mode) ||
      entry.st_nlink != 1) goto cleanup;
  mode_t mode = (entry.st_mode & 0111) != 0 ? 0755 : 0644;
  if (sandbox_sha256 != NULL) {
    char actual[SHA256_DIGEST_STRING_LENGTH];
    if (mode != 0755 || entry.st_size == 0 ||
        muon_sha256_fd_hex(fd, actual) != 0 ||
        strcmp(actual, sandbox_sha256) != 0) goto cleanup;
    mode = 04755;
  }
  result = set_permissions(fd, &entry, mode);
cleanup:
  close(fd);
  return result;
}

typedef struct {
  int reusable;
  char sandbox_sha256[SHA256_DIGEST_STRING_LENGTH];
} InstalledRuntime;

static int inspect_installed_file(int parent, const char *name,
                                  const struct stat *entry, int sandbox,
                                  InstalledRuntime *installed) {
  const mode_t mode = entry->st_mode & 07777;
  if (entry->st_gid != 0 ||
      (sandbox ? mode != 04755 : (mode != 0644 && mode != 0755))) {
    installed->reusable = 0;
    return 0;
  }
  if (!sandbox) return 0;
  const int fd = openat(parent, name, O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
  if (fd < 0) return -1;
  const int result = muon_sha256_fd_hex(fd, installed->sandbox_sha256);
  close(fd);
  return result;
}

// Takes ownership of fd. Existing trees are only inspected; only a newly
// extracted tree with a known CEF digest may have its permissions changed.
static int visit_system_tree(int fd, const char *sandbox_sha256,
                             InstalledRuntime *installed, int top) {
  const int installing = sandbox_sha256 != NULL;
  int need_sandbox = installing && top;
  struct stat directory;
  if (fstat(fd, &directory) != 0 || !S_ISDIR(directory.st_mode) ||
      (!installing && !is_protected(&directory)) || !has_no_default_acl(fd)) {
    close(fd);
    return -1;
  }
  if (installed && (directory.st_gid != 0 ||
                    (directory.st_mode & 07777) != 0755)) {
    installed->reusable = 0;
  }
  DIR *dir = fdopendir(fd);
  if (dir == NULL) {
    close(fd);
    return -1;
  }
  int result = -1;
  for (;;) {
    errno = 0;
    const struct dirent *child = readdir(dir);
    if (child == NULL) {
      if (errno == 0 && !need_sandbox) {
        result = installing ? set_permissions(fd, &directory, 0755) : 0;
      }
      break;
    }
    const char *name = child->d_name;
    if (!strcmp(name, ".") || !strcmp(name, "..")) continue;
    struct stat entry;
    if (fstatat(fd, name, &entry, AT_SYMLINK_NOFOLLOW) != 0 ||
        (!installing && !is_protected(&entry))) break;
    const int sandbox = top && strcmp(name, "chrome-sandbox") == 0;
    if (S_ISDIR(entry.st_mode)) {
      const int subdir = openat(fd, name, directory_flags);
      if (subdir < 0 ||
          visit_system_tree(subdir, sandbox_sha256, installed, 0) != 0) break;
    } else if (!S_ISREG(entry.st_mode) || entry.st_nlink != 1) {
      break;
    } else if (installing) {
      if (finalize_file(fd, name, sandbox ? sandbox_sha256 : NULL) != 0) break;
      if (sandbox) need_sandbox = 0;
    } else if (installed &&
               inspect_installed_file(fd, name, &entry, sandbox, installed) != 0) {
      break;
    }
    // A replaced name invalidates the entire staging operation.
    struct stat current;
    if (installing &&
        (fstatat(fd, name, &current, AT_SYMLINK_NOFOLLOW) != 0 ||
         current.st_dev != entry.st_dev || current.st_ino != entry.st_ino)) break;
  }
  return closedir(dir) == 0 ? result : -1;
}

static int finalize_system_runtime(const char *path, const char *sandbox_sha256) {
  const int fd = open(path, directory_flags);
  return fd < 0 ? -1 : visit_system_tree(fd, sandbox_sha256, NULL, 1);
}

static int publish_system_runtime(const char *directory, const char *runtime,
                                   int config_only) {
  const char *name = config_only ? MUON_LAUNCHER_CONFIG_FILE_NAME
                                 : ".muon-runtime-ready.json";
  const int fd = open(directory, directory_flags);
  if (fd < 0) return -1;
  const int result = finalize_file(fd, name, NULL);
  close(fd);
  if (result != 0) return -1;
  if (config_only) {
    char *source = muon_path_join(directory, name);
    char *destination = muon_path_join(runtime, name);
    char *content = source ? muon_read_text_file(source) : NULL;
    const int updated = content != NULL && destination != NULL &&
        (muon_ready_file_matches(destination, content) ||
         muon_atomic_replace(source, destination) == 0);
    free(content);
    free(source);
    free(destination);
    return updated ? 0 : -1;
  }
  // On update the old tree moves into the private workspace. Never delete
  // the live tree first, even if the filesystem cannot exchange directories.
  const unsigned int flags = muon_path_exists(runtime) ? RENAME_EXCHANGE
                                                       : RENAME_NOREPLACE;
  if (renameat2(AT_FDCWD, directory, AT_FDCWD, runtime, flags) != 0) {
    muon_print_errno(runtime);
    return -1;
  }
  return 0;
}

// Different applications can use the same cache. Lock a private inode across
// validation, download, extraction and publication, including cache hits.
static int lock_cache(int cache) {
  const int fd = openat(cache, ".muon-prepare.lock",
                        O_CREAT | O_RDWR | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK,
                        0600);
  if (fd < 0) return -1;
  struct stat entry;
  if (fstat(fd, &entry) != 0 || !S_ISREG(entry.st_mode) ||
      !is_protected(&entry) || entry.st_nlink != 1 ||
      (entry.st_mode & 0077) != 0 || flock(fd, LOCK_EX) != 0) {
    close(fd);
    return -1;
  }
  return fd;
}

static int open_runtime_lease(const char *parent) {
  char *path = muon_path_join(parent, "cef-update");
  const int dir = path ? open_system_directory(path) : -1;
  free(path);
  if (dir < 0) return -1;
  const int fd = openat(dir, "in-use", O_CREAT | O_RDWR | O_CLOEXEC |
                       O_NOFOLLOW | O_NONBLOCK, 0644);
  close(dir);
  struct stat entry;
  if (fd < 0) return -1;
  if (fstat(fd, &entry) || !S_ISREG(entry.st_mode) || !is_protected(&entry) ||
      (entry.st_mode & 07777) != 0644 || entry.st_nlink != 1) {
    close(fd);
    return -1;
  }
  return fd;
}

static int same_system_policy(const char *current, const char *pending) {
  MuonLauncherConfig a, b;
  if (muon_launcher_read_settings(current, &a)) return 0;
  if (muon_launcher_read_settings(pending, &b)) {
    muon_launcher_config_free(&a);
    return 0;
  }
  const int match = !strcmp(a.cef_version_policy, b.cef_version_policy) &&
      !strcmp(a.cef_exact_version, b.cef_exact_version) &&
      a.catalog_refresh_interval_seconds == b.catalog_refresh_interval_seconds;
  muon_launcher_config_free(&a);
  muon_launcher_config_free(&b);
  return match;
}

static int pending_digest(int scheduler, const char *pending, int create) {
  static const char name[] = "pending.sha256";
  char digest[SHA256_DIGEST_STRING_LENGTH];
  if (muon_fingerprint_directory_contents(pending, digest)) return -1;
  const int flags = create ? (O_CREAT | O_EXCL | O_WRONLY) : O_RDONLY;
  const int fd = openat(scheduler, name, flags | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC, 0600);
  if (fd < 0) return -1;
  char stored[sizeof(digest)];
  const ssize_t length = sizeof(digest) - 1;
  struct stat info;
  const int valid = !fstat(fd, &info) && S_ISREG(info.st_mode) &&
      is_protected(&info) && info.st_nlink == 1 &&
      (create ? write(fd, digest, (size_t)length) == length
              : (read(fd, stored, sizeof(stored)) == length &&
                 !memcmp(stored, digest, (size_t)length)));
  return close(fd) == 0 && valid ? 0 : -1;
}

// A timer calls the installed helper as real root. The private directory
// must be provisioned by the administrator. Neither arguments nor environment
// variables can select the source, the cache or the candidate.
static int prepare_system_runtime(const MuonRuntimeHelperPlan *plan) {
  char *parent = muon_parent_directory(plan->system_runtime_dir);
  if (parent == NULL) return -1;
  int result = -1;
  int target = -1;
  int lock = -1;
  int lease = -1;
  int scheduler = -1;
  char *pending = NULL;
  char *workspace = NULL;
  target = open_system_directory(parent);
  if (target < 0) goto cleanup;
  // Unlike private staging, the published runtime must be reachable with
  // the launcher's real credentials, including through all parent directories.
  if (access(parent, X_OK) != 0) {
    muon_print_errno(parent);
    goto cleanup;
  }
  scheduler = openat(target, "scheduled", directory_flags);
  if (scheduler < 0 && errno != ENOENT) goto cleanup;
  const int timer = scheduler >= 0 && getuid() == 0;
  int preparing = 0;
  if (scheduler >= 0) {
    struct stat info;
    if (fstat(scheduler, &info) || !is_protected(&info) ||
        (info.st_mode & 07777) != 0700 || !has_no_default_acl(scheduler)) goto cleanup;
    if (flock(scheduler, (timer ? LOCK_EX : LOCK_SH) | LOCK_NB)) {
      if (timer || errno != EWOULDBLOCK) goto cleanup;
      preparing = 1;
    }
  }
  if (!preparing) {
    const int cache = open_system_directory(plan->cache_dir);
    if (cache < 0) goto cleanup;
    lock = lock_cache(cache);
    if (lock < 0) {
      close(cache);
      goto cleanup;
    }
    if (visit_system_tree(cache, NULL, NULL, 1) != 0) goto cleanup;
  }
  const int current = openat(target, "runtime", directory_flags);
  InstalledRuntime installed = {.reusable = 1};
  if (current < 0 ? errno != ENOENT
                  : visit_system_tree(current, NULL, &installed, 1) != 0) {
    goto cleanup;
  }

  const int reusable = current >= 0 && installed.reusable &&
      muon_system_runtime_matches(plan->source_runtime_dir, plan->system_runtime_dir,
                                  installed.sandbox_sha256);
  lease = open_runtime_lease(parent);
  if (lease < 0) goto cleanup;
  if (preparing || (!timer && flock(lease, LOCK_EX | LOCK_NB))) {
    if (reusable && (preparing || errno == EWOULDBLOCK)) result = 0;
    goto cleanup;
  }
  if (scheduler >= 0) {
    pending = muon_path_join3(parent, "scheduled", "pending");
    if (!pending) goto cleanup;
    int next = openat(scheduler, "pending", directory_flags);
    if (next < 0 && errno != ENOENT) goto cleanup;
    if (next >= 0) {
      InstalledRuntime candidate = {.reusable = 1};
      if (visit_system_tree(next, NULL, &candidate, 1) || !candidate.reusable ||
          !candidate.sandbox_sha256[0]) goto cleanup;
      if (!reusable ||
          !muon_system_runtime_matches(plan->source_runtime_dir, pending,
                                       candidate.sandbox_sha256) ||
          !same_system_policy(plan->system_runtime_dir, pending) ||
          pending_digest(scheduler, pending, 0)) {
        if (muon_remove_recursive(pending)) goto cleanup;
        next = -1;
      }
    }
    if ((!timer && reusable && next < 0) || (timer && next >= 0)) {
      result = 0;
      goto cleanup;
    }
    if (timer && !reusable) goto cleanup;
    if (next < 0 && unlinkat(scheduler, "pending.sha256", 0) && errno != ENOENT)
      goto cleanup;
    if (next < 0 && !timer) {
      free(pending);
      pending = NULL;
    }
  }
  workspace = muon_path_join(parent, ".muon-prepare-XXXXXX");
  if (workspace == NULL || mkdtemp(workspace) == NULL) goto cleanup;
  // Archive modes are restored during extraction. Keep the enclosing
  // directory private even after all payload files have their final modes.
  const int fd = open(workspace, directory_flags);
  struct stat entry;
  if (fd >= 0 && fstat(fd, &entry) == 0 && entry.st_uid == 0 &&
      (entry.st_mode & 0777) == 0700 &&
      (has_no_default_acl(fd) ||
       fremovexattr(fd, "system.posix_acl_default") == 0)) {
    if (!timer && pending) {
      // Consume the reservation before the atomic exchange. A crash must
      // never turn the old tree into a pending downgrade.
      char *candidate = muon_path_join(workspace, "candidate");
      if (candidate && rename(pending, candidate) == 0) {
        result = publish_system_runtime(candidate, plan->system_runtime_dir, 0);
        if (result) (void)rename(candidate, pending);
      }
      free(candidate);
    } else {
      const MuonSystemStage stage = {
        .workspace = workspace,
        .pending = pending,
        .installed_sandbox_sha256 =
            installed.reusable && installed.sandbox_sha256[0]
                ? installed.sandbox_sha256 : NULL,
        .finalize = finalize_system_runtime,
        .publish = publish_system_runtime};
      result = muon_prepare_system_runtime(plan->source_runtime_dir,
                                           plan->system_runtime_dir, plan->target,
                                           plan->cache_dir, &stage);
      if (!result && pending && muon_path_exists(pending) &&
          pending_digest(scheduler, pending, 1)) {
        (void)muon_remove_recursive(pending);
        result = -1;
      }
    }
  }
  if (fd >= 0) close(fd);
  // An exchange cannot be rolled back after partially deleting the old
  // tree. Keep the successful publication and report leftover private files.
  if (muon_remove_recursive(workspace) != 0) {
    muon_print_error("muon-runtime-helper: cleanup failed for %s.\n", workspace);
  }
cleanup:
  if (result != 0) {
    muon_print_error("muon-runtime-helper: cannot safely prepare %s with cache %s.\n",
                     plan->system_runtime_dir, plan->cache_dir);
  }
  if (target >= 0) close(target);
  if (lock >= 0) close(lock);
  if (lease >= 0) close(lease);
  if (scheduler >= 0) close(scheduler);
  free(pending);
  free(workspace);
  free(parent);
  return result;
}

static char *get_helper_path(const char *argv0) {
  (void)argv0;
  char buffer[PATH_MAX];
  const ssize_t length = readlink("/proc/self/exe", buffer, sizeof(buffer) - 1);
  if (length < 0 || (size_t)length >= sizeof(buffer)) {
    muon_print_errno("/proc/self/exe");
    return NULL;
  }
  buffer[length] = '\0';
  return muon_duplicate_path_string(buffer);
}

int main(int argc, char **argv) {
  if (argc != 1) {
    muon_print_error("muon-runtime-helper: arguments are not accepted.\n");
    return 2;
  }
  if (geteuid() != 0) {
    muon_print_error("muon-runtime-helper: effective root is required.\n");
    return 1;
  }
  char *helper_path = get_helper_path(argv[0]);
  MuonRuntimeHelperPlan plan;
  if (helper_path == NULL ||
      muon_runtime_helper_plan_from_path(helper_path, &plan) != 0 ||
      validate_helper_binary(helper_path) != 0 ||
      muon_runtime_helper_validate_source_runtime(plan.source_runtime_dir) != 0 ||
      reset_environment() != 0) {
    free(helper_path);
    return 1;
  }
  const int result = prepare_system_runtime(&plan) == 0 ? 0 : 1;
  helper_plan_free(&plan);
  free(helper_path);
  return result;
}
