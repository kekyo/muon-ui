// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#else
#define _POSIX_C_SOURCE 200809L
#endif

#include <ctype.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <time.h>

#ifndef _WIN32
#include <signal.h>
#include <spawn.h>
#include <strings.h>
#include <sys/wait.h>
#include <unistd.h>
#else
#include <direct.h>
#include <io.h>
#include <process.h>
#include <share.h>
#endif

#include "archive.h"
#include "archive_entry.h"
#include "common.h"

#ifndef PATH_MAX
#define PATH_MAX 4096
#endif

#ifdef _WIN32
#define MUON_OPEN_READ_FLAGS (_O_RDONLY | _O_BINARY)
#define MUON_OPEN_WRITE_FLAGS (_O_WRONLY | _O_CREAT | _O_TRUNC | _O_BINARY)
#define MUON_PROGRESS_POLL_MILLISECONDS 100
typedef int MuonSSize;
#else
#define MUON_OPEN_READ_FLAGS O_RDONLY
#define MUON_OPEN_WRITE_FLAGS (O_WRONLY | O_CREAT | O_TRUNC)
typedef ssize_t MuonSSize;

extern char **environ;
#endif

static int g_quiet = 0;
static const char kMuonLockOwnerFile[] = "owner.pid";
static const unsigned long long kMuonOwnerlessLockStaleSeconds = 30;

void muon_set_quiet(int quiet) { g_quiet = quiet; }

void muon_print_error(const char *format, ...) {
  if (g_quiet) {
    return;
  }
  va_list arguments;
  va_start(arguments, format);
  vfprintf(stderr, format, arguments);
  va_end(arguments);
  fflush(stderr);
}

void muon_print_errno(const char *message) {
  if (g_quiet) {
    return;
  }
  perror(message);
  fflush(stderr);
}

#ifdef _WIN32
static void muon_print_windows_path_error(const char *path, DWORD error) {
  if (g_quiet) {
    return;
  }
  char message[512] = {0};
  DWORD length = FormatMessageA(
      FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS |
          FORMAT_MESSAGE_MAX_WIDTH_MASK,
      NULL, error, 0, message, (DWORD)sizeof(message), NULL);
  while (length > 0 &&
         (message[length - 1] == '\r' || message[length - 1] == '\n')) {
    message[--length] = '\0';
  }
  if (length == 0) {
    muon_print_error("%s: Windows error %lu\n", path, (unsigned long)error);
    return;
  }
  muon_print_error("%s: %s (Windows error %lu)\n", path, message,
                   (unsigned long)error);
}
#endif

void muon_log_message(const char *format, ...) {
  if (g_quiet) {
    return;
  }
  va_list arguments;
  va_start(arguments, format);
  const int message_length = vsnprintf(NULL, 0, format, arguments);
  va_end(arguments);
  if (message_length < 0) {
    return;
  }
  char *line = (char *)malloc((size_t)message_length + 2);
  if (line == NULL) {
    return;
  }
  va_start(arguments, format);
  const int written =
      vsnprintf(line, (size_t)message_length + 1, format, arguments);
  va_end(arguments);
  if (written != message_length) {
    free(line);
    return;
  }
  line[message_length] = '\n';
  line[message_length + 1] = '\0';
  fwrite(line, 1, (size_t)message_length + 1, stderr);
  free(line);
  fflush(stderr);
}

void muon_report_progress(MuonPrepareProgressCallback callback,
                          void *user_data,
                          MuonPrepareProgressPhase phase,
                          const char *status,
                          unsigned long long current,
                          unsigned long long total,
                          int determinate) {
  if (callback == NULL) {
    return;
  }
  MuonPrepareProgress progress;
  progress.phase = phase;
  progress.status = status;
  progress.current = current;
  progress.total = total;
  progress.determinate = determinate;
  callback(&progress, user_data);
}

void muon_free_string_array(char **values, size_t count) {
  if (values == NULL) {
    return;
  }
  for (size_t index = 0; index < count; index += 1) {
    free(values[index]);
  }
  free(values);
}

char *muon_duplicate_string(const char *value) {
  const size_t size = strlen(value) + 1;
  char *result = (char *)malloc(size);
  if (result == NULL) {
    return NULL;
  }
  memcpy(result, value, size);
  return result;
}

char *muon_substring(const char *start, size_t length) {
  char *result = (char *)malloc(length + 1);
  if (result == NULL) {
    return NULL;
  }
  memcpy(result, start, length);
  result[length] = '\0';
  return result;
}

static int is_path_separator(char value) {
  return value == '/' || value == '\\';
}

void muon_normalize_path_separators(char *path) {
  if (path == NULL) {
    return;
  }
#ifdef _WIN32
  // Explicit extended paths have literal separator and component semantics.
  if (strncmp(path, "\\\\?\\", 4) == 0) return;
#endif
  for (char *cursor = path; *cursor != '\0'; cursor += 1) {
    if (*cursor == '\\') {
      *cursor = '/';
    }
  }
}

char *muon_duplicate_path_string(const char *value) {
  char *result = muon_duplicate_string(value);
  muon_normalize_path_separators(result);
  return result;
}

char *muon_path_join(const char *left, const char *right) {
  if (left == NULL || left[0] == '\0') {
    return muon_duplicate_string(right);
  }
  if (right == NULL || right[0] == '\0') {
    return muon_duplicate_string(left);
  }
  const int needs_separator = !is_path_separator(left[strlen(left) - 1]);
  const size_t size = strlen(left) + strlen(right) + (needs_separator ? 2 : 1);
  char *result = (char *)malloc(size);
  if (result == NULL) {
    return NULL;
  }
  const char *format = needs_separator ? "%s/%s" : "%s%s";
#ifdef _WIN32
  if (needs_separator && strncmp(left, "\\\\?\\", 4) == 0) format = "%s\\%s";
#endif
  snprintf(result, size, format, left, right);
#ifdef _WIN32
  if (strncmp(left, "\\\\?\\", 4) == 0) {
    // The left side is literal user input. Only the appended structural path
    // (for example, a validated archive entry) uses ordinary separators.
    for (char *cursor = result + strlen(left); *cursor != '\0'; ++cursor) {
      if (*cursor == '/') *cursor = '\\';
    }
  }
#endif
  return result;
}

char *muon_path_join3(const char *first, const char *second,
                      const char *third) {
  char *left = muon_path_join(first, second);
  if (left == NULL) {
    return NULL;
  }
  char *result = muon_path_join(left, third);
  free(left);
  return result;
}

char *muon_parent_directory(const char *path) {
  const char *slash = strrchr(path, '/');
#ifdef _WIN32
  const char *backslash = strrchr(path, '\\');
  if (backslash != NULL && (slash == NULL || backslash > slash)) {
    slash = backslash;
  }
#endif
  if (slash == NULL) {
    return muon_duplicate_string(".");
  }
  if (slash == path) {
    return muon_duplicate_string("/");
  }
#ifdef _WIN32
  if (slash == path + 2 && isalpha((unsigned char)path[0]) &&
      path[1] == ':') {
    return muon_substring(path, 3);
  }
  if (strncmp(path, "\\\\?\\", 4) == 0 && slash == path + 6 && path[5] == ':') {
    return muon_substring(path, 7);
  }
#endif
  return muon_substring(path, (size_t)(slash - path));
}

#ifdef _WIN32
static int windows_path_error(DWORD error) {
  switch (error) {
    case ERROR_FILE_NOT_FOUND:
    case ERROR_PATH_NOT_FOUND: errno = ENOENT; break;
    case ERROR_ALREADY_EXISTS:
    case ERROR_FILE_EXISTS: errno = EEXIST; break;
    case ERROR_ACCESS_DENIED:
    case ERROR_SHARING_VIOLATION:
    case ERROR_LOCK_VIOLATION: errno = EACCES; break;
    case ERROR_NOT_ENOUGH_MEMORY:
    case ERROR_OUTOFMEMORY: errno = ENOMEM; break;
    case ERROR_FILENAME_EXCED_RANGE: errno = ENAMETOOLONG; break;
    case ERROR_NO_UNICODE_TRANSLATION: errno = EILSEQ; break;
    case ERROR_INVALID_NAME:
    case ERROR_INVALID_PARAMETER: errno = EINVAL; break;
    case ERROR_DIRECTORY: errno = ENOTDIR; break;
    case ERROR_DIR_NOT_EMPTY: errno = ENOTEMPTY; break;
    case ERROR_DISK_FULL: errno = ENOSPC; break;
    case ERROR_NOT_SAME_DEVICE: errno = EXDEV; break;
    default: errno = EIO; break;
  }
  SetLastError(error);
  return -1;
}

char *muon_utf8_from_wide(const wchar_t *value) {
  int length = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value, -1,
                                  NULL, 0, NULL, NULL);
  if (length == 0) {
    windows_path_error(GetLastError());
    return NULL;
  }
  char *result = malloc((size_t)length);
  if (result == NULL) return NULL;
  if (!WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value, -1,
                          result, length, NULL, NULL)) {
    DWORD error = GetLastError();
    free(result);
    windows_path_error(error);
    return NULL;
  }
  return result;
}

wchar_t *muon_wide_from_utf8(const char *value) {
  int length = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, value, -1, NULL, 0);
  if (length == 0) {
    windows_path_error(GetLastError());
    return NULL;
  }
  if ((size_t)length > SIZE_MAX / sizeof(wchar_t)) {
    windows_path_error(ERROR_NOT_ENOUGH_MEMORY);
    return NULL;
  }
  wchar_t *result = malloc((size_t)length * sizeof(wchar_t));
  if (result == NULL) return NULL;
  if (!MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, value, -1, result, length)) {
    DWORD error = GetLastError();
    free(result);
    windows_path_error(error);
    return NULL;
  }
  return result;
}

int muon_windows_main(int argc, wchar_t **argv, int (*entry)(int, char **)) {
  char **arguments = calloc((size_t)argc + 1, sizeof(char *));
  if (arguments == NULL) return EXIT_FAILURE;
  for (int index = 0; index < argc; ++index) {
    arguments[index] = muon_utf8_from_wide(argv[index]);
    if (arguments[index] == NULL) {
      muon_print_errno("Failed to convert command-line arguments");
      muon_free_string_array(arguments, (size_t)index);
      return EXIT_FAILURE;
    }
  }
  int result = entry(argc, arguments);
  muon_free_string_array(arguments, (size_t)argc);
  return result;
}

int muon_windows_io_path(const char *path, muon_windows_path_usage usage,
                         muon_windows_path *result) {
  DWORD error = muon_windows_path_normalize_utf8(path, strlen(path), result);
  if (error == ERROR_SUCCESS) error = muon_windows_path_for_io(result, usage);
  if (error == ERROR_SUCCESS) return 0;
  muon_windows_path_destroy(result);
  return windows_path_error(error);
}

