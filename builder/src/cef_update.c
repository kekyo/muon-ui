// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

#ifndef _WIN32
#define _POSIX_C_SOURCE 200809L
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <sys/file.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>
#else
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <process.h>
#endif
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "cef_update.h"
#include "common.h"
#include "launcher_config.h"

#define MANIFEST ".muon-cef.json"
#define CHANNEL "MUON_UPDATE_CHANNEL"

#ifdef _WIN32
typedef HANDLE Endpoint;
#define CLOSED NULL
#define close_endpoint CloseHandle
#else
typedef int Endpoint;
#define CLOSED (-1)
#define close_endpoint close
#endif

struct MuonUpdate {
  const char *runtime;
  const char *app;
  char *cache, *root, *lock, *state, *payload, *backup, *journal;
  char *default_mode;
  MuonCefReference ref;
  MuonLauncherConfig settings;
  yyjson_mut_doc *doc;
  yyjson_mut_val *data;
  Endpoint lease, guard, parent, child, events;
  int portable, exclusive, trial, started, retry, blocked;
  unsigned long long launch_refresh;
  int request;
  int waiting[32];
  size_t waiters;
  unsigned long long deadline;
#ifdef _WIN32
  HANDLE worker, job;
#else
  pid_t worker;
#endif
};

static int equal(const char *a, const char *b) {
  return a && b && !strcmp(a, b);
}

static const char *field(yyjson_mut_val *obj, const char *key) {
  return yyjson_mut_get_str(yyjson_mut_obj_get(obj, key));
}

static const char *get(MuonUpdate *u, const char *key) {
  return field(u->data, key);
}

static unsigned long long number(MuonUpdate *u, const char *key) {
  return yyjson_mut_get_uint(yyjson_mut_obj_get(u->data, key));
}

static void put(MuonUpdate *u, const char *key, yyjson_mut_val *value) {
  yyjson_mut_obj_put(u->data, yyjson_mut_str(u->doc, key), value);
}

static void set(MuonUpdate *u, const char *key, const char *value) {
  put(u, key, value ? yyjson_mut_strcpy(u->doc, value) : NULL);
}

static void count(MuonUpdate *u, const char *key, unsigned long long value) {
  put(u, key, yyjson_mut_uint(u->doc, value));
}

static int phase(MuonUpdate *u, const char *name) {
  return equal(get(u, "phase"), name);
}

static yyjson_mut_val *candidate(MuonUpdate *u) {
  return yyjson_mut_obj_get(u->data, "candidate");
}

static const char *mode(MuonUpdate *u) {
  return *u->settings.cef_update_mode ? u->settings.cef_update_mode : u->default_mode;
}

static int automatic(MuonUpdate *u) {
  return equal(mode(u), "auto") || equal(mode(u), "prepare-only");
}

static const char *pin(MuonUpdate *u) {
  if (equal(u->settings.cef_version_policy, "tested")) return u->ref.version;
  if (equal(u->settings.cef_version_policy, "exact")) return u->settings.cef_exact_version;
  return NULL;
}

static void next_id(MuonUpdate *u, char id[64]) {
  count(u, "serial", number(u, "serial") + 1);
  snprintf(id, 64, "%llu-%lu-%llu", (unsigned long long)time(NULL),
#ifdef _WIN32
           (unsigned long)_getpid(),
#else
           (unsigned long)getpid(),
#endif
           number(u, "serial"));
}

static int save_document(const char *path, yyjson_mut_doc *doc) {
  char *json = yyjson_mut_write(doc, 0, NULL);
  char *parent = muon_parent_directory(path);
  char *temp = parent ? muon_create_temporary_path(parent, "cef-state") : NULL;
  int failed = !temp || !json || muon_write_text_file(temp, json) ||
               muon_atomic_replace(temp, path);
  if (failed && temp) muon_remove_recursive(temp);
  free(temp);
  free(parent);
  free(json);
  return failed ? -1 : 0;
}

static int save(MuonUpdate *u) {
  return save_document(u->state, u->doc);
}

static int safe_member(const char *name) {
  return name && *name && *name != '.' && !strpbrk(name, "/\\:\r\n") &&
         !equal(name, "profile") && !equal(name, "cef-update") &&
         !equal(name, "cef-bundle") && strncmp(name, "muon", 4) &&
         !equal(name, "assets.zip") && !equal(name, "plugins") &&
         !equal(name, "services");
}

static int list_members(yyjson_mut_doc *doc, yyjson_mut_val *files, const char *path) {
  MuonDirectory *dir = muon_opendir(path);
  if (!dir) return -1;
  int result = 0;
  const char *name;
  while ((name = muon_readdir(dir))) {
    if (equal(name, ".") || equal(name, "..")) continue;
    char *key = muon_path_join_exact(path, name);
    struct stat entry;
    if (!safe_member(name) || !key || muon_lstat(key, &entry) ||
        (!S_ISREG(entry.st_mode) && !S_ISDIR(entry.st_mode)) ||
        yyjson_mut_obj_get(files, name) ||
        !yyjson_mut_obj_add(files, yyjson_mut_strcpy(doc, name), yyjson_mut_true(doc)))
      result = -1;
    free(key);
    if (result) break;
  }
  muon_closedir(dir);
  return result;
}

int muon_update_record_files(const char *destination, const char *release,
                             const char *resources, const char *version) {
  yyjson_mut_doc *doc = yyjson_mut_doc_new(NULL);
  if (!doc) return -1;
  yyjson_mut_val *root = yyjson_mut_obj(doc);
  yyjson_mut_doc_set_root(doc, root);
  yyjson_mut_val *files = yyjson_mut_obj_add_obj(doc, root, "files");
  char *path = muon_path_join(destination, MANIFEST);
  MuonCefReference ref;
  int result = !path || !files || muon_update_reference(&ref) ||
      !yyjson_mut_obj_add_str(doc, root, "version", version) ||
      !yyjson_mut_obj_add_str(doc, root, "reference", ref.version) ||
      !yyjson_mut_obj_add_str(doc, root, "target", ref.target) ||
      !yyjson_mut_obj_add_int(doc, root, "apiVersion", ref.api_version) ||
      !yyjson_mut_obj_add_str(doc, root, "apiHash", ref.api_hash) ||
      list_members(doc, files, release) || list_members(doc, files, resources) ||
      (!yyjson_mut_obj_get(files, "libcef.so") && !yyjson_mut_obj_get(files, "libcef.dll")) ||
      save_document(path, doc);
  free(path);
  yyjson_mut_doc_free(doc);
  return result ? -1 : 0;
}

static yyjson_doc *manifest(const char *path) {
  char *file = muon_path_join(path, MANIFEST);
  yyjson_doc *doc = file && muon_path_exists(file) ? muon_json_read_file(file) : NULL;
  free(file);
  return doc;
}

int muon_update_in_use(const MuonUpdate *u) {
  return u && !u->exclusive;
}