static int muon_access(const char *path, int mode) {
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_FILE, &native) != 0) return -1;
  int result = _waccess_s(native.value, mode);
  muon_windows_path_destroy(&native);
  return result == 0 ? 0 : -1;
}

int muon_chmod(const char *path, int mode) {
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_FILE, &native) != 0) return -1;
  int result = _wchmod(native.value, mode & (_S_IREAD | _S_IWRITE));
  muon_windows_path_destroy(&native);
  return result;
}

static int muon_close(int descriptor) { return _close(descriptor); }

static int muon_getpid(void) { return _getpid(); }

static int muon_lstat(const char *path, struct stat *entry) {
  return muon_stat(path, entry);
}

static int muon_mkdir(const char *path, int mode) {
  (void)mode;
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_TREE, &native) != 0) return -1;
  BOOL created = CreateDirectoryW(native.value, NULL);
  DWORD error = created ? ERROR_SUCCESS : GetLastError();
  muon_windows_path_destroy(&native);
  return created ? 0 : windows_path_error(error);
}

static int muon_open(const char *path, int flags, int mode) {
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_FILE, &native) != 0) return -1;
  int descriptor = -1;
  int result = _wsopen_s(&descriptor, native.value, flags, _SH_DENYNO,
                         mode & (_S_IREAD | _S_IWRITE));
  muon_windows_path_destroy(&native);
  return result == 0 ? descriptor : -1;
}

static MuonSSize muon_read(int descriptor, void *buffer, size_t size) {
  return _read(descriptor, buffer, (unsigned int)size);
}

static int muon_rmdir(const char *path) {
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_TREE, &native) != 0) return -1;
  BOOL removed = RemoveDirectoryW(native.value);
  DWORD error = removed ? ERROR_SUCCESS : GetLastError();
  muon_windows_path_destroy(&native);
  return removed ? 0 : windows_path_error(error);
}

static time_t windows_file_time_to_unix(FILETIME value) {
  uint64_t ticks = ((uint64_t)value.dwHighDateTime << 32) | value.dwLowDateTime;
  // Divide before subtracting so all unsigned FILETIME values remain in range.
  return (time_t)((int64_t)(ticks / 10000000) - INT64_C(11644473600));
}

int muon_stat(const char *path, struct stat *entry) {
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_FILE, &native) != 0) return -1;
  // The MinGW/MSVCRT _wstat64 path parser rejects extended paths. Query the
  // opened object instead, also retaining stat's behavior of following links.
  HANDLE file = CreateFileW(native.value, 0,
                            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                            NULL, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, NULL);
  BY_HANDLE_FILE_INFORMATION info;
  BOOL success = file != INVALID_HANDLE_VALUE && GetFileInformationByHandle(file, &info);
  DWORD error = success ? ERROR_SUCCESS : GetLastError();
  if (file != INVALID_HANDLE_VALUE) CloseHandle(file);
  muon_windows_path_destroy(&native);
  if (!success) return windows_path_error(error);
  uint64_t size = ((uint64_t)info.nFileSizeHigh << 32) | info.nFileSizeLow;
  if (size > INT64_MAX) {
    errno = EOVERFLOW;
    return -1;
  }
  memset(entry, 0, sizeof(*entry));
  int directory = (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0;
  entry->st_mode = (directory ? S_IFDIR | 0111 : S_IFREG) | 0444;
  if (!(info.dwFileAttributes & FILE_ATTRIBUTE_READONLY)) entry->st_mode |= 0222;
  const char *extension = strrchr(path, '.');
  if (extension != NULL && (strcasecmp(extension, ".exe") == 0 ||
      strcasecmp(extension, ".com") == 0 || strcasecmp(extension, ".bat") == 0 ||
      strcasecmp(extension, ".cmd") == 0)) entry->st_mode |= 0111;
  entry->st_nlink = 1;
  entry->st_size = directory ? 0 : (off_t)size;
  entry->st_atime = windows_file_time_to_unix(info.ftLastAccessTime);
  entry->st_mtime = windows_file_time_to_unix(info.ftLastWriteTime);
  entry->st_ctime = windows_file_time_to_unix(info.ftCreationTime);
  return 0;
}

static int muon_unlink(const char *path) {
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_FILE, &native) != 0) return -1;
  BOOL removed = DeleteFileW(native.value);
  DWORD error = removed ? ERROR_SUCCESS : GetLastError();
  muon_windows_path_destroy(&native);
  return removed ? 0 : windows_path_error(error);
}

static MuonSSize muon_write(int descriptor, const void *buffer, size_t size) {
  return _write(descriptor, buffer, (unsigned int)size);
}

#else
static int muon_access(const char *path, int mode) {
  // A setuid helper's real UID cannot traverse its private staging directory.
  // Match the effective credentials used by the subsequent file operations.
  return faccessat(AT_FDCWD, path, mode, AT_EACCESS);
}

int muon_chmod(const char *path, int mode) { return chmod(path, mode); }

static int muon_close(int descriptor) { return close(descriptor); }

static int muon_getpid(void) { return (int)getpid(); }

static int muon_lstat(const char *path, struct stat *entry) {
  return lstat(path, entry);
}

static int muon_mkdir(const char *path, int mode) {
  return mkdir(path, (mode_t)mode);
}

static int muon_open(const char *path, int flags, int mode) {
  return open(path, flags, (mode_t)mode);
}

static MuonSSize muon_read(int descriptor, void *buffer, size_t size) {
  return read(descriptor, buffer, size);
}

static int muon_rmdir(const char *path) { return rmdir(path); }

int muon_stat(const char *path, struct stat *entry) {
  return stat(path, entry);
}

static int muon_unlink(const char *path) { return unlink(path); }

static MuonSSize muon_write(int descriptor, const void *buffer, size_t size) {
  return write(descriptor, buffer, size);
}
#endif

int muon_path_exists(const char *path) {
  return muon_access(path, F_OK) == 0;
}

int muon_get_environment(const char *name, char **value) {
  *value = NULL;
#ifdef _WIN32
  wchar_t *native_name = muon_wide_from_utf8(name);
  if (native_name == NULL) return -1;
  DWORD capacity = 256;
  for (;;) {
    wchar_t *buffer = malloc((size_t)capacity * sizeof(wchar_t));
    if (buffer == NULL) { free(native_name); return -1; }
    SetLastError(ERROR_SUCCESS);
    DWORD length = GetEnvironmentVariableW(native_name, buffer, capacity);
    DWORD error = GetLastError();
    if (length == 0) {
      free(buffer);
      free(native_name);
      return error == ERROR_SUCCESS || error == ERROR_ENVVAR_NOT_FOUND
          ? 0 : windows_path_error(error);
    }
    if (length < capacity) {
      *value = muon_utf8_from_wide(buffer);
      free(buffer);
      free(native_name);
      return *value == NULL ? -1 : 0;
    }
    free(buffer);
    if (length > 32768) {
      free(native_name);
      return windows_path_error(ERROR_BUFFER_OVERFLOW);
    }
    // Unlike GetModuleFileNameW, an insufficient buffer returns the required
    // capacity including the terminator. Retry if the variable grew meanwhile.
    capacity = length;
  }
#else
  const char *current = getenv(name);
  if (current == NULL || current[0] == '\0') return 0;
  *value = muon_duplicate_string(current);
  return *value == NULL ? -1 : 0;
#endif
}

FILE *muon_fopen(const char *path, const char *mode) {
#ifdef _WIN32
  wchar_t wide_mode[16];
  size_t mode_length = strlen(mode);
  if (mode_length >= sizeof(wide_mode) / sizeof(*wide_mode)) {
    errno = EINVAL;
    return NULL;
  }
  for (size_t index = 0; index <= mode_length; ++index) {
    wide_mode[index] = (wchar_t)(unsigned char)mode[index];
  }
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_FILE, &native) != 0) return NULL;
  FILE *file = NULL;
  int result = _wfopen_s(&file, native.value, wide_mode);
  muon_windows_path_destroy(&native);
  return result == 0 ? file : NULL;
#else
  return fopen(path, mode);
#endif
}

char *muon_path_join_exact(const char *parent, const char *name) {
#ifdef _WIN32
  muon_windows_path native = {0};
  if (muon_windows_io_path(parent, MUON_WINDOWS_PATH_TREE, &native) != 0) return NULL;
  char *base = muon_utf8_from_wide(native.value);
  muon_windows_path_destroy(&native);
  if (base == NULL) return NULL;
  char *result = muon_path_join(base, name);
  free(base);
  return result;
#else
  return muon_path_join(parent, name);
#endif
}

struct MuonDirectory {
  char *path;
  int error;
#ifdef _WIN32
  HANDLE search;
  WIN32_FIND_DATAW entry;
  int first;
  char *name;
#else
  DIR *directory;
#endif
};

MuonDirectory *muon_opendir(const char *path) {
  MuonDirectory *result = calloc(1, sizeof(*result));
  if (result == NULL) return NULL;
#ifdef _WIN32
  result->search = INVALID_HANDLE_VALUE;
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_TREE, &native) != 0) {
    free(result);
    return NULL;
  }
  result->path = muon_utf8_from_wide(native.value);
  wchar_t *pattern = malloc((native.length + 3) * sizeof(wchar_t));
  if (result->path == NULL || pattern == NULL) {
    free(pattern);
    free(result->path);
    free(result);
    muon_windows_path_destroy(&native);
    return NULL;
  }
  swprintf(pattern, native.length + 3,
           native.value[native.length - 1] == L'\\' ? L"%ls*" : L"%ls\\*",
           native.value);
  result->search = FindFirstFileW(pattern, &result->entry);
  DWORD error = result->search == INVALID_HANDLE_VALUE ? GetLastError() : ERROR_SUCCESS;
  if (error == ERROR_FILE_NOT_FOUND) {
    DWORD attributes = GetFileAttributesW(native.value);
    if (attributes != INVALID_FILE_ATTRIBUTES && (attributes & FILE_ATTRIBUTE_DIRECTORY)) {
      error = ERROR_SUCCESS;
    }
  }
  free(pattern);
  muon_windows_path_destroy(&native);
  if (error != ERROR_SUCCESS) {
    free(result->path);
    free(result);
    windows_path_error(error);
    return NULL;
  }
  result->first = 1;
#else
  result->path = muon_duplicate_string(path);
  if (result->path != NULL) result->directory = opendir(path);
  if (result->directory == NULL) {
    int error = errno;
    free(result->path);
    free(result);
    errno = error;
    return NULL;
  }
#endif
  return result;
}