int muon_update_inherit(const char *runtime, const char *destination, size_t *count) {
  yyjson_doc *doc = manifest(runtime);
  if (!doc) return 0;
  MuonCefReference ref;
  yyjson_val *root = yyjson_doc_get_root(doc);
  yyjson_val *files = yyjson_obj_get(root, "files");
  int result = 0;
  if (muon_update_reference(&ref) || !yyjson_is_obj(files) ||
      !yyjson_equals_str(yyjson_obj_get(root, "target"), ref.target) ||
      !yyjson_equals_str(yyjson_obj_get(root, "reference"), ref.version) ||
      !yyjson_equals_str(yyjson_obj_get(root, "apiHash"), ref.api_hash) ||
      yyjson_get_int(yyjson_obj_get(root, "apiVersion")) != ref.api_version) goto done;
  if (destination == runtime) {
    result = 1;
    goto done;
  }
  size_t i, max;
  yyjson_val *key, *value;
  yyjson_obj_foreach(files, i, max, key, value) {
    const char *name = yyjson_get_str(key);
    if (!safe_member(name)) { result = -1; goto done; }
    char *from = muon_path_join_exact(runtime, name);
    char *to = muon_path_join_exact(destination, name);
    struct stat entry;
    if (!from || !to || muon_lstat(from, &entry) || muon_path_exists(to)) result = -1;
    else if (S_ISDIR(entry.st_mode)) {
      if (muon_ensure_directory(to) || muon_copy_directory_contents(from, to, count)) result = -1;
    } else if (!S_ISREG(entry.st_mode) || muon_copy_file_with_source_mode(from, to)) result = -1;
    else ++*count;
    free(from);
    free(to);
    if (result) goto done;
  }
  char *source = muon_path_join(runtime, MANIFEST);
  char *target = muon_path_join(destination, MANIFEST);
  result = source && target && !muon_copy_file(source, target, 0600) ? 1 : -1;
  free(source);
  free(target);
done:
  yyjson_doc_free(doc);
  return result;
}

static void clear_candidate(MuonUpdate *u) {
  put(u, "candidate", NULL);
  set(u, "sha1", NULL);
  set(u, "digest", NULL);
  set(u, "reservedPhase", NULL);
  set(u, "file", NULL);
  set(u, "error", NULL);
  set(u, "operationId", NULL);
  set(u, "phase", equal(pin(u), get(u, "currentVersion")) ? "pinned" : "idle");
}

static int reload(MuonUpdate *u) {
  char source[65];
  if (muon_cef_catalog_identity(source)) return -1;
  muon_launcher_config_free(&u->settings);
  if (muon_launcher_read_settings(u->runtime, &u->settings)) return -1;
  yyjson_doc *disk = muon_path_exists(u->state) ? muon_json_read_file(u->state) : NULL;
  yyjson_mut_doc_free(u->doc);
  u->doc = disk ? yyjson_doc_mut_copy(disk, NULL) : yyjson_mut_doc_new(NULL);
  yyjson_doc_free(disk);
  if (!u->doc) return -1;
  u->data = yyjson_mut_doc_get_root(u->doc);
  if (!yyjson_mut_is_obj(u->data)) {
    u->data = yyjson_mut_obj(u->doc);
    yyjson_mut_doc_set_root(u->doc, u->data);
  }
  yyjson_doc *installed = manifest(u->runtime);
  const char *current = installed
      ? yyjson_get_str(yyjson_obj_get(yyjson_doc_get_root(installed), "version")) : NULL;
  int changed = !equal(get(u, "app"), u->app) ||
      !equal(get(u, "source"), source) ||
      !equal(get(u, "target"), u->ref.target) ||
      !equal(get(u, "reference"), u->ref.version) ||
      !equal(get(u, "apiHash"), u->ref.api_hash) ||
      number(u, "apiVersion") != (unsigned)u->ref.api_version;
  if (!u->trial) set(u, "currentVersion", current ? current : u->ref.version);
  yyjson_doc_free(installed);
  if (changed || !equal(get(u, "policy"), u->settings.cef_version_policy) ||
      !equal(get(u, "exact"), u->settings.cef_exact_version)) {
    clear_candidate(u);
    set(u, "app", u->app);
    set(u, "source", source);
    set(u, "target", u->ref.target);
    set(u, "reference", u->ref.version);
    set(u, "apiHash", u->ref.api_hash);
    count(u, "apiVersion", u->ref.api_version);
    set(u, "policy", u->settings.cef_version_policy);
    set(u, "exact", u->settings.cef_exact_version);
    count(u, "checked", 0);
    if (changed) set(u, "excluded", NULL);
  } else if (!equal(get(u, "mode"), mode(u))) {
    if (phase(u, "scheduled") || phase(u, "ready")) {
      char id[64];
      next_id(u, id);
      yyjson_mut_obj_put(candidate(u), yyjson_mut_str(u->doc, "id"),
                         yyjson_mut_strcpy(u->doc, id));
      set(u, "phase", equal(mode(u), "auto") ? "scheduled" : "ready");
    } else clear_candidate(u);
    count(u, "checked", 0);
  }
  set(u, "mode", mode(u));
  return 0;
}

static char *snapshot(MuonUpdate *u) {
  yyjson_mut_doc *doc = yyjson_mut_doc_new(NULL);
  if (!doc) return NULL;
  yyjson_mut_val *root = yyjson_mut_obj(doc);
  yyjson_mut_doc_set_root(doc, root);
  static const char *keys[] = {
      "mode", "phase", "currentVersion", "candidate", "operationId",
      "receivedBytes", "totalBytes", "error", "lastActivation"};
  for (size_t i = 0; i < sizeof(keys) / sizeof(keys[0]); ++i) {
    yyjson_mut_val *v = yyjson_mut_obj_get(u->data, keys[i]);
    if (v) yyjson_mut_obj_add_val(doc, root, keys[i], yyjson_mut_val_mut_copy(doc, v));
  }
  if (u->blocked && phase(u, "scheduled"))
    yyjson_mut_obj_add_str(doc, root, "blockedReason", "in-use");
  char *json = yyjson_mut_write(doc, 0, NULL);
  yyjson_mut_doc_free(doc);
  return json;
}

static int move_member(const char *from, const char *to, const char *name) {
  char *a = muon_path_join_exact(from, name);
  char *b = muon_path_join_exact(to, name);
  int result = !a || !b || muon_path_exists(b) || muon_rename(a, b);
  free(a);
  free(b);
  return result;
}

static int copy_application(MuonUpdate *u, yyjson_val *old_files) {
  MuonDirectory *dir = muon_opendir(u->runtime);
  if (!dir) return -1;
  const char *name;
  int result = 0;
  while ((name = muon_readdir(dir))) {
    if (equal(name, ".") || equal(name, "..") || equal(name, MANIFEST) ||
        yyjson_obj_get(old_files, name)) continue;
    char *from = muon_path_join_exact(u->runtime, name);
    char *to = muon_path_join_exact(u->payload, name);
    struct stat entry;
    size_t files = 0;
    if (!from || !to || muon_path_exists(to) || muon_stat(from, &entry) ||
        (S_ISDIR(entry.st_mode)
          ? (muon_ensure_directory(to) || muon_copy_directory_contents(from, to, &files))
          : muon_copy_file_with_source_mode(from, to)))
      result = -1;
    free(from);
    free(to);
    if (result) break;
  }
  muon_closedir(dir);
  return result;
}