const char *muon_readdir(MuonDirectory *directory) {
  if (directory->error != 0) return NULL;
#ifdef _WIN32
  free(directory->name);
  directory->name = NULL;
  if (directory->search == INVALID_HANDLE_VALUE) return NULL;
  if (!directory->first && !FindNextFileW(directory->search, &directory->entry)) {
    DWORD error = GetLastError();
    if (error != ERROR_NO_MORE_FILES) {
      windows_path_error(error);
      directory->error = errno;
    }
    return NULL;
  }
  directory->first = 0;
  directory->name = muon_utf8_from_wide(directory->entry.cFileName);
  if (directory->name == NULL) directory->error = errno;
  return directory->name;
#else
  errno = 0;
  struct dirent *entry = readdir(directory->directory);
  if (entry == NULL) directory->error = errno;
  return entry == NULL ? NULL : entry->d_name;
#endif
}

int muon_closedir(MuonDirectory *directory) {
  int error = directory->error;
#ifdef _WIN32
  if (directory->search != INVALID_HANDLE_VALUE && !FindClose(directory->search) && error == 0) {
    windows_path_error(GetLastError());
    error = errno;
  }
  free(directory->name);
#else
  if (closedir(directory->directory) != 0 && error == 0) error = errno;
#endif
  free(directory->path);
  free(directory);
  if (error == 0) return 0;
  errno = error;
  return -1;
}

char *muon_directory_child_path(const MuonDirectory *directory, const char *name) {
  return muon_path_join(directory->path, name);
}

int muon_ensure_directory(const char *path) {
#ifdef _WIN32
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_TREE, &native) != 0) return -1;
  DWORD error = ERROR_SUCCESS;
  for (size_t index = native.root_length; index <= native.length; ++index) {
    wchar_t separator = native.value[index];
    if (separator != L'\\' && separator != L'\0') continue;
    native.value[index] = L'\0';
    if (index == native.root_length) {
      // Roots are existing drives/shares, never intermediate directories to create.
      DWORD attributes = GetFileAttributesW(native.value);
      error = attributes == INVALID_FILE_ATTRIBUTES ? GetLastError() :
          (attributes & FILE_ATTRIBUTE_DIRECTORY) ? ERROR_SUCCESS : ERROR_DIRECTORY;
    } else if (!CreateDirectoryW(native.value, NULL)) {
      error = GetLastError();
      if (error == ERROR_ALREADY_EXISTS) {
        DWORD attributes = GetFileAttributesW(native.value);
        error = attributes == INVALID_FILE_ATTRIBUTES ? GetLastError() :
            (attributes & FILE_ATTRIBUTE_DIRECTORY) ? ERROR_SUCCESS : ERROR_DIRECTORY;
      }
    }
    native.value[index] = separator;
    if (error != ERROR_SUCCESS) break;
  }
  muon_windows_path_destroy(&native);
  if (error != ERROR_SUCCESS) {
    muon_print_windows_path_error(path, error);
    return windows_path_error(error);
  }
  return 0;
#else
  char buffer[PATH_MAX];
  const size_t length = strlen(path);
  if (length == 0 || strcmp(path, ".") == 0) {
    return 0;
  }
  if (length >= sizeof(buffer)) {
    muon_print_error("Path is too long: %s\n", path);
    return -1;
  }
  memcpy(buffer, path, length + 1);
  char *cursor = buffer + 1;
  for (; *cursor != '\0'; cursor += 1) {
    if (is_path_separator(*cursor)) {
      const char separator = *cursor;
      *cursor = '\0';
      if (muon_mkdir(buffer, 0777) != 0 && errno != EEXIST) {
        muon_print_errno(buffer);
        return -1;
      }
      *cursor = separator;
    }
  }
  if (muon_mkdir(buffer, 0777) != 0 && errno != EEXIST) {
    muon_print_errno(buffer);
    return -1;
  }
  return 0;
#endif
}

#ifdef _WIN32
typedef struct {
  MuonPrepareProgressCallback callback;
  void *user_data;
  MuonPrepareProgressPhase phase;
  const char *status;
} WindowsCopyProgress;

static DWORD CALLBACK report_windows_copy_progress(
    LARGE_INTEGER total, LARGE_INTEGER transferred,
    LARGE_INTEGER stream_size, LARGE_INTEGER stream_transferred,
    DWORD stream_number, DWORD reason, HANDLE source, HANDLE destination,
    void *user_data) {
  (void)stream_size;
  (void)stream_transferred;
  (void)stream_number;
  (void)reason;
  (void)source;
  (void)destination;
  WindowsCopyProgress *progress = user_data;
  muon_report_progress(progress->callback, progress->user_data, progress->phase,
                       progress->status, (unsigned long long)transferred.QuadPart,
                       (unsigned long long)total.QuadPart, 1);
  return PROGRESS_CONTINUE;
}
#endif

static int muon_copy_file_internal(
    const char *source, const char *destination, int mode,
    unsigned long long total_size,
    MuonPrepareProgressCallback progress_callback, void *progress_user_data,
    MuonPrepareProgressPhase phase, const char *status) {
#ifdef _WIN32
  muon_windows_path native_source = {0};
  muon_windows_path native_destination = {0};
  // Validate both complete paths before creating a valid prefix of an invalid
  // destination, which could otherwise leave a deep directory tree behind.
  if (muon_windows_io_path(source, MUON_WINDOWS_PATH_FILE, &native_source) != 0) return -1;
  if (muon_windows_io_path(destination, MUON_WINDOWS_PATH_FILE, &native_destination) != 0) {
    muon_windows_path_destroy(&native_source);
    return -1;
  }
#endif
  char *parent = muon_parent_directory(destination);
  if (parent == NULL || muon_ensure_directory(parent) != 0) {
    free(parent);
#ifdef _WIN32
    muon_windows_path_destroy(&native_source);
    muon_windows_path_destroy(&native_destination);
#endif
    return -1;
  }
  free(parent);
#ifdef _WIN32
  WindowsCopyProgress progress = {progress_callback, progress_user_data, phase, status};
  // Native copying rejects aliases of the same file before truncating it and
  // retains the existing overwrite and link-following behavior (flags = 0).
  BOOL copied = CopyFileExW(native_source.value, native_destination.value,
                            total_size == 0 ? NULL : report_windows_copy_progress,
                            &progress, NULL, 0);
  DWORD error = copied ? ERROR_SUCCESS : GetLastError();
  muon_windows_path_destroy(&native_source);
  muon_windows_path_destroy(&native_destination);
  if (!copied) {
    muon_print_windows_path_error(destination, error);
    return windows_path_error(error);
  }
#else
  char buffer[64 * 1024];
  const int input = muon_open(source, MUON_OPEN_READ_FLAGS, 0);
  if (input < 0) {
    muon_print_errno(source);
    return -1;
  }
  const int output =
      muon_open(destination, MUON_OPEN_WRITE_FLAGS, mode & 0777);
  if (output < 0) {
    muon_print_errno(destination);
    muon_close(input);
    return -1;
  }
  unsigned long long copied_size = 0;
  for (;;) {
    const MuonSSize read_size = muon_read(input, buffer, sizeof(buffer));
    if (read_size < 0) {
      muon_print_errno(source);
      muon_close(input);
      muon_close(output);
      return -1;
    }
    if (read_size == 0) {
      break;
    }
    MuonSSize written = 0;
    while (written < read_size) {
      const MuonSSize write_size =
          muon_write(output, buffer + written, (size_t)(read_size - written));
      if (write_size < 0) {
        muon_print_errno(destination);
        muon_close(input);
        muon_close(output);
        return -1;
      }
      written += write_size;
      copied_size += (unsigned long long)write_size;
      if (total_size != 0) {
        muon_report_progress(progress_callback, progress_user_data, phase,
                             status, copied_size, total_size, 1);
      }
    }
  }
  muon_close(input);
  if (muon_close(output) != 0) {
    muon_print_errno(destination);
    return -1;
  }
#endif
  if (muon_chmod(destination, mode & 0777) != 0) {
    muon_print_errno(destination);
    return -1;
  }
  return 0;
}

int muon_copy_file(const char *source, const char *destination, int mode) {
  return muon_copy_file_internal(source, destination, mode, 0, NULL, NULL,
                                 MUON_PREPARE_PROGRESS_PHASE_INSTALLING, "");
}

int muon_copy_file_with_source_mode(const char *source,
                                    const char *destination) {
  struct stat entry;
  if (muon_stat(source, &entry) != 0) {
    muon_print_errno(source);
    return -1;
  }
  return muon_copy_file_internal(source, destination, (int)entry.st_mode, 0,
                                 NULL, NULL,
                                 MUON_PREPARE_PROGRESS_PHASE_INSTALLING, "");
}

int muon_copy_file_with_source_mode_progress(
    const char *source, const char *destination,
    MuonPrepareProgressCallback progress_callback, void *progress_user_data,
    MuonPrepareProgressPhase phase, const char *status) {
  struct stat entry;
  if (muon_stat(source, &entry) != 0) {
    muon_print_errno(source);
    return -1;
  }
  return muon_copy_file_internal(
      source, destination, (int)entry.st_mode, (unsigned long long)entry.st_size,
      progress_callback, progress_user_data, phase, status);
}

static int muon_copy_path(const char *source, const char *destination,
                          size_t *file_count,
                          MuonPrepareProgressCallback progress_callback,
                          void *progress_user_data,
                          MuonPrepareProgressPhase phase,
                          const char *status) {
  struct stat entry;
  if (muon_lstat(source, &entry) != 0) {
    muon_print_errno(source);
    return -1;
  }
  if (S_ISDIR(entry.st_mode)) {
    if (muon_ensure_directory(destination) != 0) {
      return -1;
    }
    MuonDirectory *directory = muon_opendir(source);
    if (directory == NULL) {
      muon_print_errno(source);
      return -1;
    }
    const char *child;
    while ((child = muon_readdir(directory)) != NULL) {
      if (strcmp(child, ".") == 0 || strcmp(child, "..") == 0) {
        continue;
      }
      char *child_source = muon_directory_child_path(directory, child);
      char *child_destination = muon_path_join_exact(destination, child);
      if (child_source == NULL || child_destination == NULL ||
          muon_copy_path(child_source, child_destination, file_count,
                         progress_callback, progress_user_data, phase,
                         status) != 0) {
        free(child_source);
        free(child_destination);
        muon_closedir(directory);
        return -1;
      }
      free(child_source);
      free(child_destination);
    }
    if (muon_closedir(directory) != 0) return -1;
    muon_chmod(destination, entry.st_mode & 0777);
    return 0;
  }
  if (S_ISREG(entry.st_mode)) {
    if (muon_copy_file(source, destination, (int)entry.st_mode) != 0) {
      return -1;
    }
    if (file_count != NULL) {
      *file_count += 1;
    }
    muon_report_progress(progress_callback, progress_user_data, phase, status,
                         file_count == NULL ? 0 : (unsigned long long)*file_count,
                         0, 0);
    return 0;
  }
  return 0;
}