// Roll back just the entries already moved. A missing source in the new
// payload tells us that its destination was installed before the interruption.
static int move_portable(const char *from, const char *to, yyjson_val *files,
                         int restore) {
  if (!yyjson_is_obj(files)) return -1;
  size_t i, max;
  yyjson_val *key, *value;
  yyjson_obj_foreach(files, i, max, key, value) {
    const char *name = yyjson_get_str(key);
    if (!safe_member(name)) return -1;
    char *source = muon_path_join_exact(from, name);
    char *target = muon_path_join_exact(to, name);
    int skip = restore && source && target &&
               (!muon_path_exists(source) || muon_path_exists(target));
    free(source);
    free(target);
    if (!skip && move_member(from, to, name)) return -1;
  }
  return 0;
}

static int rollback(MuonUpdate *u) {
  if (!muon_path_exists(u->backup)) return muon_remove_recursive(u->journal);
  if (!u->portable) {
    if (muon_remove_recursive(u->runtime) || muon_rename(u->backup, u->runtime)) return -1;
  } else {
    yyjson_doc *old = manifest(u->backup);
    if (old) {
      yyjson_doc *next = muon_json_read_file(u->journal);
      int failed = !next || move_portable(u->runtime, u->payload,
          yyjson_obj_get(yyjson_doc_get_root(next), "files"), 1) ||
          move_portable(u->backup, u->runtime,
          yyjson_obj_get(yyjson_doc_get_root(old), "files"), 1);
      yyjson_doc_free(next);
      yyjson_doc_free(old);
      if (failed) return -1;
      char *path = muon_path_join(u->runtime, MANIFEST);
      int result = !path || muon_remove_recursive(path) ||
                   move_member(u->backup, u->runtime, MANIFEST);
      free(path);
      if (result) return -1;
    }
    if (muon_remove_recursive(u->backup)) return -1;
  }
  return muon_remove_recursive(u->journal);
}

static int activate(MuonUpdate *u) {
  char hash[65];
  if (!get(u, "digest") || muon_fingerprint_directory_contents(u->payload, hash) ||
      !equal(hash, get(u, "digest"))) return -1;
  yyjson_doc *old = manifest(u->runtime);
  yyjson_doc *next = manifest(u->payload);
  yyjson_val *old_files = old ? yyjson_obj_get(yyjson_doc_get_root(old), "files") : NULL;
  yyjson_val *root = next ? yyjson_doc_get_root(next) : NULL;
  yyjson_val *files = yyjson_obj_get(root, "files");
  char *path = muon_path_join(u->payload, MANIFEST);
  int result = -1;
  if (!path || !yyjson_is_obj(old_files) || !yyjson_is_obj(files) ||
      !yyjson_equals_str(yyjson_obj_get(root, "version"), field(candidate(u), "version")) ||
      muon_remove_recursive(u->backup) || muon_copy_file(path, u->journal, 0600)) goto done;
  if (u->portable) {
    if (muon_ensure_directory(u->backup) ||
        move_member(u->runtime, u->backup, MANIFEST) ||
        move_portable(u->runtime, u->backup, old_files, 0) ||
        move_portable(u->payload, u->runtime, files, 0) ||
        move_member(u->payload, u->runtime, MANIFEST)) goto done;
  } else {
    if (copy_application(u, old_files) ||
        muon_rename(u->runtime, u->backup) || muon_rename(u->payload, u->runtime))
      goto done;
  }
  u->trial = 1;
  result = 0;
done:
  free(path);
  yyjson_doc_free(next);
  yyjson_doc_free(old);
  return result;
}

static void exclude(MuonUpdate *u) {
  const char *sha1 = get(u, "sha1"), *old = get(u, "excluded");
  if (!sha1 || (old && strstr(old, sha1))) return;
  size_t length = (old ? strlen(old) : 0) + strlen(sha1) + 2;
  char *list = malloc(length);
  if (list) {
    snprintf(list, length, "%s%s\n", old ? old : "", sha1);
    set(u, "excluded", list);
    free(list);
  }
}

static int outcome(MuonUpdate *u, const char *status) {
  const char *version = field(candidate(u), "version");
  const char *id = field(candidate(u), "id");
  yyjson_mut_val *last = yyjson_mut_obj(u->doc);
  if (id) yyjson_mut_obj_add_strcpy(u->doc, last, "candidateId", id);
  if (version) yyjson_mut_obj_add_strcpy(u->doc, last, "version", version);
  yyjson_mut_obj_add_str(u->doc, last, "status", status);
  put(u, "lastActivation", last);
  if (equal(status, "applied")) set(u, "currentVersion", version);
  else exclude(u);
  clear_candidate(u);
  return save(u);
}