int muon_copy_directory_contents_progress(
    const char *source, const char *destination, size_t *file_count,
    MuonPrepareProgressCallback progress_callback, void *progress_user_data,
    MuonPrepareProgressPhase phase, const char *status) {
  MuonDirectory *directory = muon_opendir(source);
  if (directory == NULL) {
    if (errno == ENOENT) {
      return 0;
    }
    muon_print_errno(source);
    return -1;
  }
  if (muon_ensure_directory(destination) != 0) {
    muon_closedir(directory);
    return -1;
  }
  const char *child;
  while ((child = muon_readdir(directory)) != NULL) {
    if (strcmp(child, ".") == 0 || strcmp(child, "..") == 0) {
      continue;
    }
    char *child_source = muon_directory_child_path(directory, child);
    char *child_destination = muon_path_join_exact(destination, child);
    if (child_source == NULL || child_destination == NULL ||
        muon_copy_path(child_source, child_destination, file_count,
                       progress_callback, progress_user_data, phase,
                       status) != 0) {
      free(child_source);
      free(child_destination);
      muon_closedir(directory);
      return -1;
    }
    free(child_source);
    free(child_destination);
  }
  if (muon_closedir(directory) != 0) return -1;
  return 0;
}

int muon_copy_directory_contents(const char *source, const char *destination,
                                 size_t *file_count) {
  return muon_copy_directory_contents_progress(
      source, destination, file_count, NULL, NULL,
      MUON_PREPARE_PROGRESS_PHASE_INSTALLING, "");
}

#ifdef _WIN32
static int muon_remove_windows_reparse_point_if_present(const char *path,
                                                        int *handled) {
  *handled = 1;
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_TREE, &native) != 0) return -1;
  const DWORD attributes = GetFileAttributesW(native.value);
  if (attributes == INVALID_FILE_ATTRIBUTES) {
    const DWORD error = GetLastError();
    muon_windows_path_destroy(&native);
    if (error == ERROR_FILE_NOT_FOUND || error == ERROR_PATH_NOT_FOUND) {
      return 0;
    }
    muon_print_windows_path_error(path, error);
    return windows_path_error(error);
  }
  if ((attributes & FILE_ATTRIBUTE_REPARSE_POINT) == 0) {
    *handled = 0;
    muon_windows_path_destroy(&native);
    return 0;
  }
  const BOOL removed = (attributes & FILE_ATTRIBUTE_DIRECTORY) != 0
                           ? RemoveDirectoryW(native.value)
                           : DeleteFileW(native.value);
  DWORD error = removed ? ERROR_SUCCESS : GetLastError();
  muon_windows_path_destroy(&native);
  if (!removed) {
    muon_print_windows_path_error(path, error);
    return windows_path_error(error);
  }
  return 0;
}
#endif

int muon_remove_recursive(const char *path) {
  if (path == NULL) {
    return 0;
  }
#ifdef _WIN32
  int handled = 0;
  const int reparse_result =
      muon_remove_windows_reparse_point_if_present(path, &handled);
  if (handled) {
    return reparse_result;
  }
#endif
  struct stat entry;
  if (muon_lstat(path, &entry) != 0) {
    return errno == ENOENT ? 0 : -1;
  }
  if (S_ISDIR(entry.st_mode)) {
    MuonDirectory *directory = muon_opendir(path);
    if (directory == NULL) {
      muon_print_errno(path);
      return -1;
    }
    const char *child;
    while ((child = muon_readdir(directory)) != NULL) {
      if (strcmp(child, ".") == 0 || strcmp(child, "..") == 0) {
        continue;
      }
      char *child_path = muon_directory_child_path(directory, child);
      if (child_path == NULL || muon_remove_recursive(child_path) != 0) {
        free(child_path);
        muon_closedir(directory);
        return -1;
      }
      free(child_path);
    }
    if (muon_closedir(directory) != 0) return -1;
    if (muon_rmdir(path) != 0) {
      muon_print_errno(path);
      return -1;
    }
    return 0;
  }
  if (muon_unlink(path) != 0) {
    muon_print_errno(path);
    return -1;
  }
  return 0;
}

char *muon_read_text_file(const char *path) {
  FILE *file = muon_fopen(path, "rb");
  if (file == NULL) {
    muon_print_errno(path);
    return NULL;
  }
  if (fseek(file, 0, SEEK_END) != 0) {
    fclose(file);
    return NULL;
  }
  const long size = ftell(file);
  if (size < 0 || fseek(file, 0, SEEK_SET) != 0) {
    fclose(file);
    return NULL;
  }
  char *buffer = (char *)malloc((size_t)size + 1);
  if (buffer == NULL) {
    fclose(file);
    return NULL;
  }
  if (fread(buffer, 1, (size_t)size, file) != (size_t)size) {
    free(buffer);
    fclose(file);
    return NULL;
  }
  buffer[size] = '\0';
  fclose(file);
  return buffer;
}

int muon_write_text_file(const char *path, const char *content) {
  char *parent = muon_parent_directory(path);
  if (parent == NULL) {
    return -1;
  }
  if (muon_ensure_directory(parent) != 0) {
    free(parent);
    return -1;
  }
  free(parent);
  FILE *file = muon_fopen(path, "wb");
  if (file == NULL) {
    muon_print_errno(path);
    return -1;
  }
  if (fwrite(content, 1, strlen(content), file) != strlen(content)) {
    fclose(file);
    return -1;
  }
  fclose(file);
  return 0;
}

int muon_append_text_file(const char *path, const char *content) {
  char *parent = muon_parent_directory(path);
  if (parent == NULL) {
    return -1;
  }
  if (muon_ensure_directory(parent) != 0) {
    free(parent);
    return -1;
  }
  free(parent);
  FILE *file = muon_fopen(path, "ab");
  if (file == NULL) {
    muon_print_errno(path);
    return -1;
  }
  if (fwrite(content, 1, strlen(content), file) != strlen(content)) {
    fclose(file);
    return -1;
  }
  fclose(file);
  return 0;
}

int muon_get_file_size(const char *path, unsigned long long *size) {
  struct stat entry;
  if (muon_stat(path, &entry) != 0) {
    muon_print_errno(path);
    return -1;
  }
  *size = (unsigned long long)entry.st_size;
  return 0;
}

int muon_count_files_recursive(const char *path, size_t *file_count) {
  struct stat entry;
  if (muon_lstat(path, &entry) != 0) {
    muon_print_errno(path);
    return -1;
  }
  if (S_ISDIR(entry.st_mode)) {
    MuonDirectory *directory = muon_opendir(path);
    if (directory == NULL) {
      muon_print_errno(path);
      return -1;
    }
    const char *child;
    while ((child = muon_readdir(directory)) != NULL) {
      if (strcmp(child, ".") == 0 || strcmp(child, "..") == 0) {
        continue;
      }
      char *child_path = muon_directory_child_path(directory, child);
      if (child_path == NULL ||
          muon_count_files_recursive(child_path, file_count) != 0) {
        free(child_path);
        muon_closedir(directory);
        return -1;
      }
      free(child_path);
    }
    if (muon_closedir(directory) != 0) return -1;
  } else if (S_ISREG(entry.st_mode)) {
    *file_count += 1;
  }
  return 0;
}

unsigned long long muon_current_unix_time(void) {
  const time_t now = time(NULL);
  return now < 0 ? 0 : (unsigned long long)now;
}

yyjson_doc *muon_json_read_file(const char *path) {
  char *content = muon_read_text_file(path);
  if (content == NULL) {
    return NULL;
  }
  yyjson_read_err error;
  yyjson_doc *document =
      yyjson_read_opts(content, strlen(content), YYJSON_READ_NOFLAG, NULL,
                       &error);
  if (document == NULL) {
    muon_print_error("Invalid JSON: %s: %s\n", path, error.msg);
  }
  free(content);
  return document;
}

char *muon_json_copy_string(yyjson_val *object, const char *key) {
  yyjson_val *value = yyjson_obj_get(object, key);
  const char *string_value =
      value != NULL && yyjson_is_str(value) ? yyjson_get_str(value) : NULL;
  return string_value == NULL ? NULL : muon_duplicate_string(string_value);
}

int muon_json_get_int(yyjson_val *object, const char *key, int *value) {
  yyjson_val *field = yyjson_obj_get(object, key);
  if (field == NULL || !yyjson_is_int(field)) {
    return -1;
  }
  const int64_t actual = yyjson_get_sint(field);
  if (actual < INT_MIN || actual > INT_MAX) {
    return -1;
  }
  *value = (int)actual;
  return 0;
}

int muon_json_get_uint64(yyjson_val *object, const char *key,
                         unsigned long long *value) {
  yyjson_val *field = yyjson_obj_get(object, key);
  if (field == NULL || !yyjson_is_uint(field)) {
    return -1;
  }
  *value = (unsigned long long)yyjson_get_uint(field);
  return 0;
}

int muon_json_get_string_array(yyjson_val *object, const char *key,
                               char ***values, size_t *count) {
  *values = NULL;
  *count = 0;
  yyjson_val *array = yyjson_obj_get(object, key);
  if (array == NULL || !yyjson_is_arr(array)) {
    return -1;
  }
  const size_t array_size = yyjson_arr_size(array);
  if (array_size == 0) {
    return 0;
  }
  char **result = (char **)calloc(array_size, sizeof(char *));
  if (result == NULL) {
    return -1;
  }
  size_t index = 0;
  size_t max = 0;
  yyjson_val *entry = NULL;
  yyjson_arr_foreach(array, index, max, entry) {
    if (!yyjson_is_str(entry)) {
      muon_free_string_array(result, index);
      return -1;
    }
    result[index] = muon_duplicate_string(yyjson_get_str(entry));
    if (result[index] == NULL) {
      muon_free_string_array(result, index);
      return -1;
    }
  }
  *values = result;
  *count = array_size;
  return 0;
}

static void sha1_update_bytes(SHA1_CTX *context, const void *data,
                              size_t size) {
  const uint8_t *cursor = (const uint8_t *)data;
  while (size > 0) {
    const unsigned int chunk =
        size > (size_t)UINT_MAX ? UINT_MAX : (unsigned int)size;
    SHA1Update(context, cursor, chunk);
    cursor += chunk;
    size -= chunk;
  }
}

static void sha1_digest_to_hex(
    const uint8_t digest[SHA1_DIGEST_LENGTH],
    char output[SHA1_DIGEST_STRING_LENGTH]) {
  for (int index = 0; index < SHA1_DIGEST_LENGTH; index += 1) {
    snprintf(output + index * 2, 3, "%02x", digest[index]);
  }
  output[SHA1_DIGEST_STRING_LENGTH - 1] = '\0';
}