static Endpoint open_lock_file(const char *file) {
  Endpoint handle = CLOSED;
#ifdef _WIN32
  muon_windows_path path = {0};
  if (!muon_windows_io_path(file, MUON_WINDOWS_PATH_FILE, &path)) {
    handle = CreateFileW(path.value, GENERIC_READ | GENERIC_WRITE,
        FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (handle == INVALID_HANDLE_VALUE) handle = CLOSED;
    muon_windows_path_destroy(&path);
  }
#else
  handle = open(file, O_RDWR | O_CREAT, 0600);
#endif
  return handle;
}

static int lock_file(Endpoint handle, int exclusive, int wait) {
#ifdef _WIN32
  OVERLAPPED offset = {0};
  DWORD flags = (exclusive ? LOCKFILE_EXCLUSIVE_LOCK : 0) |
                (wait ? 0 : LOCKFILE_FAIL_IMMEDIATELY);
  return LockFileEx(handle, flags, 0, 1, 0, &offset) ? 0 : -1;
#else
  int result;
  do {
    result = flock(handle, (exclusive ? LOCK_EX : LOCK_SH) | (wait ? 0 : LOCK_NB));
  } while (result && errno == EINTR);
  return result;
#endif
}

static int lease(MuonUpdate *u, int exclusive) {
  return lock_file(u->lease, exclusive, !exclusive);
}

// A worker can be terminated at any instruction. The OS owns the lock
// lifetime, so neither the cache nor the app can retain an ownerless lock.
static void unlock_update(MuonUpdate *u) {
  close_endpoint(u->guard);
  u->guard = CLOSED;
}

static int lock_update(MuonUpdate *u, const char *file,
                       MuonPrepareProgressCallback waiting) {
  u->guard = open_lock_file(file);
  if (u->guard == CLOSED) return -1;
#ifndef _WIN32
  if (fcntl(u->guard, F_SETFD, FD_CLOEXEC) < 0) {
    unlock_update(u);
    return -1;
  }
#endif
  if (waiting) {
    if (!lock_file(u->guard, 1, 0)) return 0;
    muon_report_progress(waiting, u, MUON_PREPARE_PROGRESS_PHASE_DOWNLOADING,
                         "Waiting for CEF cache...", 0, 0, 0);
  }
  if (!lock_file(u->guard, 1, 1)) return 0;
  unlock_update(u);
  return -1;
}

static int lock_state(MuonUpdate *u) {
  return lock_update(u, u->lock, NULL);
}

static void release(MuonUpdate *u) {
#ifdef _WIN32
  OVERLAPPED offset = {0};
  UnlockFileEx(u->lease, 0, 1, 0, &offset);
#else
  flock(u->lease, LOCK_UN);
#endif
}

MuonUpdate *muon_update_open(const char *runtime, const char *cache,
                             const char *app, int portable) {
  MuonUpdate *u = calloc(1, sizeof(*u));
  if (!u) return NULL;
  u->parent = u->child = u->events = u->lease = u->guard = CLOSED;
  u->portable = portable;
  u->runtime = runtime;
  u->app = app;
  char *base = portable ? muon_duplicate_string(runtime) : muon_parent_directory(runtime);
  u->root = base ? muon_path_join(base, "cef-update") : NULL;
  free(base);
  if (!u->root || muon_ensure_directory(u->root) || muon_update_reference(&u->ref) ||
      muon_launcher_get_embedded_string("cefUpdateMode", &u->default_mode)) goto fail;
  if (!u->default_mode) u->default_mode = muon_duplicate_string("auto");
  u->cache = cache && *cache ? muon_duplicate_string(cache) : muon_default_cache_dir();
  u->lock = muon_path_join(u->root, "state.lock");
  u->state = muon_path_join(u->root, "state.json");
  u->payload = muon_path_join(u->root, "payload");
  u->backup = muon_path_join(u->root, "previous");
  u->journal = muon_path_join(u->root, "activating.json");
  if (!u->lock || !u->state || !u->payload || !u->backup || !u->journal ||
      !u->cache || !muon_launcher_valid_update_mode(u->default_mode)) goto fail;
  char *file = muon_path_join(u->root, "in-use");
  if (!file) goto fail;
  u->lease = open_lock_file(file);
  free(file);
  if (u->lease == CLOSED) goto fail;
  u->exclusive = !lease(u, 1);
  if (!u->exclusive && lease(u, 0)) goto fail;
  if (u->exclusive && muon_path_exists(u->journal)) {
    if (reload(u) || rollback(u) || outcome(u, "rolled-back")) goto fail;
  }
  return u;
fail:
  muon_update_close(u);
  return NULL;
}

// A catalog refresh may run while a prepared candidate awaits consent.
// Neither the refresh nor its cancellation can revoke the existing decision.
static int restore_prepared_phase(MuonUpdate *u) {
  const char *previous = get(u, "reservedPhase");
  if (!equal(previous, "ready") && !equal(previous, "scheduled")) return 0;
  set(u, "phase", previous);
  set(u, "reservedPhase", NULL);
  return 1;
}

int muon_update_begin(MuonUpdate *u, int allow_activation) {
  u->retry = !allow_activation;
  if (lock_state(u)) return -1;
  int result = reload(u);
  if (!result && u->exclusive && get(u, "operationId")) {
    // No previous launcher can own this transfer once the lease is exclusive.
    set(u, "operationId", NULL);
    if (!restore_prepared_phase(u)) {
      set(u, "phase", "cancelled");
      muon_remove_recursive(u->payload);
    }
    char *temp = muon_path_join(u->root, "extracting");
    if (temp) muon_remove_recursive(temp);
    free(temp);
  }
  if (!result && u->settings.update_requested && !u->settings.cef_refreshed)
    u->launch_refresh = u->settings.refresh_id;
  if (!result && phase(u, "scheduled") && allow_activation) {
    if (!u->exclusive) u->blocked = 1;
    else if (activate(u)) result = rollback(u) || outcome(u, "failed");
  }
  if (!result) result = save(u);
  if (u->exclusive && !u->trial) {
    release(u);
    u->exclusive = 0;
    if (lease(u, 0)) result = -1;
  }
  unlock_update(u);
  return result;
}

// A forwarded invocation or a recycle request can exit before the first
// browser exists. Put back just the verified CEF entries for the next start.
static int defer_activation(MuonUpdate *u) {
  yyjson_doc *next = manifest(u->runtime);
  if (!next) return -1;
  yyjson_val *files = yyjson_obj_get(yyjson_doc_get_root(next), "files");
  int failure = muon_ensure_directory(u->payload) ||
      move_portable(u->runtime, u->payload, files, 0) ||
      move_member(u->runtime, u->payload, MANIFEST);
  yyjson_doc_free(next);
  return failure;
}

int muon_update_finish(MuonUpdate *u, int code) {
  if (!u) return 0;
  int deferred = code == 0 || code == 88;
  if (u->retry && !u->started && !deferred) {
    if (lock_state(u)) return -1;
    yyjson_mut_val *last = yyjson_mut_obj_get(u->data, "lastActivation");
    int failed = !last || !yyjson_mut_obj_put(last, yyjson_mut_str(u->doc, "status"),
        yyjson_mut_str(u->doc, "failed")) || save(u);
    unlock_update(u);
    muon_print_error("Neither the updated nor the previous CEF started successfully.\n");
    return failed ? -1 : 0;
  }
  if (!u->trial) return 0;
  if (lock_state(u)) return -1;
  if (deferred && defer_activation(u)) deferred = 0;
  int failed = rollback(u);
  if (!failed && !deferred) failed = outcome(u, "rolled-back");
  unlock_update(u);
  return failed ? -1 : !deferred;
}

void muon_update_close(MuonUpdate *u) {
  if (!u) return;
  if (u->lease != CLOSED) close_endpoint(u->lease);
  if (u->parent != CLOSED) close_endpoint(u->parent);
  if (u->child != CLOSED) close_endpoint(u->child);
  if (u->events != CLOSED) close_endpoint(u->events);
  muon_launcher_config_free(&u->settings);
  yyjson_mut_doc_free(u->doc);
  free(u->default_mode);
  free(u->root);
  free(u->cache);
  free(u->lock);
  free(u->state);
  free(u->payload);
  free(u->backup);
  free(u->journal);
  free(u);
}

static int write_bytes(Endpoint endpoint, const char *bytes, size_t length) {
  while (length) {
#ifdef _WIN32
    DWORD n;
    if (!WriteFile(endpoint, bytes, (DWORD)length, &n, NULL) || !n) return -1;
#else
    ssize_t n = send(endpoint, bytes, length, MSG_NOSIGNAL);
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0) return -1;
#endif
    bytes += n;
    length -= n;
  }
  return 0;
}

static int send_line(Endpoint endpoint, const char *line) {
  return write_bytes(endpoint, line, strlen(line)) || write_bytes(endpoint, "\n", 1);
}

static void reply(MuonUpdate *u, int request, const char *value) {
  char prefix[32];
  snprintf(prefix, sizeof(prefix), "%d ", request);
  char *json = value ? NULL : snapshot(u);
  if (!write_bytes(u->parent, prefix, strlen(prefix)))
    send_line(u->parent, value ? value : json ? json : "null");
  free(json);
}