static int sha1_file_digest(const char *path,
                            uint8_t digest[SHA1_DIGEST_LENGTH]) {
  const int input = muon_open(path, MUON_OPEN_READ_FLAGS, 0);
  if (input < 0) {
    muon_print_errno(path);
    return -1;
  }
  SHA1_CTX context;
  SHA1Init(&context);
  uint8_t buffer[64 * 1024];
  for (;;) {
    const MuonSSize read_size = muon_read(input, buffer, sizeof(buffer));
    if (read_size < 0) {
      muon_print_errno(path);
      muon_close(input);
      return -1;
    }
    if (read_size == 0) {
      break;
    }
    sha1_update_bytes(&context, buffer, (size_t)read_size);
  }
  if (muon_close(input) != 0) {
    muon_print_errno(path);
    return -1;
  }
  SHA1Final(digest, &context);
  return 0;
}

int muon_sha1_file_hex(const char *path,
                       char output[SHA1_DIGEST_STRING_LENGTH]) {
  uint8_t digest[SHA1_DIGEST_LENGTH];
  if (sha1_file_digest(path, digest) != 0) {
    return -1;
  }
  sha1_digest_to_hex(digest, output);
  return 0;
}

void muon_sha256_update_bytes(SHA256_CTX *context, const void *data,
                              size_t size) {
  SHA256_Update(context, (const uint8_t *)data, size);
}

void muon_sha256_update_string(SHA256_CTX *context, const char *value) {
  muon_sha256_update_bytes(context, value, strlen(value));
}

void muon_sha256_digest_to_hex(
    const uint8_t digest[SHA256_DIGEST_LENGTH],
    char output[SHA256_DIGEST_STRING_LENGTH]) {
  for (int index = 0; index < SHA256_DIGEST_LENGTH; index += 1) {
    snprintf(output + index * 2, 3, "%02x", digest[index]);
  }
  output[SHA256_DIGEST_STRING_LENGTH - 1] = '\0';
}

static int sha256_fd_digest(int input, uint8_t digest[SHA256_DIGEST_LENGTH]) {
  SHA256_CTX context;
  SHA256_Init(&context);
  uint8_t buffer[64 * 1024];
  for (;;) {
    const MuonSSize read_size = muon_read(input, buffer, sizeof(buffer));
    if (read_size < 0) {
      if (errno == EINTR) continue;
      return -1;
    }
    if (read_size == 0) {
      break;
    }
    muon_sha256_update_bytes(&context, buffer, (size_t)read_size);
  }
  SHA256_Final(digest, &context);
  return 0;
}

static int muon_sha256_file_digest(
    const char *path, uint8_t digest[SHA256_DIGEST_LENGTH]) {
  const int input = muon_open(path, MUON_OPEN_READ_FLAGS, 0);
  if (input < 0) {
    muon_print_errno(path);
    return -1;
  }
  const int result = sha256_fd_digest(input, digest);
  if (result != 0) muon_print_errno(path);
  if (muon_close(input) != 0) {
    muon_print_errno(path);
    return -1;
  }
  return result;
}

int muon_sha256_fd_hex(int input, char output[SHA256_DIGEST_STRING_LENGTH]) {
  uint8_t digest[SHA256_DIGEST_LENGTH];
  if (sha256_fd_digest(input, digest) != 0) return -1;
  muon_sha256_digest_to_hex(digest, output);
  return 0;
}

int muon_sha256_file_hex(const char *path,
                         char output[SHA256_DIGEST_STRING_LENGTH]) {
  uint8_t digest[SHA256_DIGEST_LENGTH];
  if (muon_sha256_file_digest(path, digest) != 0) {
    return -1;
  }
  muon_sha256_digest_to_hex(digest, output);
  return 0;
}

static void sha256_update_uint64(SHA256_CTX *context, uint64_t value) {
  uint8_t buffer[8];
  for (int index = 0; index < 8; index += 1) {
    buffer[7 - index] = (uint8_t)(value >> (index * 8));
  }
  muon_sha256_update_bytes(context, buffer, sizeof(buffer));
}

static void sha256_update_record_string(SHA256_CTX *context,
                                        const char *value) {
  sha256_update_uint64(context, (uint64_t)strlen(value));
  muon_sha256_update_string(context, value);
}

typedef struct {
  char **values;
  size_t count;
  size_t capacity;
} NameList;

static void name_list_free(NameList *list) {
  muon_free_string_array(list->values, list->count);
  list->values = NULL;
  list->count = 0;
  list->capacity = 0;
}

static int name_list_add(NameList *list, const char *value) {
  if (list->count == list->capacity) {
    const size_t next_capacity = list->capacity == 0 ? 16 : list->capacity * 2;
    char **next =
        (char **)realloc(list->values, sizeof(char *) * next_capacity);
    if (next == NULL) {
      return -1;
    }
    list->values = next;
    list->capacity = next_capacity;
  }
  list->values[list->count] = muon_duplicate_string(value);
  if (list->values[list->count] == NULL) {
    return -1;
  }
  list->count += 1;
  return 0;
}

static int compare_string_pointers(const void *left, const void *right) {
  char *const *left_value = (char *const *)left;
  char *const *right_value = (char *const *)right;
  return strcmp(*left_value, *right_value);
}

static int read_sorted_directory_names(const char *path, NameList *list) {
  MuonDirectory *directory = muon_opendir(path);
  if (directory == NULL) {
    muon_print_errno(path);
    return -1;
  }
  const char *child;
  while ((child = muon_readdir(directory)) != NULL) {
    if (strcmp(child, ".") == 0 || strcmp(child, "..") == 0) {
      continue;
    }
    if (name_list_add(list, child) != 0) {
      muon_closedir(directory);
      return -1;
    }
  }
  if (muon_closedir(directory) != 0) return -1;
  qsort(list->values, list->count, sizeof(char *), compare_string_pointers);
  return 0;
}

int muon_fingerprint_path_recursive(
    const char *path, const char *relative,
    char fingerprint[SHA256_DIGEST_STRING_LENGTH]) {
  struct stat entry;
  if (muon_lstat(path, &entry) != 0) {
    muon_print_errno(path);
    return -1;
  }
  SHA256_CTX context;
  SHA256_Init(&context);
  sha256_update_record_string(&context, relative);
  sha256_update_uint64(&context, (uint64_t)(entry.st_mode & 0777));
  if (S_ISDIR(entry.st_mode)) {
    sha256_update_record_string(&context, "directory");
    NameList children = {0};
    if (read_sorted_directory_names(path, &children) != 0) {
      name_list_free(&children);
      return -1;
    }
    for (size_t index = 0; index < children.count; index += 1) {
      char *child_path = muon_path_join_exact(path, children.values[index]);
      char *child_relative =
          relative[0] == '\0' ? muon_duplicate_string(children.values[index])
                              : muon_path_join(relative, children.values[index]);
      char child_fingerprint[SHA256_DIGEST_STRING_LENGTH];
      if (child_path == NULL || child_relative == NULL ||
          muon_fingerprint_path_recursive(child_path, child_relative,
                                          child_fingerprint) != 0) {
        free(child_path);
        free(child_relative);
        name_list_free(&children);
        return -1;
      }
      sha256_update_record_string(&context, children.values[index]);
      sha256_update_record_string(&context, child_fingerprint);
      free(child_path);
      free(child_relative);
    }
    name_list_free(&children);
  } else if (S_ISREG(entry.st_mode)) {
    uint8_t content_digest[SHA256_DIGEST_LENGTH];
    if (muon_sha256_file_digest(path, content_digest) != 0) {
      return -1;
    }
    sha256_update_record_string(&context, "file");
    muon_sha256_update_bytes(&context, content_digest, sizeof(content_digest));
  } else {
    sha256_update_record_string(&context, "other");
    sha256_update_uint64(&context, (uint64_t)entry.st_size);
  }
  uint8_t digest[SHA256_DIGEST_LENGTH];
  SHA256_Final(digest, &context);
  muon_sha256_digest_to_hex(digest, fingerprint);
  return 0;
}

int muon_fingerprint_directory_contents(
    const char *path, char fingerprint[SHA256_DIGEST_STRING_LENGTH]) {
  return muon_fingerprint_path_recursive(path, "", fingerprint);
}

char *muon_create_ready_content(const char *muon_fingerprint,
                                const char *cef_fingerprint) {
  const int size = snprintf(NULL, 0,
                            "{\"ready\":true,\"muonFingerprint\":\"%s\","
                            "\"cefFingerprint\":\"%s\"}\n",
                            muon_fingerprint, cef_fingerprint);
  if (size < 0) {
    return NULL;
  }
  char *result = (char *)malloc((size_t)size + 1);
  if (result == NULL) {
    return NULL;
  }
  snprintf(result, (size_t)size + 1,
           "{\"ready\":true,\"muonFingerprint\":\"%s\","
           "\"cefFingerprint\":\"%s\"}\n",
           muon_fingerprint, cef_fingerprint);
  return result;
}

int muon_ready_file_matches(const char *ready_path,
                            const char *expected_content) {
  char *actual = muon_read_text_file(ready_path);
  if (actual == NULL) {
    return 0;
  }
  const int matches = strcmp(actual, expected_content) == 0;
  free(actual);
  return matches;
}

static int archive_path_has_drive_prefix(const char *path) {
  return isalpha((unsigned char)path[0]) && path[1] == ':';
}

static int archive_path_is_safe_relative(const char *path) {
  if (path[0] == '\0' || is_path_separator(path[0]) ||
      archive_path_has_drive_prefix(path)) {
    return 0;
  }
  const char *segment_start = path;
  for (const char *cursor = path;; cursor += 1) {
    if (*cursor != '/' && *cursor != '\0') {
      continue;
    }
    const size_t segment_size = (size_t)(cursor - segment_start);
    if (segment_size == 2 && segment_start[0] == '.' &&
        segment_start[1] == '.') {
      return 0;
    }
    if (*cursor == '\0') {
      return 1;
    }
    segment_start = cursor + 1;
  }
}

static char *archive_entry_relative_path(const char *path, int strip_components,
                                         int *skip_entry) {
  *skip_entry = 0;
  if (path == NULL || path[0] == '\0') {
    *skip_entry = 1;
    return NULL;
  }
  char *normalized = muon_duplicate_path_string(path);
  if (normalized == NULL) {
    return NULL;
  }
  if (is_path_separator(normalized[0]) ||
      archive_path_has_drive_prefix(normalized)) {
    muon_print_error("Unsafe archive entry path: %s\n", path);
    free(normalized);
    return NULL;
  }
  char *cursor = normalized;
  for (int index = 0; index < strip_components; index += 1) {
    while (*cursor == '/') {
      cursor += 1;
    }
    char *separator = strchr(cursor, '/');
    if (separator == NULL) {
      *skip_entry = 1;
      free(normalized);
      return NULL;
    }
    cursor = separator + 1;
  }
  while (*cursor == '/') {
    cursor += 1;
  }
  size_t length = strlen(cursor);
  while (length > 0 && cursor[length - 1] == '/') {
    length -= 1;
    cursor[length] = '\0';
  }
  if (cursor[0] == '\0') {
    *skip_entry = 1;
    free(normalized);
    return NULL;
  }
  if (!archive_path_is_safe_relative(cursor)) {
    muon_print_error("Unsafe archive entry path: %s\n", path);
    free(normalized);
    return NULL;
  }
  char *result = muon_duplicate_string(cursor);
  free(normalized);
  return result;
}