static void progress(const MuonPrepareProgress *event, void *context) {
  MuonUpdate *u = context;
  const char *name = phase(u, "checking") ? "checking"
      : event->phase == MUON_PREPARE_PROGRESS_PHASE_INSTALLING ? "extracting"
      : event->phase == MUON_PREPARE_PROGRESS_PHASE_VERIFYING ? "verifying"
      : "downloading";
  char line[128];
  snprintf(line, sizeof(line), "%s %llu %llu", name, event->current,
           event->determinate ? event->total : 0);
  send_line(u->events, line);
}

static const char *check_catalog(MuonUpdate *u, MuonCefArtifact *artifact) {
  int updated = 0;
  const char *fixed = pin(u);
  int requested = u->settings.update_requested;
  if (requested || (!equal(fixed, u->ref.version) &&
                    !equal(fixed, get(u, "currentVersion")))) {
    if (muon_ensure_directory(u->cache) ||
        muon_prepare_ensure_cef_catalog_cache_with_status_progress(
            u->cache, 1, &updated, progress, u) || !updated) return "network";
  }
  if (muon_cef_check_candidate(u->cache, &u->ref, u->settings.cef_version_policy,
        u->settings.cef_exact_version, get(u, "currentVersion"),
        get(u, "excluded"), artifact)) return "catalog";
  if (artifact->version && (!artifact->size || strlen(artifact->sha1) != 40 ||
      strspn(artifact->sha1, "0123456789abcdefABCDEF") != 40)) return "catalog";
  return NULL;
}

static int move_directory_entries(const char *from, const char *to) {
  MuonDirectory *dir = muon_opendir(from);
  if (!dir) return -1;
  const char *name;
  int error = 0;
  while ((name = muon_readdir(dir))) {
    if (equal(name, ".") || equal(name, "..")) continue;
    if (!safe_member(name) || move_member(from, to, name)) {
      error = -1;
      break;
    }
  }
  muon_closedir(dir);
  return error;
}

static const char *extract_candidate(MuonUpdate *u, const char *archive,
                                     char digest[65]) {
  char *temp = muon_path_join(u->root, "extracting");
  char *release = temp ? muon_path_join(temp, "Release") : NULL;
  char *resources = temp ? muon_path_join(temp, "Resources") : NULL;
  char *header = temp ? muon_path_join3(temp, "include", "cef_api_versions.h") : NULL;
  char *contents = NULL;
  const char *error = "extraction";
  size_t files = 0;
  if (!release || !resources || !header ||
      muon_remove_recursive(temp) || muon_ensure_directory(temp) ||
      muon_extract_tar_bz2_archive_progress(archive, temp, 1, &files, progress, u,
          MUON_PREPARE_PROGRESS_PHASE_INSTALLING, "Extracting CEF update...")) goto done;
  contents = muon_read_text_file(header);
  if (!contents || !muon_cef_header_matches(contents, &u->ref)) {
    error = "incompatible";
    goto done;
  }
  char *licenses = muon_path_join(resources, "cef-licenses");
  int failed = !licenses || muon_ensure_directory(licenses) ||
      move_member(temp, licenses, "LICENSE.txt") || move_member(temp, licenses, "CREDITS.html");
  free(licenses);
  if (failed || muon_remove_recursive(u->payload) || muon_ensure_directory(u->payload) ||
      muon_update_record_files(u->payload, release, resources, field(candidate(u), "version")) ||
      move_directory_entries(release, u->payload) ||
      move_directory_entries(resources, u->payload) ||
      muon_fingerprint_directory_contents(u->payload, digest)) goto done;
  error = NULL;
done:
  if (error && errno == ENOSPC) error = "disk-full";
  if (temp) muon_remove_recursive(temp);
  free(temp);
  free(header);
  free(contents);
  free(release);
  free(resources);
  return error;
}

static const char *prepare_candidate(MuonUpdate *u, MuonCefArtifact *artifact,
                                     char digest[65]) {
  const char *version = field(candidate(u), "version");
  if (!version || muon_cef_artifact_from_candidate(&u->ref, version, get(u, "file"),
        get(u, "sha1"), yyjson_mut_get_uint(yyjson_mut_obj_get(candidate(u), "sizeBytes")),
        artifact)) return "integrity";
  char *archive = NULL;
  if (muon_prepare_ensure_cef_artifact_cache_progress(u->cache, artifact, 0,
        &archive, progress, u))
    return errno == ENOSPC ? "disk-full" : errno == EBADMSG ? "integrity" : "network";
  const char *error = extract_candidate(u, archive, digest);
  free(archive);
  return error;
}

static int same_candidate(MuonUpdate *u, const MuonCefArtifact *artifact) {
  return artifact->version && equal(artifact->version, field(candidate(u), "version")) &&
      equal(artifact->file_name, get(u, "file")) && equal(artifact->sha1, get(u, "sha1")) &&
      artifact->size == yyjson_mut_get_uint(yyjson_mut_obj_get(candidate(u), "sizeBytes"));
}

static void offer(MuonUpdate *u, const MuonCefArtifact *artifact) {
  count(u, "attempts", 0);
  if (same_candidate(u, artifact)) {
    count(u, "checked", (unsigned long long)time(NULL));
    set(u, "phase", "available");
    return;
  }
  clear_candidate(u);
  count(u, "checked", (unsigned long long)time(NULL));
  if (!artifact->version) {
    if (!phase(u, "pinned")) set(u, "phase", "up-to-date");
    return;
  }
  char id[64];
  next_id(u, id);
  yyjson_mut_val *object = yyjson_mut_obj(u->doc);
  yyjson_mut_obj_add_strcpy(u->doc, object, "id", id);
  yyjson_mut_obj_add_strcpy(u->doc, object, "version", artifact->version);
  yyjson_mut_obj_add_uint(u->doc, object, "sizeBytes", artifact->size);
  put(u, "candidate", object);
  set(u, "file", artifact->file_name);
  set(u, "sha1", artifact->sha1);
  set(u, "phase", "available");
}

// No state lock is held over a transfer. Publish only if the operation
// still belongs to this launcher and its original configuration.
static int run_worker(MuonUpdate *u) {
  const int check = phase(u, "checking");
  const unsigned long long refresh = number(u, "checkingRequest");
  char *id = muon_duplicate_string(get(u, "operationId"));
  char digest[65];
  MuonCefArtifact artifact = {0};
  // Catalog selection must read the catalog this worker just fetched. A
  // second application can reuse an archive after its first reader has
  // verified and unpacked it. Never hold the application lock while waiting.
  const char *key = check ? "catalog" : get(u, "sha1");
  char *directory = muon_path_join(u->cache, "cef-lock-files");
  char *cache_lock = directory && key && (check || (strlen(key) == 40 &&
      strspn(key, "0123456789abcdefABCDEF") == 40))
      ? muon_path_join(directory, key) : NULL;
  const char *error = "integrity";
  if (cache_lock) {
    if (muon_ensure_directory(directory) || lock_update(u, cache_lock, progress)) {
      error = errno == ENOSPC ? "disk-full" : "worker";
    } else {
      error = check ? check_catalog(u, &artifact)
                    : prepare_candidate(u, &artifact, digest);
      unlock_update(u);
    }
    free(cache_lock);
  }
  free(directory);
  int result = -1;
  if (lock_state(u)) goto done;
  if (reload(u) || !equal(id, get(u, "operationId"))) goto unlock;
  set(u, "operationId", NULL);
  const int retained = check && restore_prepared_phase(u);
  if (error) {
    if (equal(error, "incompatible")) exclude(u);
    if (!retained) set(u, "phase", "failed");
    set(u, "error", error);
    if (!check) muon_remove_recursive(u->payload);
    count(u, "retryAfter", time(NULL) + 3600);
  } else if (check) {
    if (retained && (phase(u, "scheduled") || !artifact.version ||
                     same_candidate(u, &artifact))) {
      count(u, "checked", (unsigned long long)time(NULL));
    } else {
      if (retained) muon_remove_recursive(u->payload);
      offer(u, &artifact);
    }
    u->settings.cef_last_catalog_update_unix = number(u, "checked");
    if (refresh && u->settings.refresh_id == refresh) {
      u->settings.cef_refreshed = 1;
      if (u->settings.node_refreshed) {
        u->settings.update_requested = 0;
        u->settings.update_requested_at_unix = u->settings.refresh_id = 0;
        u->settings.node_refreshed = u->settings.cef_refreshed = 0;
      }
    }
    if (muon_launcher_config_write(u->runtime, &u->settings)) goto unlock;
  } else {
    set(u, "digest", digest);
    set(u, "phase", equal(mode(u), "auto") ? "scheduled" : "ready");
  }
  result = save(u);
unlock:
  unlock_update(u);
done:
  free(id);
  muon_prepare_free_cef_artifact(&artifact);
  send_line(u->events, result ? "failed" : "done");
  return result;
}

#ifdef _WIN32
static int make_pair(Endpoint *parent, Endpoint *child, int browser) {
  wchar_t name[128];
  static unsigned serial;
  swprintf(name, 128, L"\\\\.\\pipe\\muon-cef-%lu-%lu-%u",
           GetCurrentProcessId(), GetTickCount(), ++serial);
  *parent = CreateNamedPipeW(name, PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
      PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
      1, 65536, 65536, 0, NULL);
  if (*parent == INVALID_HANDLE_VALUE) {
    *parent = CLOSED;
    return -1;
  }
  SECURITY_ATTRIBUTES security = {sizeof(security), NULL, TRUE};
  *child = CreateFileW(name, GENERIC_READ | GENERIC_WRITE, 0, &security,
                       OPEN_EXISTING, browser ? FILE_FLAG_OVERLAPPED : 0, NULL);
  if (*child == INVALID_HANDLE_VALUE) {
    CloseHandle(*parent);
    *parent = *child = CLOSED;
    return -1;
  }
  return 0;
}
#else
static int make_pair(Endpoint *parent, Endpoint *child, int browser) {
  int pair[2];
  if (socketpair(AF_UNIX, SOCK_STREAM, 0, pair)) return -1;
  *parent = pair[0];
  *child = pair[1];
  fcntl(*parent, F_SETFD, FD_CLOEXEC);
  if (!browser) fcntl(*child, F_SETFD, FD_CLOEXEC);
  return 0;
}
#endif

int muon_update_connect(MuonUpdate *u) {
  if (!u) return 0;
  if (make_pair(&u->parent, &u->child, 1)) return -1;
  char value[32];
  snprintf(value, sizeof(value), "%llu", (unsigned long long)(uintptr_t)u->child);
#ifdef _WIN32
  return SetEnvironmentVariableA(CHANNEL, value) ? 0 : -1;
#else
  return setenv(CHANNEL, value, 1);
#endif
}

static int receive_line(Endpoint source, char *line, size_t size) {
  size_t offset = 0;
  while (offset + 1 < size) {
#ifdef _WIN32
    DWORD n;
    if (!ReadFile(source, line + offset, 1, &n, NULL) || !n) return -1;
#else
    ssize_t n = read(source, line + offset, 1);
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0) return -1;
#endif
    if (line[offset] == '\n') {
      line[offset] = '\0';
      return 0;
    }
    ++offset;
  }
  return -1;
}

#ifdef _WIN32
int muon_update_worker(const char *handle) {
  HANDLE pipe = (HANDLE)(uintptr_t)strtoull(handle, NULL, 10);
  char runtime[32768], portable[8], app[1024], id[64];
  if (!pipe || GetFileType(pipe) != FILE_TYPE_PIPE ||
      !SetHandleInformation(pipe, HANDLE_FLAG_INHERIT, 0) ||
      receive_line(pipe, runtime, sizeof(runtime)) ||
      receive_line(pipe, portable, sizeof(portable)) ||
      receive_line(pipe, app, sizeof(app)) || receive_line(pipe, id, sizeof(id))) return 1;
  MuonUpdate *u = muon_update_open(runtime, NULL, app, equal(portable, "1"));
  if (!u) return 1;
  u->events = pipe;
  int result = reload(u) || !equal(id, get(u, "operationId")) || run_worker(u);
  muon_update_close(u);
  return result;
}
#endif

static void reap(MuonUpdate *u, int cancel) {
  if (u->worker) {
#ifdef _WIN32
    if (cancel) TerminateJobObject(u->job, 1);
    WaitForSingleObject(u->worker, INFINITE);
    CloseHandle(u->worker);
    CloseHandle(u->job);
    u->job = NULL;
#else
    if (cancel) kill(-u->worker, SIGKILL);
    while (waitpid(u->worker, NULL, 0) < 0 && errno == EINTR) {}
#endif
    u->worker = 0;
  }
  if (u->events != CLOSED) close_endpoint(u->events);
  u->events = CLOSED;
}

static int spawn_worker(MuonUpdate *u) {
  Endpoint writer;
  if (make_pair(&u->events, &writer, 0)) return -1;
#ifdef _WIN32
  wchar_t path[32768];
  DWORD length = GetModuleFileNameW(NULL, path, 32768);
  char *exe = length && length < 32768 ? muon_utf8_from_wide(path) : NULL;
  char handle[32];
  snprintf(handle, sizeof(handle), "%llu", (unsigned long long)(uintptr_t)writer);
  char *argv[] = {exe, "--muon-cef-worker", handle, NULL};
  u->job = CreateJobObjectW(NULL, NULL);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {0};
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (exe && u->job && SetInformationJobObject(u->job, JobObjectExtendedLimitInformation,
      &limits, sizeof(limits))) u->worker = muon_start_windows_process(argv, NULL);
  free(exe);
  CloseHandle(writer);
  if (!u->worker || !AssignProcessToJobObject(u->job, u->worker) ||
      send_line(u->events, u->runtime) || send_line(u->events, u->portable ? "1" : "0") ||
      send_line(u->events, u->app) || send_line(u->events, get(u, "operationId"))) {
    if (u->worker) TerminateProcess(u->worker, 1);
    else if (u->job) CloseHandle(u->job);
    reap(u, 1);
    return -1;
  }
#else
  pid_t pid = fork();
  if (!pid) {
    setpgid(0, 0);
    close(u->parent);
    close(u->events);
    close(u->lease);
    // The child must open its own state lock after the parent publishes.
    unlock_update(u);
    u->events = writer;
    _exit(run_worker(u) ? 1 : 0);
  }
  close(writer);
  if (pid < 0) {
    reap(u, 0);
    return -1;
  }
  setpgid(pid, pid);
  u->worker = pid;
#endif
  return 0;
}