static int archive_print_error(struct archive *reader, const char *prefix) {
  const char *message = archive_error_string(reader);
  muon_print_error("%s: %s\n", prefix, message == NULL ? "archive error" : message);
  return -1;
}

static int extract_archive_file(struct archive *reader, struct archive_entry *entry,
                                const char *destination, int mode,
                                size_t *file_count,
                                MuonPrepareProgressCallback progress_callback,
                                void *progress_user_data,
                                MuonPrepareProgressPhase phase,
                                const char *status) {
  char *parent = muon_parent_directory(destination);
  if (parent == NULL) {
    return -1;
  }
  if (muon_ensure_directory(parent) != 0) {
    free(parent);
    return -1;
  }
  free(parent);
  const int output =
      muon_open(destination, MUON_OPEN_WRITE_FLAGS, mode & 0777);
  if (output < 0) {
    muon_print_errno(destination);
    return -1;
  }
  char buffer[64 * 1024];
  for (;;) {
    const la_ssize_t read_size =
        archive_read_data(reader, buffer, sizeof(buffer));
    if (read_size < 0) {
      archive_print_error(reader, "Failed to read archive data");
      muon_close(output);
      return -1;
    }
    if (read_size == 0) {
      break;
    }
    la_ssize_t written = 0;
    while (written < read_size) {
      const MuonSSize write_size =
          muon_write(output, buffer + written, (size_t)(read_size - written));
      if (write_size < 0) {
        muon_print_errno(destination);
        muon_close(output);
        return -1;
      }
      written += write_size;
    }
  }
  if (muon_close(output) != 0) {
    muon_print_errno(destination);
    return -1;
  }
  if (muon_chmod(destination, mode & 0777) != 0) {
    muon_print_errno(destination);
    return -1;
  }
  if (file_count != NULL) {
    *file_count += 1;
  }
  muon_report_progress(progress_callback, progress_user_data, phase, status,
                       file_count == NULL ? 0 : (unsigned long long)*file_count,
                       0, 0);
  (void)entry;
  return 0;
}

int muon_archive_read_open_file(struct archive *reader, const char *path) {
#ifdef _WIN32
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_FILE, &native) != 0) {
    archive_set_error(reader, errno, "Invalid archive path: %s", path);
    return ARCHIVE_FATAL;
  }
  int result = archive_read_open_filename_w(reader, native.value, 64 * 1024);
  muon_windows_path_destroy(&native);
  return result;
#else
  return archive_read_open_filename(reader, path, 64 * 1024);
#endif
}

char *muon_external_file_path(const char *path) {
#ifdef _WIN32
  muon_windows_path native = {0};
  if (muon_windows_io_path(path, MUON_WINDOWS_PATH_FILE, &native) != 0) return NULL;
  char *result = muon_utf8_from_wide(native.value);
  muon_windows_path_destroy(&native);
  return result;
#else
  return muon_duplicate_string(path);
#endif
}

int muon_extract_tar_bz2_archive_progress(
    const char *archive_path, const char *destination, int strip_components,
    size_t *file_count, MuonPrepareProgressCallback progress_callback,
    void *progress_user_data, MuonPrepareProgressPhase phase,
    const char *status) {
  if (file_count != NULL) {
    *file_count = 0;
  }
  if (muon_ensure_directory(destination) != 0) {
    return -1;
  }
  struct archive *reader = archive_read_new();
  if (reader == NULL) {
    return -1;
  }
  if (archive_read_support_filter_bzip2(reader) != ARCHIVE_OK ||
      archive_read_support_filter_gzip(reader) != ARCHIVE_OK ||
      archive_read_support_format_tar(reader) != ARCHIVE_OK ||
      muon_archive_read_open_file(reader, archive_path) !=
          ARCHIVE_OK) {
    archive_print_error(reader, archive_path);
    archive_read_free(reader);
    return -1;
  }
  int result = 0;
  struct archive_entry *entry = NULL;
  for (;;) {
    const int archive_status = archive_read_next_header(reader, &entry);
    if (archive_status == ARCHIVE_EOF) {
      break;
    }
    if (archive_status != ARCHIVE_OK) {
      result = archive_print_error(reader, "Failed to read archive header");
      break;
    }
    const char *path = archive_entry_pathname_utf8(entry);
    if (path == NULL) {
      path = archive_entry_pathname(entry);
    }
    int skip_entry = 0;
    char *relative =
        archive_entry_relative_path(path, strip_components, &skip_entry);
    if (relative == NULL) {
      if (skip_entry) {
        archive_read_data_skip(reader);
        continue;
      }
      result = -1;
      break;
    }
    char *entry_destination = muon_path_join(destination, relative);
    free(relative);
    if (entry_destination == NULL) {
      result = -1;
      break;
    }
    const int file_type = archive_entry_filetype(entry);
    if (archive_entry_hardlink(entry) != NULL) {
      muon_print_error("Unsupported archive hardlink entry: %s\n", path);
      free(entry_destination);
      result = -1;
      break;
    }
    int mode = (int)archive_entry_perm(entry);
    if (mode == 0) {
      mode = S_ISDIR(file_type) ? 0777 : 0666;
    }
    if (S_ISDIR(file_type)) {
      if (muon_ensure_directory(entry_destination) != 0 ||
          muon_chmod(entry_destination, mode & 0777) != 0) {
        muon_print_errno(entry_destination);
        free(entry_destination);
        result = -1;
        break;
      }
    } else if (S_ISREG(file_type)) {
      if (extract_archive_file(reader, entry, entry_destination, mode,
                               file_count, progress_callback,
                               progress_user_data, phase, status) != 0) {
        free(entry_destination);
        result = -1;
        break;
      }
    } else {
      muon_print_error("Unsupported archive entry type: %s\n", path);
      free(entry_destination);
      result = -1;
      break;
    }
    free(entry_destination);
  }
  if (archive_read_free(reader) != ARCHIVE_OK && result == 0) {
    result = -1;
  }
  return result;
}

int muon_extract_tar_bz2_archive(const char *archive_path,
                                 const char *destination,
                                 int strip_components,
                                 size_t *file_count) {
  return muon_extract_tar_bz2_archive_progress(
      archive_path, destination, strip_components, file_count, NULL, NULL,
      MUON_PREPARE_PROGRESS_PHASE_INSTALLING, "");
}

static int read_archive_entry_text(struct archive *reader, char **content) {
  size_t capacity = 4096;
  size_t size = 0;
  char *result = (char *)malloc(capacity);
  if (result == NULL) {
    return -1;
  }
  for (;;) {
    if (capacity - size < 4096) {
      const size_t next_capacity = capacity * 2;
      char *next = (char *)realloc(result, next_capacity);
      if (next == NULL) {
        free(result);
        return -1;
      }
      result = next;
      capacity = next_capacity;
    }
    const la_ssize_t read_size =
        archive_read_data(reader, result + size, capacity - size - 1);
    if (read_size < 0) {
      free(result);
      return archive_print_error(reader, "Failed to read archive data");
    }
    if (read_size == 0) {
      break;
    }
    size += (size_t)read_size;
  }
  result[size] = '\0';
  *content = result;
  return 0;
}

// Rebuild each entry from a safe name, size and permissions. Do not inherit
// links, ownership, xattrs or other metadata from the developer archive.
static int write_bundle_file(struct archive *reader, struct archive *writer,
                             struct archive_entry *entry, const char *path) {
  struct archive_entry *out = archive_entry_new();
  if (!out) return -1;
  archive_entry_set_filetype(out, AE_IFREG);
  archive_entry_set_perm(out, (archive_entry_perm(entry) & 0111) ? 0755 : 0644);
  archive_entry_set_pathname(out, path);
  archive_entry_set_size(out, archive_entry_size(entry));
  int status = archive_write_header(writer, out);
  archive_entry_free(out);
  if (status != ARCHIVE_OK) return -1;
  char buffer[65536];
  la_ssize_t n;
  while ((n = archive_read_data(reader, buffer, sizeof(buffer))) > 0) {
    if (archive_write_data(writer, buffer, (size_t)n) != n) return -1;
  }
  return n == 0 && archive_write_finish_entry(writer) == ARCHIVE_OK ? 0 : -1;
}

int muon_repack_cef(const char *source, const char *destination, char **header) {
  *header = NULL;
  int result = -1, release = 0, resources = 0, license = 0, credits = 0;
  NameList members = {0};
  struct archive *reader = archive_read_new();
  struct archive *writer = archive_write_new();
  FILE *file = muon_fopen(destination, "wb");
  if (!file || !reader || !writer ||
      archive_read_support_filter_bzip2(reader) != ARCHIVE_OK ||
      archive_read_support_format_tar(reader) != ARCHIVE_OK ||
      muon_archive_read_open_file(reader, source) != ARCHIVE_OK ||
      archive_write_set_format_pax_restricted(writer) != ARCHIVE_OK ||
      archive_write_add_filter_gzip(writer) != ARCHIVE_OK ||
      archive_write_open_FILE(writer, file) != ARCHIVE_OK) goto done;

  struct archive_entry *entry;
  int status;
  while ((status = archive_read_next_header(reader, &entry)) == ARCHIVE_OK) {
    const char *path = archive_entry_pathname(entry);
    if (!path || archive_entry_hardlink(entry) || archive_entry_symlink(entry))
      goto done;
    if (S_ISDIR(archive_entry_filetype(entry))) continue;
    if (!S_ISREG(archive_entry_filetype(entry)) || !archive_path_is_safe_relative(path) ||
        strpbrk(path, "\\:") || strstr(path, "//") || strstr(path, "/./"))
      goto done;
    const char *name = strchr(path, '/');
    if (!name) goto done;
    ++name;
    if (strcmp(name, "include/cef_api_versions.h") == 0) {
      if (*header || read_archive_entry_text(reader, header) != 0) goto done;
      continue;
    }
    const char *prefix = "cef";
    if (strncmp(name, "Release/", 8) == 0) release = 1;
    else if (strncmp(name, "Resources/", 10) == 0) resources = 1;
    else if (strcmp(name, "LICENSE.txt") == 0) {
      prefix = "cef/Resources/cef-licenses";
      license = 1;
    } else if (strcmp(name, "CREDITS.html") == 0) {
      prefix = "cef/Resources/cef-licenses";
      credits = 1;
    } else continue;
    // Release and Resources are overlaid at the runtime root.
    const char *relative = strchr(name, '/');
    if (relative) {
      for (size_t i = 0; i < members.count; ++i)
        if (!strcasecmp(relative, members.values[i])) goto done;
      if (name_list_add(&members, relative)) goto done;
    }
    char *member = muon_path_join(prefix, name);
    int copied = member && write_bundle_file(reader, writer, entry, member) == 0;
    free(member);
    if (!copied) goto done;
  }
  if (status == ARCHIVE_EOF && *header && release && resources && license &&
      credits && archive_write_close(writer) == ARCHIVE_OK) result = 0;
done:
  name_list_free(&members);
  if (reader && archive_read_free(reader) != ARCHIVE_OK) result = -1;
  if (writer && archive_write_free(writer) != ARCHIVE_OK) result = -1;
  if (file && fclose(file) != 0) result = -1;
  if (result) muon_print_error("Failed to create CEF bundle from %s\n", source);
  return result;
}

char *muon_read_tar_bz2_text_file(const char *archive_path,
                                  const char *relative_path,
                                  int strip_components) {
  struct archive *reader = archive_read_new();
  if (reader == NULL) {
    return NULL;
  }
  if (archive_read_support_filter_bzip2(reader) != ARCHIVE_OK ||
      archive_read_support_format_tar(reader) != ARCHIVE_OK ||
      muon_archive_read_open_file(reader, archive_path) !=
          ARCHIVE_OK) {
    archive_print_error(reader, archive_path);
    archive_read_free(reader);
    return NULL;
  }
  char *result = NULL;
  struct archive_entry *entry = NULL;
  for (;;) {
    const int status = archive_read_next_header(reader, &entry);
    if (status == ARCHIVE_EOF) {
      break;
    }
    if (status != ARCHIVE_OK) {
      archive_print_error(reader, "Failed to read archive header");
      break;
    }
    const char *path = archive_entry_pathname_utf8(entry);
    if (path == NULL) {
      path = archive_entry_pathname(entry);
    }
    int skip_entry = 0;
    char *relative =
        archive_entry_relative_path(path, strip_components, &skip_entry);
    if (relative == NULL) {
      if (skip_entry) {
        archive_read_data_skip(reader);
        continue;
      }
      break;
    }
    const int matches = strcmp(relative, relative_path) == 0;
    free(relative);
    if (!matches) {
      archive_read_data_skip(reader);
      continue;
    }
    if (!S_ISREG(archive_entry_filetype(entry))) {
      archive_read_data_skip(reader);
      break;
    }
    if (read_archive_entry_text(reader, &result) != 0) {
      result = NULL;
    }
    break;
  }
  archive_read_free(reader);
  return result;
}

static void report_file_progress(
    const char *path, unsigned long long total,
    MuonPrepareProgressCallback progress_callback, void *progress_user_data,
    MuonPrepareProgressPhase phase, const char *status) {
  unsigned long long size = 0;
  if (progress_callback == NULL || total == 0 ||
      !muon_path_exists(path) || muon_get_file_size(path, &size) != 0) {
    return;
  }
  if (size > total) {
    size = total;
  }
  muon_report_progress(progress_callback, progress_user_data, phase, status,
                       size, total, 1);
}

#ifndef _WIN32
static void wait_for_progress_poll(void) {
  struct timespec delay;
  delay.tv_sec = 0;
  delay.tv_nsec = 100 * 1000 * 1000;
  nanosleep(&delay, NULL);
}

static void report_posix_error(const char *message, int error_number) {
  errno = error_number;
  muon_print_errno(message);
}

static int initialize_null_output_actions(
    posix_spawn_file_actions_t *file_actions) {
  int result = posix_spawn_file_actions_init(file_actions);
  if (result != 0) {
    return result;
  }
  result = posix_spawn_file_actions_addopen(
      file_actions, STDOUT_FILENO, "/dev/null", O_WRONLY, 0);
  if (result == 0) {
    result = posix_spawn_file_actions_adddup2(
        file_actions, STDOUT_FILENO, STDERR_FILENO);
  }
  if (result != 0) {
    const int destroy_result =
        posix_spawn_file_actions_destroy(file_actions);
    if (destroy_result != 0) {
      report_posix_error("posix_spawn_file_actions_destroy", destroy_result);
    }
  }
  return result;
}

static int spawn_process(pid_t *pid, char *const argv[],
                         int discard_output) {
  posix_spawn_file_actions_t file_actions;
  const posix_spawn_file_actions_t *file_actions_pointer = NULL;
  if (discard_output) {
    const int actions_result =
        initialize_null_output_actions(&file_actions);
    if (actions_result != 0) {
      report_posix_error("posix_spawn_file_actions", actions_result);
      return -1;
    }
    file_actions_pointer = &file_actions;
  }

  const int spawn_result =
      posix_spawnp(pid, argv[0], file_actions_pointer, NULL, argv, environ);
  if (file_actions_pointer != NULL) {
    const int destroy_result =
        posix_spawn_file_actions_destroy(&file_actions);
    if (destroy_result != 0) {
      report_posix_error("posix_spawn_file_actions_destroy", destroy_result);
    }
  }
  if (spawn_result != 0) {
    report_posix_error(argv[0], spawn_result);
    return -1;
  }
  return 0;
}

static pid_t wait_for_child_process(pid_t pid, int *status, int options) {
  for (;;) {
    const pid_t result = waitpid(pid, status, options);
    if (result < 0 && errno == EINTR) {
      continue;
    }
    return result;
  }
}
#endif

#ifdef _WIN32
static int append_command_character(wchar_t *buffer, size_t *length, wchar_t value) {
  // CreateProcessW counts the terminator in its 32767-unit command-line limit.
  if (*length == 32766) {
    errno = E2BIG;
    SetLastError(ERROR_BAD_LENGTH);
    return -1;
  }
  if (buffer != NULL) buffer[*length] = value;
  ++*length;
  return 0;
}

static int append_command_argument(wchar_t *buffer, size_t *length, const wchar_t *value) {
  if (append_command_character(buffer, length, L'"') != 0) return -1;
  for (;;) {
    size_t backslashes = 0;
    while (*value == L'\\') { ++backslashes; ++value; }
    if (*value == L'"' || *value == L'\0') backslashes *= 2;
    while (backslashes > 0) {
      if (append_command_character(buffer, length, L'\\') != 0) return -1;
      --backslashes;
    }
    if (*value == L'\0') break;
    if (*value == L'"' && append_command_character(buffer, length, L'\\') != 0) return -1;
    if (append_command_character(buffer, length, *value++) != 0) return -1;
  }
  return append_command_character(buffer, length, L'"');
}

HANDLE muon_start_windows_process(char *const argv[], const wchar_t *current_directory) {
  if (argv == NULL || argv[0] == NULL || argv[0][0] == '\0') {
    windows_path_error(ERROR_INVALID_PARAMETER);
    return NULL;
  }
  wchar_t *command = NULL;
  for (int pass = 0; pass < 2; ++pass) {
    size_t length = 0;
    for (size_t index = 0; argv[index] != NULL; ++index) {
      wchar_t *argument = muon_wide_from_utf8(argv[index]);
      if (argument == NULL) { free(command); return NULL; }
      int result = index == 0 ? 0 : append_command_character(command, &length, L' ');
      if (result == 0) result = append_command_argument(command, &length, argument);
      free(argument);
      if (result != 0) { free(command); return NULL; }
    }
    if (pass == 0) {
      command = malloc((length + 1) * sizeof(wchar_t));
      if (command == NULL) return NULL;
    } else {
      command[length] = L'\0';
    }
  }
  muon_windows_path application = {0};
  // A bare command keeps Windows executable search. A supplied path is resolved
  // once and passed separately, so its length is not limited by argv[0] parsing.
  if (strpbrk(argv[0], "/\\:") != NULL &&
      muon_windows_io_path(argv[0], MUON_WINDOWS_PATH_FILE, &application) != 0) {
    free(command);
    return NULL;
  }
  STARTUPINFOW startup = {0};
  startup.cb = sizeof(startup);
  startup.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
  startup.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
  startup.hStdError = GetStdHandle(STD_ERROR_HANDLE);
  // A GUI launcher has no console from which the child can infer its streams.
  // Preserve redirected handles when all three were supplied by its caller.
  if (startup.hStdInput != NULL && startup.hStdInput != INVALID_HANDLE_VALUE &&
      startup.hStdOutput != NULL && startup.hStdOutput != INVALID_HANDLE_VALUE &&
      startup.hStdError != NULL && startup.hStdError != INVALID_HANDLE_VALUE) {
    startup.dwFlags |= STARTF_USESTDHANDLES;
  }
  PROCESS_INFORMATION process = {0};
  BOOL started = CreateProcessW(application.value, command, NULL, NULL, TRUE, 0,
                                NULL, current_directory, &startup, &process);
  DWORD error = started ? ERROR_SUCCESS : GetLastError();
  free(command);
  muon_windows_path_destroy(&application);
  if (!started) { windows_path_error(error); return NULL; }
  CloseHandle(process.hThread);
  return process.hProcess;
}
#endif

static int run_process(char *const argv[], int report_command_failure) {
#ifdef _WIN32
  HANDLE process = muon_start_windows_process(argv, NULL);
  if (process == NULL) {
    muon_print_errno(argv[0]);
    return -1;
  }
  DWORD status = 0;
  BOOL finished = WaitForSingleObject(process, INFINITE) == WAIT_OBJECT_0 &&
      GetExitCodeProcess(process, &status);
  DWORD error = finished ? ERROR_SUCCESS : GetLastError();
  CloseHandle(process);
  if (!finished) {
    windows_path_error(error);
    muon_print_errno(argv[0]);
    return -1;
  }
  if (status != 0) {
    if (report_command_failure) {
      muon_print_error("Command failed: %s\n", argv[0]);
    }
    return -1;
  }
  return 0;
#else
  pid_t pid = 0;
  if (spawn_process(&pid, argv, g_quiet) != 0) {
    return -1;
  }
  int status = 0;
  if (wait_for_child_process(pid, &status, 0) < 0) {
    muon_print_errno("waitpid");
    return -1;
  }
  if (!WIFEXITED(status) || WEXITSTATUS(status) != 0) {
    if (report_command_failure) {
      muon_print_error("Command failed: %s\n", argv[0]);
    }
    return -1;
  }
  return 0;
#endif
}

int muon_run_process(char *const argv[]) {
  return run_process(argv, 1);
}

int muon_run_process_allow_failure(char *const argv[]) {
  return run_process(argv, 0);
}