static int finish_operation(MuonUpdate *u, int cancel) {
  int cancelled = 0;
  int request = u->request;
  u->request = 0;
  char *id = muon_duplicate_string(get(u, "operationId"));
  reap(u, cancel);
  if (!lock_state(u)) {
    if (!reload(u) && equal(id, get(u, "operationId"))) {
      if (!restore_prepared_phase(u))
        set(u, "phase", cancel ? "cancelled" : "failed");
      set(u, "operationId", NULL);
      if (!cancel) {
        set(u, "error", "worker");
        count(u, "retryAfter", time(NULL) + 3600);
      }
      if (!save(u)) cancelled = cancel;
    }
    unlock_update(u);
  }
  free(id);
  if (request) reply(u, request, NULL);
  for (size_t i = 0; i < u->waiters; ++i) reply(u, u->waiting[i], NULL);
  u->waiters = 0;
  reply(u, 0, NULL);
  return cancelled;
}

static int start_operation(MuonUpdate *u, int request, const char *id) {
  if (u->worker && request && u->waiters < sizeof(u->waiting) / sizeof(u->waiting[0]) &&
      (phase(u, "checking") ? !id : equal(id, field(candidate(u), "id")))) {
    u->waiting[u->waiters++] = request;
    return 0;
  }
  if (u->worker || lock_state(u)) return -1;
  int result = -1;
  if (reload(u) || get(u, "operationId") ||
      (id && !equal(field(candidate(u), "id"), id))) goto done;
  if (phase(u, "scheduled") || phase(u, "ready")) {
    if (id || (phase(u, "scheduled") && !u->launch_refresh)) goto done;
    set(u, "reservedPhase", get(u, "phase"));
  }
  char operation[64];
  next_id(u, operation);
  set(u, "phase", id ? "downloading" : "checking");
  set(u, "operationId", operation);
  count(u, "checkingRequest", id ? 0 : u->launch_refresh);
  set(u, "error", NULL);
  if (save(u)) goto done;
  if (spawn_worker(u)) {
    if (!restore_prepared_phase(u)) set(u, "phase", "failed");
    set(u, "operationId", NULL);
    set(u, "error", "worker");
    save(u);
    goto done;
  }
  u->request = request;
  reply(u, 0, NULL);
  result = 0;
done:
  unlock_update(u);
  return result;
}

static void plan_next(MuonUpdate *u) {
  u->deadline = 0;
  // A reservation fixes the next version. A declined or interrupted offer
  // still needs periodic checks, even across launcher restarts.
  if (!u->started || u->worker || phase(u, "scheduled") || get(u, "operationId")) return;
  if (phase(u, "available") && automatic(u)) {
    const char *id = field(candidate(u), "id");
    char *copy = id ? muon_duplicate_string(id) : NULL;
    if (copy) start_operation(u, 0, copy);
    free(copy);
    return;
  }
  unsigned long long interval = u->settings.catalog_refresh_interval_seconds;
  unsigned long long now = (unsigned long long)time(NULL);
  if (equal(mode(u), "manual") || phase(u, "pinned") || !interval) return;
  u->deadline = number(u, "checked") + interval;
  if (!number(u, "checked")) u->deadline = now;
  if (phase(u, "failed") || (phase(u, "ready") && get(u, "error"))) {
    int retry = phase(u, "failed") && automatic(u) && equal(get(u, "error"), "network") &&
                candidate(u) && number(u, "attempts") < 3;
    if (retry || u->deadline < number(u, "retryAfter")) u->deadline = number(u, "retryAfter");
    if (retry && u->deadline <= now) {
      count(u, "attempts", number(u, "attempts") + 1);
      save(u);
      char *id = muon_duplicate_string(field(candidate(u), "id"));
      u->deadline = 0;
      start_operation(u, 0, id);
      free(id);
      return;
    }
  }
  if (u->deadline <= now) {
    u->deadline = 0;
    start_operation(u, 0, NULL);
  }
}

static int started(MuonUpdate *u, char *version) {
  char *hash = strchr(version, ' ');
  if (!hash) return -1;
  *hash++ = '\0';
  if (!equal(hash, u->ref.api_hash)) return -1;
  if (u->trial) {
    if (!equal(version, field(candidate(u), "version")) || lock_state(u))
      return -1;
    int result = outcome(u, "applied");
    if (!result) {
      u->trial = 0;
      if (!muon_remove_recursive(u->journal)) muon_remove_recursive(u->backup);
      release(u);
      u->exclusive = 0;
      result = lease(u, 0);
    }
    unlock_update(u);
    if (result) return -1;
  }
  u->started = 1;
  if (u->launch_refresh) {
    start_operation(u, 0, NULL);
    u->launch_refresh = 0;
  }
  else plan_next(u);
  return 0;
}

static int update_level(const char *mode) {
  return equal(mode, "auto") ? 3 : equal(mode, "prepare-only") ? 2 :
         equal(mode, "check-only") ? 1 : 0;
}

static int patch_text(yyjson_val *object, const char *key, char **text,
                      int *present, const char *fallback) {
  yyjson_val *entry = yyjson_obj_get(object, key);
  if (!entry) return 0;
  const char *value = yyjson_is_null(entry) ? fallback : yyjson_get_str(entry);
  if (!value || strpbrk(value, "\r\n") ||
      (yyjson_is_str(entry) && yyjson_get_len(entry) != strlen(value))) return -1;
  char *copy = muon_duplicate_string(value);
  if (!copy) return -1;
  free(*text);
  *text = copy;
  *present = !yyjson_is_null(entry);
  return 0;
}

static int patch_settings(MuonUpdate *u, const char *arg) {
  if (!arg || *arg < '0' || *arg > '7' || arg[1] != ' ') return -1;
  int allowed = *arg - '0';
  yyjson_doc *doc = yyjson_read(arg + 2, strlen(arg + 2), 0);
  if (!doc) return -1;
  yyjson_val *root = yyjson_doc_get_root(doc);
  char *policy = NULL;
  int result = -1;
  if (!yyjson_is_obj(root) || muon_launcher_get_embedded_default_version_policy(&policy))
    goto done;
  MuonLauncherConfig *s = &u->settings;
  yyjson_val *value = yyjson_obj_get(root, "cefUpdateMode");
  if (value) {
    const char *next = yyjson_is_null(value) ? u->default_mode : yyjson_get_str(value);
    if (!muon_launcher_valid_update_mode(next)) goto done;
    for (int i = update_level(mode(u)); i < update_level(next); ++i)
      if (!(allowed & (1 << i))) goto done;
    strcpy(s->cef_update_mode, yyjson_is_null(value) ? "" : next);
  }
  if (patch_text(root, "cefVersionPolicy", &s->cef_version_policy,
                 &s->has_cef_version_policy, policy ? policy : "tested") ||
      patch_text(root, "cefExactVersion", &s->cef_exact_version,
                 &s->has_cef_exact_version, "")) goto done;
  value = yyjson_obj_get(root, "catalogRefreshIntervalSeconds");
  if (yyjson_is_null(value))
    s->catalog_refresh_interval_seconds = MUON_LAUNCHER_DEFAULT_CATALOG_REFRESH_INTERVAL_SECONDS;
  else if (value && muon_json_get_uint64(root, "catalogRefreshIntervalSeconds",
                                          &s->catalog_refresh_interval_seconds)) goto done;
  result = muon_launcher_config_validate(s);
done:
  free(policy);
  yyjson_doc_free(doc);
  return result;
}

static void settings_request(MuonUpdate *u, int request, const char *patch) {
  if (lock_state(u)) {
    reply(u, request, "null");
    return;
  }
  int result = reload(u), changed = 0;
  if (!result && patch) {
    result = patch_settings(u, patch);
    if (!result) changed = !equal(mode(u), get(u, "mode")) ||
        !equal(u->settings.cef_version_policy, get(u, "policy")) ||
        !equal(u->settings.cef_exact_version, get(u, "exact"));
  } else if (!result) {
    count(u, "serial", number(u, "serial") + 1);
    u->settings.update_requested = 1;
    u->settings.update_requested_at_unix = (unsigned long long)time(NULL);
    u->settings.refresh_id = number(u, "serial");
    u->settings.node_refreshed = u->settings.cef_refreshed = 0;
  }
  if (!result) result = muon_launcher_config_write(u->runtime, &u->settings);
  if (!result && patch) result = reload(u);
  if (!result) result = save(u);
  if (result) reload(u);
  unlock_update(u);
  if (!result && changed && u->worker) finish_operation(u, 1);
  reply(u, request, result ? "null" : "true");
  if (!result && patch) {
    reply(u, 0, NULL);
    plan_next(u);
  }
}

static void handle_request(MuonUpdate *u, char *line) {
  char *action = NULL;
  long request = strtol(line, &action, 10);
  if (request <= 0 || request > 2147483647 || *action != ' ') return;
  ++action;
  char *arg = strchr(action, ' ');
  if (arg) *arg++ = '\0';
  if (equal(action, "started") && arg && !u->started) {
    reply(u, request, started(u, arg) ? "false" : "true");
  } else if (equal(action, "trigger") || (equal(action, "settings") && arg)) {
    settings_request(u, request, equal(action, "settings") ? arg : NULL);
  } else if (equal(action, "get")) {
    if (!u->worker && !u->trial) reload(u);
    reply(u, request, NULL);
  } else if (equal(action, "check") || (equal(action, "prepare") && arg)) {
    if (start_operation(u, request, equal(action, "prepare") ? arg : NULL)) {
      int known = (phase(u, "ready") || phase(u, "scheduled")) &&
                  equal(arg, field(candidate(u), "id"));
      reply(u, request, equal(action, "check") || known ? NULL : "null");
    }
  } else if (equal(action, "schedule") && arg) {
    if (u->worker) { reply(u, request, "false"); return; }
    if (lock_state(u)) { reply(u, request, "null"); return; }
    int result = 0;
    if (reload(u)) result = -1;
    else if (phase(u, "ready") && equal(arg, field(candidate(u), "id"))) {
      set(u, "phase", "scheduled");
      result = save(u) ? -1 : 1;
      if (result < 0) set(u, "phase", "ready");
    }
    unlock_update(u);
    reply(u, request, result < 0 ? "null" : result ? "true" : "false");
    if (result == 1) reply(u, 0, NULL);
  } else if (equal(action, "cancel")) {
    int matches = u->worker && equal(arg, get(u, "operationId"));
    int cancelled = matches && finish_operation(u, 1);
    if (cancelled && !equal(mode(u), "manual") && !phase(u, "scheduled")) {
      unsigned long long interval = u->settings.catalog_refresh_interval_seconds;
      u->deadline = interval ? time(NULL) + interval : 0;
    }
    reply(u, request, cancelled ? "true" : "false");
  } else reply(u, request, "null");
}

static void handle_event(MuonUpdate *u, const char *line) {
  char name[32];
  unsigned long long received, total;
  if (!line || sscanf(line, "%31s %llu %llu", name, &received, &total) != 3) {
    finish_operation(u, 0);
    plan_next(u);
    return;
  }
  if (phase(u, name) && received && number(u, "receivedBytes") + 262144 > received &&
      received != total) return;
  set(u, "phase", name);
  if (equal(name, "downloading")) {
    count(u, "receivedBytes", received);
    if (total) count(u, "totalBytes", total);
  } else {
    put(u, "receivedBytes", NULL);
    put(u, "totalBytes", NULL);
  }
  reply(u, 0, NULL);
}

void muon_update_serve(MuonUpdate *u) {
  if (!u) return;
  close_endpoint(u->child);
  u->child = CLOSED;
#ifdef _WIN32
  SetEnvironmentVariableA(CHANNEL, NULL);
#else
  unsetenv(CHANNEL);
#endif
  for (;;) {
    long long seconds = u->deadline ? (long long)u->deadline - time(NULL) : -1;
    if (u->deadline && seconds <= 0) {
      plan_next(u);
      continue;
    }
    int wait = seconds < 0 ? -1 : seconds > 86400 ? 86400000 : (int)seconds * 1000;
    int event = 0;
#ifdef _WIN32
    DWORD available;
    if (!PeekNamedPipe(u->parent, NULL, 0, NULL, &available, NULL)) break;
    if (!available) {
      if (u->worker && (!PeekNamedPipe(u->events, NULL, 0, NULL, &available, NULL) || available))
        event = 1;
      else {
        Sleep(wait >= 0 && wait < 25 ? (DWORD)wait : 25);
        continue;
      }
    }
#else
    struct pollfd descriptors[2] = {{u->parent, POLLIN, 0}, {u->events, POLLIN, 0}};
    int ready = poll(descriptors, 2, wait);
    if (ready < 0 && errno != EINTR) break;
    if (ready <= 0) continue;
    event = !descriptors[0].revents;
#endif
    char line[8192];
    if (event) handle_event(u, receive_line(u->events, line, sizeof(line)) ? NULL : line);
    else if (!receive_line(u->parent, line, sizeof(line))) handle_request(u, line);
    else break;
  }
  if (u->worker) finish_operation(u, 1);
  close_endpoint(u->parent);
  u->parent = CLOSED;
}