static int run_process_with_file_progress(
    char *const argv[], const char *progress_path, unsigned long long total,
    MuonPrepareProgressCallback progress_callback, void *progress_user_data,
    MuonPrepareProgressPhase phase, const char *status,
    int report_command_failure) {
  muon_report_progress(progress_callback, progress_user_data, phase, status, 0,
                       total, total != 0);
#ifdef _WIN32
  HANDLE process_handle = muon_start_windows_process(argv, NULL);
  if (process_handle == NULL) {
    muon_print_errno(argv[0]);
    return -1;
  }
  for (;;) {
    const DWORD wait_result =
        WaitForSingleObject(process_handle, MUON_PROGRESS_POLL_MILLISECONDS);
    report_file_progress(progress_path, total, progress_callback,
                         progress_user_data, phase, status);
    if (wait_result == WAIT_OBJECT_0) {
      break;
    }
    if (wait_result != WAIT_TIMEOUT) {
      CloseHandle(process_handle);
      muon_print_error("Failed to wait for command: %s\n", argv[0]);
      return -1;
    }
  }
  DWORD exit_code = 0;
  if (!GetExitCodeProcess(process_handle, &exit_code)) {
    CloseHandle(process_handle);
    muon_print_error("Failed to read command exit code: %s\n", argv[0]);
    return -1;
  }
  CloseHandle(process_handle);
  if (exit_code != 0) {
    if (report_command_failure) {
      muon_print_error("Command failed: %s\n", argv[0]);
    }
    return -1;
  }
  return 0;
#else
  pid_t pid = 0;
  if (spawn_process(&pid, argv, 1) != 0) {
    return -1;
  }
  int wait_status = 0;
  for (;;) {
    const pid_t wait_result =
        wait_for_child_process(pid, &wait_status, WNOHANG);
    if (wait_result < 0) {
      muon_print_errno("waitpid");
      return -1;
    }
    if (wait_result == pid) {
      break;
    }
    report_file_progress(progress_path, total, progress_callback,
                         progress_user_data, phase, status);
    wait_for_progress_poll();
  }
  report_file_progress(progress_path, total, progress_callback,
                       progress_user_data, phase, status);
  if (!WIFEXITED(wait_status) || WEXITSTATUS(wait_status) != 0) {
    if (report_command_failure) {
      muon_print_error("Command failed: %s\n", argv[0]);
    }
    return -1;
  }
  return 0;
#endif
}

int muon_run_process_with_file_progress(
    char *const argv[], const char *progress_path, unsigned long long total,
    MuonPrepareProgressCallback progress_callback, void *progress_user_data,
    MuonPrepareProgressPhase phase, const char *status) {
  return run_process_with_file_progress(
      argv, progress_path, total, progress_callback, progress_user_data, phase,
      status, 1);
}

int muon_run_process_with_file_progress_allow_failure(
    char *const argv[], const char *progress_path, unsigned long long total,
    MuonPrepareProgressCallback progress_callback, void *progress_user_data,
    MuonPrepareProgressPhase phase, const char *status) {
  return run_process_with_file_progress(
      argv, progress_path, total, progress_callback, progress_user_data, phase,
      status, 0);
}

static void wait_for_lock(void) {
#ifdef _WIN32
  Sleep(100);
#else
  struct timespec delay;
  delay.tv_sec = 0;
  delay.tv_nsec = 100 * 1000 * 1000;
  nanosleep(&delay, NULL);
#endif
}

static int muon_is_process_running(int pid) {
  if (pid <= 0) {
    return 0;
  }
#ifdef _WIN32
  HANDLE process_handle = OpenProcess(SYNCHRONIZE, FALSE, (DWORD)pid);
  if (process_handle == NULL) {
    return GetLastError() == ERROR_ACCESS_DENIED;
  }
  const DWORD wait_result = WaitForSingleObject(process_handle, 0);
  CloseHandle(process_handle);
  return wait_result == WAIT_TIMEOUT;
#else
  if (kill((pid_t)pid, 0) == 0) {
    return 1;
  }
  return errno == EPERM;
#endif
}

static char *muon_lock_owner_path(const char *lock_path) {
  return muon_path_join(lock_path, kMuonLockOwnerFile);
}

static int muon_write_lock_owner(const char *lock_path) {
  char *owner_path = muon_lock_owner_path(lock_path);
  if (owner_path == NULL) {
    return -1;
  }
  const int size = snprintf(NULL, 0, "%d\n", muon_getpid());
  if (size < 0) {
    free(owner_path);
    return -1;
  }
  char *content = (char *)malloc((size_t)size + 1);
  if (content == NULL) {
    free(owner_path);
    return -1;
  }
  snprintf(content, (size_t)size + 1, "%d\n", muon_getpid());
  const int result = muon_write_text_file(owner_path, content);
  free(content);
  free(owner_path);
  return result;
}

static int muon_read_lock_owner_pid(const char *lock_path, int *pid) {
  char *owner_path = muon_lock_owner_path(lock_path);
  if (owner_path == NULL) {
    return -1;
  }
  if (!muon_path_exists(owner_path)) {
    free(owner_path);
    return 0;
  }
  char *content = muon_read_text_file(owner_path);
  free(owner_path);
  if (content == NULL) {
    return -1;
  }
  errno = 0;
  char *end = NULL;
  const long value = strtol(content, &end, 10);
  if (end != NULL) {
    while (*end != '\0' && isspace((unsigned char)*end)) {
      end += 1;
    }
  }
  if (end == content || end == NULL || *end != '\0' || errno == ERANGE ||
      value <= 0 || value > INT_MAX) {
    free(content);
    return -1;
  }
  *pid = (int)value;
  free(content);
  return 1;
}

static int muon_directory_is_empty(const char *path, int *is_empty) {
  MuonDirectory *directory = muon_opendir(path);
  if (directory == NULL) {
    if (errno == ENOENT) {
      *is_empty = 0;
      return 0;
    }
    muon_print_errno(path);
    return -1;
  }
  *is_empty = 1;
  const char *child;
  while ((child = muon_readdir(directory)) != NULL) {
    if (strcmp(child, ".") == 0 || strcmp(child, "..") == 0) {
      continue;
    }
    *is_empty = 0;
    break;
  }
  if (muon_closedir(directory) != 0) return -1;
  return 0;
}

static int muon_path_age_seconds(const char *path,
                                 unsigned long long *age_seconds) {
  struct stat entry;
  if (muon_stat(path, &entry) != 0) {
    if (errno == ENOENT) {
      *age_seconds = 0;
      return 0;
    }
    muon_print_errno(path);
    return -1;
  }
  const unsigned long long now = muon_current_unix_time();
  const unsigned long long modified =
      entry.st_mtime < 0 ? 0 : (unsigned long long)entry.st_mtime;
  *age_seconds = now > modified ? now - modified : 0;
  return 0;
}

static int muon_try_reclaim_stale_lock(const char *lock_path) {
  int owner_pid = 0;
  const int owner_result = muon_read_lock_owner_pid(lock_path, &owner_pid);
  if (owner_result > 0) {
    if (muon_is_process_running(owner_pid)) {
      return 0;
    }
    return muon_remove_recursive(lock_path) == 0 ? 1 : -1;
  }

  unsigned long long age_seconds = 0;
  if (muon_path_age_seconds(lock_path, &age_seconds) != 0) {
    return -1;
  }
  if (age_seconds < kMuonOwnerlessLockStaleSeconds) {
    return 0;
  }

  if (owner_result == 0) {
    int is_empty = 0;
    if (muon_directory_is_empty(lock_path, &is_empty) != 0) {
      return -1;
    }
    if (!is_empty) {
      return 0;
    }
  }

  return muon_remove_recursive(lock_path) == 0 ? 1 : -1;
}

int muon_acquire_lock_with_progress(
    const char *lock_path, MuonPrepareProgressCallback progress_callback,
    void *progress_user_data, MuonPrepareProgressPhase phase,
    const char *status) {
  char *parent = muon_parent_directory(lock_path);
  if (parent == NULL) {
    return -1;
  }
  if (muon_ensure_directory(parent) != 0) {
    free(parent);
    return -1;
  }
  free(parent);
  while (muon_mkdir(lock_path, 0777) != 0) {
    if (errno != EEXIST) {
      muon_print_errno(lock_path);
      return -1;
    }
    const int reclaimed = muon_try_reclaim_stale_lock(lock_path);
    if (reclaimed < 0) {
      return -1;
    }
    if (reclaimed > 0) {
      continue;
    }
    muon_report_progress(progress_callback, progress_user_data, phase, status,
                         0, 0, 0);
    wait_for_lock();
  }
  if (muon_write_lock_owner(lock_path) != 0) {
    muon_remove_recursive(lock_path);
    return -1;
  }
  return 0;
}

int muon_acquire_lock(const char *lock_path) {
  return muon_acquire_lock_with_progress(
      lock_path, NULL, NULL, MUON_PREPARE_PROGRESS_PHASE_INSTALLING, "");
}

void muon_release_lock(const char *lock_path) {
  char *owner_path = muon_lock_owner_path(lock_path);
  if (owner_path != NULL) {
    if (muon_path_exists(owner_path)) {
      muon_unlink(owner_path);
    }
    free(owner_path);
  }
  muon_rmdir(lock_path);
}

char *muon_create_temporary_path(const char *parent, const char *key) {
  const int size = snprintf(NULL, 0, ".%s.tmp.%ld.%ld", key,
                            (long)muon_getpid(), (long)time(NULL));
  if (size < 0) {
    return NULL;
  }
  char *name = (char *)malloc((size_t)size + 1);
  if (name == NULL) {
    return NULL;
  }
  snprintf(name, (size_t)size + 1, ".%s.tmp.%ld.%ld", key,
           (long)muon_getpid(), (long)time(NULL));
  char *result = muon_path_join(parent, name);
  free(name);
  return result;
}

#ifdef _WIN32
static int move_windows_file(const char *source, const char *destination, DWORD flags) {
  muon_windows_path native_source = {0};
  muon_windows_path native_destination = {0};
  if (muon_windows_io_path(source, MUON_WINDOWS_PATH_FILE, &native_source) != 0) return -1;
  if (muon_windows_io_path(destination, MUON_WINDOWS_PATH_FILE, &native_destination) != 0) {
    muon_windows_path_destroy(&native_source);
    return -1;
  }
  BOOL moved = MoveFileExW(native_source.value, native_destination.value, flags);
  DWORD error = moved ? ERROR_SUCCESS : GetLastError();
  muon_windows_path_destroy(&native_source);
  muon_windows_path_destroy(&native_destination);
  if (moved) return 0;
  muon_print_windows_path_error(destination, error);
  return windows_path_error(error);
}
#endif

int muon_rename(const char *source, const char *destination) {
#ifdef _WIN32
  return move_windows_file(source, destination, 0);
#else
  return rename(source, destination);
#endif
}

int muon_atomic_replace(const char *source, const char *destination) {
#ifdef _WIN32
  return move_windows_file(source, destination,
                           MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH);
#else
  if (rename(source, destination) != 0) {
    muon_print_errno(destination);
    return -1;
  }
  return 0;
#endif
}
