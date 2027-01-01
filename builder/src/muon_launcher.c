// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

#ifndef _WIN32
#define _POSIX_C_SOURCE 200809L
#ifndef _XOPEN_SOURCE
#define _XOPEN_SOURCE 700
#endif
#endif

#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include "muon_notification_windows.h"
#else
#include <limits.h>
#include <fcntl.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#endif

#include "launcher_progress.h"
#include "launcher_config.h"
#include "common.h"
#include "prepare.h"
#include "cef_update.h"

#ifndef PATH_MAX
#define PATH_MAX 4096
#endif

#define MUON_RECYCLE_EXIT_CODE 88
#define MUON_DESKTOP_CONFIG_FILE_NAME "muon-desktop.json"
#define MUON_DESKTOP_ICON_FILE_NAME "muon-desktop-icon.png"
#define MUON_INSTALL_CONFIG_FILE_NAME "muon-install.json"
#define MUON_LAUNCHER_APP_ID_ENVIRONMENT "MUON_LAUNCHER_APP_ID"
#define MUON_LAUNCHER_PATH_ENVIRONMENT "MUON_LAUNCHER_PATH"
#define MUON_LAUNCHER_APPIMAGE_ENVIRONMENT "MUON_LAUNCHER_APPIMAGE"
#define MUON_CEF_SANDBOX_ENVIRONMENT "MUON_CEF_SANDBOX"
#define MUON_LAUNCH_SOURCE_NORMAL_ARGUMENT "--muon-launch-from=normal"

static char *duplicate_string(const char *value) {
  const size_t size = strlen(value) + 1;
  char *result = (char *)malloc(size);
  if (result == NULL) {
    return NULL;
  }
  memcpy(result, value, size);
  return result;
}

static char *file_stem(const char *path) {
  const char *start = path;
  const char *slash = strrchr(path, '/');
#ifdef _WIN32
  const char *backslash = strrchr(path, '\\');
  if (backslash != NULL && (slash == NULL || backslash > slash)) slash = backslash;
#endif
  if (slash != NULL) start = slash + 1;
  const char *end = start + strlen(start);
#ifdef _WIN32
  if (end - start > 4 && strcmp(end - 4, ".exe") == 0) {
    end -= 4;
  }
#endif
  if (end <= start) {
    return duplicate_string("muon-app");
  }
  return muon_substring(start, (size_t)(end - start));
}

static char *sanitize_app_id(const char *value) {
  char *result = duplicate_string(value);
  if (result == NULL) {
    return NULL;
  }
  for (char *cursor = result; *cursor != '\0'; cursor += 1) {
    const int is_digit = *cursor >= '0' && *cursor <= '9';
    const int is_lower = *cursor >= 'a' && *cursor <= 'z';
    const int is_upper = *cursor >= 'A' && *cursor <= 'Z';
    if (!is_digit && !is_lower && !is_upper && *cursor != '.' &&
        *cursor != '_' && *cursor != '-') {
      *cursor = '.';
    }
  }
  char *start = result;
  while (*start == '.') {
    start += 1;
  }
  char *end = start + strlen(start);
  while (end > start && end[-1] == '.') {
    end -= 1;
  }
  if (end == start) {
    free(result);
    return duplicate_string("muon-app");
  }
  char *trimmed = muon_substring(start, (size_t)(end - start));
  free(result);
  return trimmed;
}

static char *resolve_app_id(const char *launcher_path) {
  char *embedded = NULL;
  if (muon_launcher_get_embedded_app_id(&embedded) != 0) {
    return NULL;
  }
  char *source =
      embedded != NULL && embedded[0] != '\0' ? embedded : file_stem(launcher_path);
  char *result = source == NULL ? NULL : sanitize_app_id(source);
  free(embedded);
  if (source != embedded) {
    free(source);
  }
  return result;
}

static char *get_launcher_path(const char *argv0) {
#ifdef _WIN32
  (void)argv0;
  DWORD capacity = 256;
  for (;;) {
    wchar_t *buffer = malloc((size_t)capacity * sizeof(wchar_t));
    if (buffer == NULL) return NULL;
    DWORD length = GetModuleFileNameW(NULL, buffer, capacity);
    DWORD error = GetLastError();
    if (length == 0) {
      free(buffer);
      SetLastError(error);
      return NULL;
    }
    if (length < capacity) {
      char *result = muon_utf8_from_wide(buffer);
      free(buffer);
      muon_normalize_path_separators(result);
      return result;
    }
    free(buffer);
    if (capacity == 32768) {
      errno = ENAMETOOLONG;
      SetLastError(ERROR_FILENAME_EXCED_RANGE);
      return NULL;
    }
    capacity *= 2;
  }
#else
  char buffer[PATH_MAX];
  const ssize_t length = readlink("/proc/self/exe", buffer, sizeof(buffer) - 1);
  if (length >= 0) {
    buffer[length] = '\0';
    muon_normalize_path_separators(buffer);
    return duplicate_string(buffer);
  }
  char *fallback = duplicate_string(argv0);
  muon_normalize_path_separators(fallback);
  return fallback;
#endif
}

static const char *get_default_target(void) {
  return MUON_PREPARE_TARGET_NAME;
}

static const char *get_core_executable_name(void) {
#ifdef _WIN32
  return "muon-core.exe";
#else
  return "muon-core";
#endif
}

static char *get_default_state_home(void) {
#ifdef _WIN32
  char *local_app_data = NULL;
  if (muon_get_environment("LOCALAPPDATA", &local_app_data) != 0) return NULL;
  if (local_app_data != NULL) {
    muon_normalize_path_separators(local_app_data);
    return local_app_data;
  }
  char *user_profile = NULL;
  if (muon_get_environment("USERPROFILE", &user_profile) != 0) return NULL;
  if (user_profile != NULL) {
    muon_normalize_path_separators(user_profile);
    char *result = muon_path_join3(user_profile, "AppData", "Local");
    free(user_profile);
    return result;
  }
#else
  const char *xdg_state_home = getenv("XDG_STATE_HOME");
  if (xdg_state_home != NULL && xdg_state_home[0] != '\0') {
    return muon_duplicate_path_string(xdg_state_home);
  }
  const char *home = getenv("HOME");
  if (home != NULL && home[0] != '\0') {
    char *normalized = muon_duplicate_path_string(home);
    char *result =
        normalized == NULL
            ? NULL
            : muon_path_join3(normalized, ".local", "state");
    free(normalized);
    return result;
  }
#endif
  return muon_duplicate_path_string(".muon-state");
}

static char *create_state_runtime_dir(const char *app_id,
                                      const char *target) {
  (void)target;
  char *state_home = get_default_state_home();
  char *app_root = state_home == NULL ? NULL : muon_path_join(state_home, app_id);
  char *runtime_dir = app_root == NULL ? NULL : muon_path_join(app_root, "runtime");
  free(state_home);
  free(app_root);
  return runtime_dir;
}

#ifndef _WIN32
typedef struct {
  char *content;
  size_t length;
  size_t capacity;
} MuonLauncherStringBuilder;

typedef struct {
  char *desktop_id;
  char *name;
  char *comment;
  char **categories;
  size_t category_count;
  int startup_notify;
  int notifications_enabled;
  char *activation_types;
  char *icon_file_name;
} MuonDesktopConfig;

typedef struct {
  int is_deb;
  int is_appimage;
  int is_portable;
  int is_system_setuid;
  char *launcher_path;
  char *system_runtime_path;
  char *privileged_prepare_path;
} MuonInstallConfig;

static void string_builder_init(MuonLauncherStringBuilder *builder) {
  builder->content = NULL;
  builder->length = 0;
  builder->capacity = 0;
}

static void string_builder_free(MuonLauncherStringBuilder *builder) {
  free(builder->content);
  string_builder_init(builder);
}

static int string_builder_reserve(MuonLauncherStringBuilder *builder,
                                  size_t additional) {
  if (additional > SIZE_MAX - builder->length - 1) {
    return -1;
  }
  const size_t required = builder->length + additional + 1;
  if (required <= builder->capacity) {
    return 0;
  }
  size_t capacity = builder->capacity == 0 ? 128 : builder->capacity;
  while (capacity < required) {
    if (capacity > SIZE_MAX / 2) {
      capacity = required;
      break;
    }
    capacity *= 2;
  }
  char *content = (char *)realloc(builder->content, capacity);
  if (content == NULL) {
    return -1;
  }
  builder->content = content;
  builder->capacity = capacity;
  return 0;
}

static int string_builder_append_n(MuonLauncherStringBuilder *builder,
                                   const char *value,
                                   size_t length) {
  if (string_builder_reserve(builder, length) != 0) {
    return -1;
  }
  memcpy(builder->content + builder->length, value, length);
  builder->length += length;
  builder->content[builder->length] = '\0';
  return 0;
}

static int string_builder_append(MuonLauncherStringBuilder *builder,
                                 const char *value) {
  return string_builder_append_n(builder, value, strlen(value));
}

static int string_builder_append_char(MuonLauncherStringBuilder *builder,
                                      char value) {
  return string_builder_append_n(builder, &value, 1);
}

static char *string_builder_take(MuonLauncherStringBuilder *builder) {
  if (builder->content == NULL) {
    return duplicate_string("");
  }
  char *content = builder->content;
  builder->content = NULL;
  builder->length = 0;
  builder->capacity = 0;
  return content;
}

static int is_safe_desktop_file_name(const char *value) {
  return value != NULL && value[0] != '\0' && strchr(value, '/') == NULL &&
         strchr(value, '\\') == NULL;
}

static const char *file_name_from_path(const char *path) {
  const char *slash = strrchr(path, '/');
  return slash == NULL ? path : slash + 1;
}

static char *get_default_data_home(void) {
  const char *xdg_data_home = getenv("XDG_DATA_HOME");
  if (xdg_data_home != NULL && xdg_data_home[0] != '\0') {
    return muon_duplicate_path_string(xdg_data_home);
  }
  const char *home = getenv("HOME");
  if (home != NULL && home[0] != '\0') {
    char *normalized = muon_duplicate_path_string(home);
    char *result =
        normalized == NULL
            ? NULL
            : muon_path_join3(normalized, ".local", "share");
    free(normalized);
    return result;
  }
  return muon_duplicate_path_string(".muon-data");
}

static char *create_user_desktop_entry_path(const char *desktop_id) {
  char *data_home = get_default_data_home();
  char *applications_dir =
      data_home == NULL ? NULL : muon_path_join(data_home, "applications");
  char *desktop_file_name = NULL;
  char *desktop_path = NULL;
  if (applications_dir != NULL) {
    const size_t size = strlen(desktop_id) + strlen(".desktop") + 1;
    desktop_file_name = (char *)malloc(size);
    if (desktop_file_name != NULL) {
      snprintf(desktop_file_name, size, "%s.desktop", desktop_id);
      desktop_path = muon_path_join(applications_dir, desktop_file_name);
    }
  }
  free(data_home);
  free(applications_dir);
  free(desktop_file_name);
  return desktop_path;
}

static char *escape_desktop_string(const char *value) {
  MuonLauncherStringBuilder builder;
  string_builder_init(&builder);
  for (const char *cursor = value; *cursor != '\0'; cursor += 1) {
    const char escaped =
        *cursor == '\n' ? 'n'
        : *cursor == '\r' ? 'r'
        : *cursor == '\t' ? 't'
        : *cursor == '\\' ? '\\'
                          : '\0';
    if (escaped != '\0') {
      if (string_builder_append_char(&builder, '\\') != 0 ||
          string_builder_append_char(&builder, escaped) != 0) {
        string_builder_free(&builder);
        return NULL;
      }
    } else if (string_builder_append_char(&builder, *cursor) != 0) {
      string_builder_free(&builder);
      return NULL;
    }
  }
  return string_builder_take(&builder);
}

static char *quote_exec_argument(const char *value, int expand_field_codes) {
  MuonLauncherStringBuilder builder;
  string_builder_init(&builder);
  if (string_builder_append_char(&builder, '"') != 0) {
    string_builder_free(&builder);
    return NULL;
  }
  for (const char *cursor = value; *cursor != '\0'; cursor += 1) {
    if (*cursor == '"' || *cursor == '\\' || *cursor == '$' ||
        *cursor == '`' || (expand_field_codes && *cursor == '%')) {
      if (string_builder_append_char(&builder, *cursor == '%' ? '%' : '\\') != 0) {
        string_builder_free(&builder);
        return NULL;
      }
    }
    if (string_builder_append_char(&builder, *cursor) != 0) {
      string_builder_free(&builder);
      return NULL;
    }
  }
  if (string_builder_append_char(&builder, '"') != 0) {
    string_builder_free(&builder);
    return NULL;
  }
  char *quoted = string_builder_take(&builder);
  char *escaped = quoted == NULL ? NULL : escape_desktop_string(quoted);
  free(quoted);
  return escaped;
}

static char *create_desktop_exec_command(const char *launcher_path) {
  char *quoted_launcher = quote_exec_argument(launcher_path, 1);
  if (quoted_launcher == NULL) {
    return NULL;
  }
  // GIO validates argv[0] before expanding %% into a literal percent sign.
  // Keep such paths in argv[1] so its executable lookup can find env first.
  const char *prefix = strchr(launcher_path, '%') == NULL ? "" : "/usr/bin/env ";
  const size_t size = strlen(prefix) + strlen(quoted_launcher) + 1 +
                      strlen(MUON_LAUNCH_SOURCE_NORMAL_ARGUMENT) + 1;
  char *result = (char *)malloc(size);
  if (result != NULL) {
    snprintf(result, size, "%s%s %s", prefix, quoted_launcher,
             MUON_LAUNCH_SOURCE_NORMAL_ARGUMENT);
  }
  free(quoted_launcher);
  return result;
}

static int append_desktop_entry_key_value(MuonLauncherStringBuilder *builder,
                                          const char *key,
                                          const char *value) {
  char *escaped = escape_desktop_string(value);
  if (escaped == NULL) {
    return -1;
  }
  const int result = string_builder_append(builder, key) != 0 ||
                             string_builder_append_char(builder, '=') != 0 ||
                             string_builder_append(builder, escaped) != 0 ||
                             string_builder_append_char(builder, '\n') != 0
                         ? -1
                         : 0;
  free(escaped);
  return result;
}

static char *create_desktop_categories(char **categories, size_t count) {
  MuonLauncherStringBuilder builder;
  string_builder_init(&builder);
  for (size_t index = 0; index < count; index += 1) {
    char *escaped = escape_desktop_string(categories[index]);
    if (escaped == NULL ||
        string_builder_append(&builder, escaped) != 0 ||
        string_builder_append_char(&builder, ';') != 0) {
      free(escaped);
      string_builder_free(&builder);
      return NULL;
    }
    free(escaped);
  }
  return string_builder_take(&builder);
}

static char *create_desktop_entry_content(const MuonDesktopConfig *desktop,
                                          const char *exec,
                                          const char *try_exec,
                                          const char *icon,
                                          const char *app_id,
                                          const char *launcher_path) {
  MuonLauncherStringBuilder builder;
  string_builder_init(&builder);
  if (string_builder_append(&builder, "[Desktop Entry]\n") != 0 ||
      string_builder_append(&builder, "Type=Application\n") != 0 ||
      append_desktop_entry_key_value(&builder, "Name", desktop->name) != 0) {
    string_builder_free(&builder);
    return NULL;
  }
  if (desktop->comment[0] != '\0' &&
      append_desktop_entry_key_value(&builder, "Comment", desktop->comment) != 0) {
    string_builder_free(&builder);
    return NULL;
  }
  if (string_builder_append(&builder, "Exec=") != 0 ||
      string_builder_append(&builder, exec) != 0 ||
      (desktop->activation_types[0] &&
       (string_builder_append(&builder, " --muon-open -- %U\nMimeType=") != 0 ||
        string_builder_append(&builder, desktop->activation_types) != 0)) ||
      string_builder_append_char(&builder, '\n') != 0 ||
      append_desktop_entry_key_value(&builder, "TryExec", try_exec) != 0 ||
      append_desktop_entry_key_value(&builder, "Icon", icon) != 0 ||
      string_builder_append(&builder, "Terminal=false\n") != 0) {
    string_builder_free(&builder);
    return NULL;
  }
  if (desktop->category_count > 0) {
    char *categories =
        create_desktop_categories(desktop->categories, desktop->category_count);
    if (categories == NULL ||
        string_builder_append(&builder, "Categories=") != 0 ||
        string_builder_append(&builder, categories) != 0 ||
        string_builder_append_char(&builder, '\n') != 0) {
      free(categories);
      string_builder_free(&builder);
      return NULL;
    }
    free(categories);
  }
  if (string_builder_append(
          &builder,
          desktop->startup_notify ? "StartupNotify=true\n"
                                  : "StartupNotify=false\n") != 0 ||
      append_desktop_entry_key_value(&builder, "StartupWMClass",
                                     desktop->desktop_id) != 0 ||
      string_builder_append(&builder, "X-muon-Managed=true\n") != 0) {
    string_builder_free(&builder);
    return NULL;
  }
  if (desktop->notifications_enabled &&
      ((!desktop->activation_types[0] && string_builder_append(&builder, "DBusActivatable=true\n") != 0) ||
       append_desktop_entry_key_value(&builder, "X-muon-AppId", app_id) != 0 ||
       append_desktop_entry_key_value(&builder, "X-muon-Launcher", launcher_path) != 0)) {
    string_builder_free(&builder);
    return NULL;
  }
  return string_builder_take(&builder);
}

static int write_desktop_entry(const char *path,
                               const MuonDesktopConfig *desktop,
                               const char *launcher_path,
                               const char *try_exec,
                               const char *icon,
                               const char *app_id) {
  char *exec = create_desktop_exec_command(launcher_path);
  char *content =
      exec == NULL ? NULL : create_desktop_entry_content(desktop, exec, try_exec, icon,
                                                         app_id, launcher_path);
  const int result =
      content == NULL ? -1 : muon_write_text_file(path, content);
  free(exec);
  free(content);
  return result;
}

static void desktop_config_init(MuonDesktopConfig *config) {
  memset(config, 0, sizeof(*config));
  config->startup_notify = 1;
}

static void desktop_config_free(MuonDesktopConfig *config) {
  free(config->desktop_id);
  free(config->name);
  free(config->comment);
  muon_free_string_array(config->categories, config->category_count);
  free(config->activation_types);
  free(config->icon_file_name);
  desktop_config_init(config);
}

static int read_optional_string_field(yyjson_val *object,
                                      const char *key,
                                      const char *fallback,
                                      int allow_empty,
                                      char **output) {
  yyjson_val *value = yyjson_obj_get(object, key);
  if (value == NULL) {
    *output = duplicate_string(fallback);
    return *output == NULL ? -1 : 0;
  }
  if (!yyjson_is_str(value)) {
    fprintf(stderr, "muon-launcher: %s must be a string.\n", key);
    return -1;
  }
  const char *string_value = yyjson_get_str(value);
  if (!allow_empty && string_value[0] == '\0') {
    *output = duplicate_string(fallback);
    return *output == NULL ? -1 : 0;
  }
  *output = duplicate_string(string_value);
  return *output == NULL ? -1 : 0;
}

static int read_required_non_empty_string_field(yyjson_val *object,
                                                const char *key,
                                                char **output) {
  yyjson_val *value = yyjson_obj_get(object, key);
  if (!yyjson_is_str(value) || yyjson_get_str(value)[0] == '\0') {
    fprintf(stderr, "muon-launcher: %s must be a non-empty string.\n", key);
    return -1;
  }
  *output = duplicate_string(yyjson_get_str(value));
  return *output == NULL ? -1 : 0;
}

static int install_config_path_is_absolute(const char *path) {
#ifdef _WIN32
  return path != NULL &&
         ((path[0] >= 'A' && path[0] <= 'Z') ||
          (path[0] >= 'a' && path[0] <= 'z')) &&
         path[1] == ':' && (path[2] == '/' || path[2] == '\\');
#else
  return path != NULL && path[0] == '/';
#endif
}

static int read_optional_bool_field(yyjson_val *object,
                                    const char *key,
                                    int fallback,
                                    int *output) {
  yyjson_val *value = yyjson_obj_get(object, key);
  if (value == NULL) {
    *output = fallback;
    return 0;
  }
  if (!yyjson_is_bool(value)) {
    fprintf(stderr, "muon-launcher: %s must be a boolean.\n", key);
    return -1;
  }
  *output = yyjson_get_bool(value) ? 1 : 0;
  return 0;
}

static int read_desktop_categories(yyjson_val *object,
                                   MuonDesktopConfig *config) {
  yyjson_val *array = yyjson_obj_get(object, "categories");
  if (array == NULL) {
    config->categories = (char **)calloc(1, sizeof(char *));
    if (config->categories == NULL) {
      return -1;
    }
    config->categories[0] = duplicate_string("Utility");
    if (config->categories[0] == NULL) {
      return -1;
    }
    config->category_count = 1;
    return 0;
  }
  if (!yyjson_is_arr(array)) {
    fprintf(stderr, "muon-launcher: categories must be an array.\n");
    return -1;
  }
  const size_t count = yyjson_arr_size(array);
  if (count == 0) {
    return 0;
  }
  config->categories = (char **)calloc(count, sizeof(char *));
  if (config->categories == NULL) {
    return -1;
  }
  config->category_count = count;
  size_t index = 0;
  size_t max = 0;
  yyjson_val *entry = NULL;
  yyjson_arr_foreach(array, index, max, entry) {
    if (!yyjson_is_str(entry) || yyjson_get_str(entry)[0] == '\0') {
      fprintf(stderr,
              "muon-launcher: categories entries must be non-empty strings.\n");
      return -1;
    }
    config->categories[index] = duplicate_string(yyjson_get_str(entry));
    if (config->categories[index] == NULL) {
      return -1;
    }
  }
  return 0;
}

static int read_desktop_config(const char *runtime_dir,
                               const char *app_id,
                               MuonDesktopConfig *config) {
  desktop_config_init(config);
  char *path = muon_path_join(runtime_dir, MUON_DESKTOP_CONFIG_FILE_NAME);
  if (path == NULL) {
    return -1;
  }
  if (!muon_path_exists(path)) {
    free(path);
    return 1;
  }
  yyjson_doc *document = muon_json_read_file(path);
  free(path);
  if (document == NULL) {
    return -1;
  }
  yyjson_val *root = yyjson_doc_get_root(document);
  if (!yyjson_is_obj(root)) {
    yyjson_doc_free(document);
    fprintf(stderr, "muon-launcher: muon-desktop.json must be an object.\n");
    return -1;
  }
  int result = read_optional_string_field(root, "desktopId", app_id, 0,
                                          &config->desktop_id) ||
               read_optional_string_field(root, "name", app_id, 0,
                                          &config->name) ||
               read_optional_string_field(root, "comment", "", 1,
                                          &config->comment) ||
               read_optional_string_field(root, "iconFileName",
                                          MUON_DESKTOP_ICON_FILE_NAME, 0,
                                          &config->icon_file_name) ||
               read_optional_bool_field(root, "startupNotify", 1,
                                        &config->startup_notify) ||
               read_optional_bool_field(root, "notificationsEnabled", 0,
                                        &config->notifications_enabled) ||
               read_optional_string_field(root, "activationTypes", "", 1, &config->activation_types) ||
               read_desktop_categories(root, config);
  if (result == 0 && strspn(config->activation_types,
      "abcdefghijklmnopqrstuvwxyz0123456789.-+/;") != strlen(config->activation_types)) result = 1;
  yyjson_doc_free(document);
  if (result != 0 ||
      !is_safe_desktop_file_name(config->desktop_id) ||
      !is_safe_desktop_file_name(config->icon_file_name)) {
    fprintf(stderr, "muon-launcher: invalid muon-desktop.json.\n");
    desktop_config_free(config);
    return -1;
  }
  return 0;
}

static void install_config_init(MuonInstallConfig *config) {
  config->is_deb = 0;
  config->is_appimage = 0;
  config->is_portable = 0;
  config->is_system_setuid = 0;
  config->launcher_path = NULL;
  config->system_runtime_path = NULL;
  config->privileged_prepare_path = NULL;
}

static void install_config_free(MuonInstallConfig *config) {
  free(config->launcher_path);
  free(config->system_runtime_path);
  free(config->privileged_prepare_path);
  install_config_init(config);
}

static int read_install_config(const char *runtime_dir, MuonInstallConfig *config) {
  install_config_init(config);
  char *path = muon_path_join(runtime_dir, MUON_INSTALL_CONFIG_FILE_NAME);
  if (path == NULL) {
    return -1;
  }
  if (!muon_path_exists(path)) {
    free(path);
    return 0;
  }
  yyjson_doc *document = muon_json_read_file(path);
  free(path);
  if (document == NULL) {
    return -1;
  }
  yyjson_val *root = yyjson_doc_get_root(document);
  yyjson_val *type = yyjson_is_obj(root) ? yyjson_obj_get(root, "type") : NULL;
  if (!yyjson_is_str(type)) {
    yyjson_doc_free(document);
    fprintf(stderr, "muon-launcher: muon-install.json type must be a string.\n");
    return -1;
  }
  if (strcmp(yyjson_get_str(type), "portable") == 0) {
    yyjson_val *runtime_mode = yyjson_obj_get(root, "runtimeMode");
    if (!yyjson_is_str(runtime_mode) ||
        strcmp(yyjson_get_str(runtime_mode), "in-place") != 0) {
      yyjson_doc_free(document);
      fprintf(stderr,
              "muon-launcher: portable muon-install.json runtimeMode must be in-place.\n");
      return -1;
    }
    config->is_portable = 1;
    yyjson_doc_free(document);
    return 0;
  }
  if (strcmp(yyjson_get_str(type), "appimage") == 0) {
    yyjson_val *runtime_mode = yyjson_obj_get(root, "runtimeMode");
    if (!yyjson_is_str(runtime_mode) ||
        strcmp(yyjson_get_str(runtime_mode), "user") != 0) {
      yyjson_doc_free(document);
      fprintf(stderr, "muon-launcher: AppImage runtimeMode must be user.\n");
      return -1;
    }
    config->is_appimage = 1;
    const char *original = getenv("APPIMAGE");
    // A manually extracted AppDir has no original AppImage to register.
    if (original != NULL && original[0] != '\0') {
      if (original[0] == '/') config->launcher_path = realpath(original, NULL);
      if (config->launcher_path == NULL) {
        yyjson_doc_free(document);
        fprintf(stderr, "muon-launcher: cannot resolve the original AppImage.\n");
        return -1;
      }
    }
    yyjson_doc_free(document);
    return 0;
  }
  if (strcmp(yyjson_get_str(type), "deb") != 0) {
    yyjson_doc_free(document);
    return 0;
  }
  yyjson_val *launcher_path = yyjson_obj_get(root, "launcherPath");
  if (!yyjson_is_str(launcher_path) || yyjson_get_str(launcher_path)[0] == '\0') {
    yyjson_doc_free(document);
    fprintf(stderr,
            "muon-launcher: muon-install.json launcherPath must be a string.\n");
    return -1;
  }
  config->launcher_path = duplicate_string(yyjson_get_str(launcher_path));
  config->is_deb = config->launcher_path != NULL ? 1 : 0;
  yyjson_val *runtime_mode = yyjson_obj_get(root, "runtimeMode");
  if (runtime_mode != NULL) {
    if (!yyjson_is_str(runtime_mode)) {
      yyjson_doc_free(document);
      fprintf(stderr,
              "muon-launcher: muon-install.json runtimeMode must be a string.\n");
      return -1;
    }
    const char *runtime_mode_string = yyjson_get_str(runtime_mode);
    if (strcmp(runtime_mode_string, "system-setuid") == 0) {
      config->is_system_setuid = 1;
      if (read_required_non_empty_string_field(root, "systemRuntimePath",
                                               &config->system_runtime_path) !=
              0 ||
          read_required_non_empty_string_field(root, "privilegedPreparePath",
                                               &config->privileged_prepare_path) !=
              0 ||
          !install_config_path_is_absolute(config->system_runtime_path) ||
          !install_config_path_is_absolute(config->privileged_prepare_path)) {
        yyjson_doc_free(document);
        fprintf(stderr,
                "muon-launcher: invalid system-setuid muon-install.json.\n");
        return -1;
      }
    } else if (strcmp(runtime_mode_string, "user") != 0 &&
               strcmp(runtime_mode_string, "disabled") != 0) {
      yyjson_doc_free(document);
      fprintf(stderr,
              "muon-launcher: unsupported muon-install.json runtimeMode.\n");
      return -1;
    }
  }
  yyjson_doc_free(document);
  return config->launcher_path == NULL ||
                 (config->is_system_setuid &&
                  (config->system_runtime_path == NULL ||
                   config->privileged_prepare_path == NULL))
             ? -1
             : 0;
}

static int desktop_entry_is_muon_managed(const char *path) {
  if (!muon_path_exists(path)) {
    return 0;
  }
  char *content = muon_read_text_file(path);
  if (content == NULL) {
    return -1;
  }
  const int managed = strstr(content, "X-muon-Managed=true") != NULL;
  free(content);
  return managed;
}

static char *create_user_notification_path(const char *desktop_id,
                                           const char *directory,
                                           const char *suffix) {
  char *data_home = get_default_data_home();
  const size_t size = strlen(desktop_id) + strlen(suffix) + 1;
  char *name = (char *)malloc(size);
  char *path = NULL;
  if (data_home != NULL && name != NULL) {
    snprintf(name, size, "%s%s", desktop_id, suffix);
    path = muon_path_join3(data_home, directory, name);
  }
  free(data_home);
  free(name);
  return path;
}

// Ownership keys are compared in their expected group, using the same escaping
// as the writer. A key in another group cannot authorize removal.
static int entry_has_value(const char *content, const char *group,
                            const char *key, const char *value) {
  char *escaped = escape_desktop_string(value);
  if (escaped == NULL) return 0;
  const size_t group_length = strlen(group);
  const size_t key_length = strlen(key);
  const size_t value_length = strlen(escaped);
  int in_group = 0;
  int found = 0;
  for (const char *line = content; *line != '\0';) {
    const char *end = strchr(line, '\n');
    const size_t length = end == NULL ? strlen(line) : (size_t)(end - line);
    if (*line == '[') {
      in_group = length == group_length + 2 &&
                 strncmp(line + 1, group, group_length) == 0 &&
                 line[length - 1] == ']';
    } else if (in_group && length >= key_length + 1 &&
               strncmp(line, key, key_length) == 0 && line[key_length] == '=') {
      found = length == key_length + value_length + 1 &&
              strncmp(line + key_length + 1, escaped, value_length) == 0;
    }
    if (end == NULL) break;
    line = end + 1;
  }
  free(escaped);
  return found;
}

static char *create_notification_service_content(const char *desktop_id,
                                                  const char *app_id,
                                                  const char *launcher_path) {
  char *quoted = quote_exec_argument(launcher_path, 0);
  MuonLauncherStringBuilder builder;
  string_builder_init(&builder);
  const int failed = quoted == NULL ||
      string_builder_append(&builder, "[D-BUS Service]\n") != 0 ||
      append_desktop_entry_key_value(&builder, "Name", desktop_id) != 0 ||
      string_builder_append(&builder, "Exec=") != 0 ||
      string_builder_append(&builder, quoted) != 0 ||
      string_builder_append(&builder, " --muon-notification-activation\n") != 0 ||
      append_desktop_entry_key_value(&builder, "X-muon-AppId", app_id) != 0;
  free(quoted);
  if (failed) {
    string_builder_free(&builder);
    return NULL;
  }
  return string_builder_take(&builder);
}

static int owns_linux_notification_registration(const char *desktop_id,
                                                 const char *app_id,
                                                 const char *launcher_path) {
  char *desktop_path = create_user_desktop_entry_path(desktop_id);
  char *service_path = create_user_notification_path(desktop_id, "dbus-1/services", ".service");
  char *desktop = desktop_path == NULL || !muon_path_exists(desktop_path)
                      ? NULL : muon_read_text_file(desktop_path);
  char *service = service_path == NULL || !muon_path_exists(service_path)
                      ? NULL : muon_read_text_file(service_path);
  char *expected_service = create_notification_service_content(desktop_id, app_id, launcher_path);
  const int owned = desktop != NULL && service != NULL && expected_service != NULL &&
      entry_has_value(desktop, "Desktop Entry", "X-muon-Managed", "true") &&
      entry_has_value(desktop, "Desktop Entry", "X-muon-AppId", app_id) &&
      entry_has_value(desktop, "Desktop Entry", "X-muon-Launcher", launcher_path) &&
      strcmp(service, expected_service) == 0;
  free(desktop_path);
  free(service_path);
  free(desktop);
  free(service);
  free(expected_service);
  return owned;
}

static int refresh_user_icon_cache(void) {
  char *data_home = get_default_data_home();
  char *theme = data_home == NULL ? NULL : muon_path_join(data_home, "icons/hicolor");
  free(data_home);
  if (theme == NULL) return -1;
  const pid_t child = fork();
  if (child == 0) {
    execlp("gtk-update-icon-cache", "gtk-update-icon-cache",
           "--force", "--ignore-theme-index", theme, (char *)NULL);
    // The icon files remain usable without GTK's optional cache utility.
    // Keep actual execution failures distinct from an absent installation.
    if (errno == ENOENT) _exit(0);
    perror("gtk-update-icon-cache");
    _exit(1);
  }
  free(theme);
  if (child < 0) return -1;
  int status = 0;
  while (waitpid(child, &status, 0) < 0) {
    if (errno != EINTR) return -1;
  }
  return WIFEXITED(status) && WEXITSTATUS(status) == 0 ? 0 : -1;
}

static int remove_linux_notification_registration(const char *desktop_id,
                                                   const char *app_id,
                                                   const char *launcher_path) {
  // Check again after maintenance: a concurrent relocated launch may now own
  // these names. Never remove that registration.
  if (!owns_linux_notification_registration(desktop_id, app_id, launcher_path))
    return -1;
  char *desktop = create_user_desktop_entry_path(desktop_id);
  char *service = create_user_notification_path(desktop_id, "dbus-1/services", ".service");
  char *icon = create_user_notification_path(desktop_id, "icons/hicolor/256x256/apps", ".png");
  const int result = desktop == NULL || service == NULL || icon == NULL ||
      unlink(service) != 0 || unlink(desktop) != 0 ||
      (unlink(icon) != 0 && errno != ENOENT) ? -1 : refresh_user_icon_cache();
  free(desktop);
  free(service);
  free(icon);
  return result;
}

static int register_linux_notifications(const char *runtime_dir,
                                         const char *launcher_path,
                                         const char *app_id,
                                         const MuonDesktopConfig *desktop) {
  char *desktop_path = create_user_desktop_entry_path(desktop->desktop_id);
  char *service_path = create_user_notification_path(desktop->desktop_id, "dbus-1/services", ".service");
  char *icon_path = create_user_notification_path(desktop->desktop_id, "icons/hicolor/256x256/apps", ".png");
  char *source_icon = muon_path_join(runtime_dir, desktop->icon_file_name);
  char *service = create_notification_service_content(desktop->desktop_id, app_id, launcher_path);
  const int service_exists = service_path != NULL && muon_path_exists(service_path);
  char *existing = !service_exists
                       ? NULL : muon_read_text_file(service_path);
  int result = -1;
  if (desktop_path != NULL && service_path != NULL && icon_path != NULL &&
      source_icon != NULL && service != NULL &&
      (!service_exists || (existing != NULL &&
       entry_has_value(existing, "D-BUS Service", "X-muon-AppId", app_id)))) {
    result = muon_copy_file(source_icon, icon_path, 0644) != 0 ||
        muon_write_text_file(service_path, service) != 0 ||
        write_desktop_entry(desktop_path, desktop, launcher_path, launcher_path,
                             desktop->desktop_id, app_id) != 0 ||
        refresh_user_icon_cache() != 0 ? -1 : 0;
  }
  free(desktop_path);
  free(service_path);
  free(icon_path);
  free(source_icon);
  free(service);
  free(existing);
  return result;
}

static int update_linux_desktop_entry(const char *runtime_dir,
                                      const char *launcher_path,
                                      const char *app_id) {
  MuonDesktopConfig desktop;
  const int desktop_result = read_desktop_config(runtime_dir, app_id, &desktop);
  if (desktop_result != 0) {
    return desktop_result < 0 ? -1 : 0;
  }

  MuonInstallConfig install;
  if (read_install_config(runtime_dir, &install) != 0) {
    desktop_config_free(&desktop);
    return -1;
  }

  char *desktop_path = create_user_desktop_entry_path(desktop.desktop_id);
  char *service_path = create_user_notification_path(desktop.desktop_id, "dbus-1/services", ".service");
  int result = 0;
  if (desktop_path == NULL) {
    result = -1;
  } else if (!desktop.notifications_enabled && service_path != NULL &&
             muon_path_exists(service_path)) {
    // A disabled build at another location must not replace the current
    // notification registration. Its owner performs maintenance explicitly.
    result = 0;
  } else if (desktop.notifications_enabled &&
             (!install.is_deb || desktop_entry_is_muon_managed(desktop_path) > 0)) {
    result = register_linux_notifications(runtime_dir,
        install.is_appimage && install.launcher_path != NULL
            ? install.launcher_path : launcher_path, app_id, &desktop);
  } else if (install.is_deb) {
    const int managed = desktop_entry_is_muon_managed(desktop_path);
    if (managed < 0) {
      result = -1;
    } else if (managed) {
      result = write_desktop_entry(desktop_path, &desktop, install.launcher_path,
                                   install.launcher_path, desktop.desktop_id, app_id);
    }
  } else {
    const char *launcher_name = file_name_from_path(launcher_path);
    char *runtime_launcher_path = install.is_appimage && install.launcher_path != NULL
                                      ? duplicate_string(install.launcher_path)
                                      : muon_path_join(runtime_dir, launcher_name);
    char *icon_path = runtime_launcher_path == NULL
                          ? NULL
                          : muon_path_join(runtime_dir, desktop.icon_file_name);
    if (runtime_launcher_path == NULL || icon_path == NULL) {
      result = -1;
    } else {
      result = write_desktop_entry(desktop_path, &desktop, runtime_launcher_path,
                                   runtime_launcher_path, icon_path, app_id);
    }
    free(runtime_launcher_path);
    free(icon_path);
  }

  free(desktop_path);
  free(service_path);
  install_config_free(&install);
  desktop_config_free(&desktop);
  return result;
}
#else
typedef struct {
  int is_deb;
  int is_appimage;
  int is_portable;
  int is_system_setuid;
  char *launcher_path;
  char *system_runtime_path;
  char *privileged_prepare_path;
} MuonInstallConfig;

static void install_config_init(MuonInstallConfig *config) {
  memset(config, 0, sizeof(*config));
}

static void install_config_free(MuonInstallConfig *config) {
  install_config_init(config);
}

static int read_install_config(const char *runtime_dir,
                               MuonInstallConfig *config) {
  install_config_init(config);
  char *path = muon_path_join(runtime_dir, MUON_INSTALL_CONFIG_FILE_NAME);
  if (path == NULL) {
    return -1;
  }
  if (!muon_path_exists(path)) {
    free(path);
    return 0;
  }
  yyjson_doc *document = muon_json_read_file(path);
  free(path);
  if (document == NULL) {
    return -1;
  }
  yyjson_val *root = yyjson_doc_get_root(document);
  yyjson_val *type = yyjson_is_obj(root) ? yyjson_obj_get(root, "type") : NULL;
  if (!yyjson_is_str(type)) {
    yyjson_doc_free(document);
    fprintf(stderr, "muon-launcher: muon-install.json type must be a string.\n");
    return -1;
  }
  if (strcmp(yyjson_get_str(type), "portable") == 0) {
    yyjson_val *runtime_mode = yyjson_obj_get(root, "runtimeMode");
    if (!yyjson_is_str(runtime_mode) ||
        strcmp(yyjson_get_str(runtime_mode), "in-place") != 0) {
      yyjson_doc_free(document);
      fprintf(stderr,
              "muon-launcher: portable muon-install.json runtimeMode must be in-place.\n");
      return -1;
    }
    config->is_portable = 1;
  }
  yyjson_doc_free(document);
  return 0;
}

static int update_linux_desktop_entry(const char *runtime_dir,
                                      const char *launcher_path,
                                      const char *app_id) {
  (void)runtime_dir;
  (void)launcher_path;
  (void)app_id;
  return 0;
}
#endif

static int should_prepare_staged_runtime(const char *source_runtime_dir,
                                         const char *runtime_dir) {
  return strcmp(source_runtime_dir, runtime_dir) != 0;
}

#ifndef _WIN32
static int validate_privileged_prepare_path(const char *path) {
  struct stat entry;
  if (stat(path, &entry) != 0) {
    perror(path);
    return -1;
  }
  if (!S_ISREG(entry.st_mode) || entry.st_uid != 0 ||
      (entry.st_mode & S_ISUID) == 0 || (entry.st_mode & 0111) == 0) {
    fprintf(stderr,
            "muon-launcher: privileged prepare helper must be root-owned and setuid executable: %s\n",
            path);
    return -1;
  }
  return 0;
}

static int run_privileged_prepare_helper(const char *path) {
  if (validate_privileged_prepare_path(path) != 0) {
    return 1;
  }
  const pid_t child = fork();
  if (child < 0) {
    perror("fork");
    return 1;
  }
  if (child == 0) {
    char *const helper_argv[] = {(char *)path, NULL};
    execv(path, helper_argv);
    const int error_code = errno;
    perror(path);
    _exit(error_code == ENOENT ? 127 : 126);
  }
  int status = 0;
  while (waitpid(child, &status, 0) < 0) {
    if (errno != EINTR) {
      perror("waitpid");
      return 1;
    }
  }
  if (WIFEXITED(status)) {
    const int code = WEXITSTATUS(status);
    if (code != 0) {
      fprintf(stderr, "muon-launcher: privileged prepare helper failed: %d\n",
              code);
    }
    return code;
  }
  if (WIFSIGNALED(status)) {
    const int code = 128 + WTERMSIG(status);
    fprintf(stderr, "muon-launcher: privileged prepare helper signaled: %d\n",
            code);
    return code;
  }
  return 1;
}
#endif

static char **create_core_argv(const char *core_path, int argc, char **argv) {
  char **core_argv = (char **)calloc((size_t)argc + 1, sizeof(char *));
  if (core_argv == NULL) {
    return NULL;
  }
  core_argv[0] = (char *)core_path;
  for (int index = 1; index < argc; index += 1) {
    core_argv[index] = argv[index];
  }
  core_argv[argc] = NULL;
  return core_argv;
}

#ifdef _WIN32
static int resolve_runtime_working_directory(const char *runtime_dir,
                                             muon_windows_path *directory) {
  DWORD error = muon_windows_path_normalize_utf8(runtime_dir, strlen(runtime_dir), directory);
  if (error != ERROR_SUCCESS) {
    fprintf(stderr, "muon-launcher: invalid runtime working directory (Windows error %lu): %s\n",
            error, runtime_dir);
    return -1;
  }
  if (directory->length >= MAX_PATH) {
    fprintf(stderr, "muon-launcher: runtime working directory requires a short Windows path "
                    "(under 260 UTF-16 code units): %s\n", runtime_dir);
    muon_windows_path_destroy(directory);
    return -1;
  }
  return 0;
}
#endif

static int launch_core(const char *runtime_dir, const char *core_path,
                       const char *app_id, const char *launcher_path,
                       const char *appimage_path,
                       int enable_cef_sandbox, int argc,
                       char **argv, MuonUpdate *update) {
  char **core_argv = create_core_argv(core_path, argc, argv);
  if (core_argv == NULL) {
    fprintf(stderr, "muon-launcher: failed to allocate arguments.\n");
    return 1;
  }
#ifdef _WIN32
  (void)appimage_path;
  muon_windows_path directory = {0};
  if (resolve_runtime_working_directory(runtime_dir, &directory) != 0) {
    free(core_argv);
    return 1;
  }
  wchar_t *wide_app_id = muon_wide_from_utf8(app_id);
  if (wide_app_id == NULL || !SetEnvironmentVariableW(L"MUON_LAUNCHER_APP_ID", wide_app_id)) {
    fprintf(stderr, "muon-launcher: failed to set %s.\n",
            MUON_LAUNCHER_APP_ID_ENVIRONMENT);
    free(wide_app_id);
    muon_windows_path_destroy(&directory);
    free(core_argv);
    return 1;
  }
  free(wide_app_id);
  wchar_t *wide_launcher_path = muon_wide_from_utf8(launcher_path);
  if (wide_launcher_path == NULL ||
      !SetEnvironmentVariableW(L"MUON_LAUNCHER_PATH", wide_launcher_path)) {
    fprintf(stderr, "muon-launcher: failed to set %s.\n",
            MUON_LAUNCHER_PATH_ENVIRONMENT);
    free(wide_launcher_path);
    muon_windows_path_destroy(&directory);
    free(core_argv);
    return 1;
  }
  free(wide_launcher_path);
  if (!SetEnvironmentVariableW(L"MUON_CEF_SANDBOX", enable_cef_sandbox ? L"1" : NULL)) {
    fprintf(stderr, "muon-launcher: failed to set %s.\n",
            MUON_CEF_SANDBOX_ENVIRONMENT);
    muon_windows_path_destroy(&directory);
    free(core_argv);
    return 1;
  }
  HANDLE process = muon_update_connect(update) ? NULL :
      muon_start_windows_process(core_argv, directory.value);
  muon_windows_path_destroy(&directory);
  free(core_argv);
  if (process == NULL) {
    fprintf(stderr, "muon-launcher: failed to start core (Windows error %lu): %s\n",
            GetLastError(), core_path);
    return 127;
  }
  muon_update_serve(update);
  DWORD status = 1;
  BOOL finished = WaitForSingleObject(process, INFINITE) == WAIT_OBJECT_0 &&
      GetExitCodeProcess(process, &status);
  DWORD error = finished ? ERROR_SUCCESS : GetLastError();
  CloseHandle(process);
  if (!finished) {
    fprintf(stderr, "muon-launcher: failed to wait for core (Windows error %lu).\n", error);
    return 1;
  }
  return (int)status;
#else
  if (muon_update_connect(update)) {
    free(core_argv);
    return 1;
  }
  const pid_t child = fork();
  if (child < 0) {
    perror("fork");
    free(core_argv);
    return 1;
  }
  if (child == 0) {
    if (chdir(runtime_dir)) {
      perror(runtime_dir);
      _exit(1);
    }
    if (appimage_path == NULL) {
      unsetenv(MUON_LAUNCHER_APPIMAGE_ENVIRONMENT);
    } else if (setenv(MUON_LAUNCHER_APPIMAGE_ENVIRONMENT, appimage_path, 1) != 0) {
      perror(MUON_LAUNCHER_APPIMAGE_ENVIRONMENT);
      _exit(1);
    }
    if (setenv(MUON_LAUNCHER_PATH_ENVIRONMENT, launcher_path, 1) != 0) {
      perror(MUON_LAUNCHER_PATH_ENVIRONMENT);
      _exit(1);
    }
    if (setenv(MUON_LAUNCHER_APP_ID_ENVIRONMENT, app_id, 1) != 0) {
      perror("setenv");
      _exit(1);
    }
    if (enable_cef_sandbox) {
      if (setenv(MUON_CEF_SANDBOX_ENVIRONMENT, "1", 1) != 0) {
        perror("setenv");
        _exit(1);
      }
    } else {
      unsetenv(MUON_CEF_SANDBOX_ENVIRONMENT);
    }
    execv(core_path, core_argv);
    const int error_code = errno;
    perror(core_path);
    _exit(error_code == ENOENT ? 127 : 126);
  }

  free(core_argv);
  muon_update_serve(update);
  int status = 0;
  while (waitpid(child, &status, 0) < 0) {
    if (errno != EINTR) {
      perror("waitpid");
      return 1;
    }
  }
  if (WIFEXITED(status)) {
    return WEXITSTATUS(status);
  }
  if (WIFSIGNALED(status)) {
    return 128 + WTERMSIG(status);
  }
  return 1;
#endif
}

static void on_prepare_progress(const MuonPrepareProgress *progress,
                                void *user_data) {
  muon_launcher_progress_update((MuonLauncherProgress *)user_data, progress);
}

static int run_launcher(int argc, char **argv) {
#ifdef _WIN32
  if (argc == 3 && !strcmp(argv[1], "--muon-cef-worker"))
    return muon_update_worker(argv[2]);
#endif
  static const char insecure_localhost_switch[] =
      "--allow-insecure-localhost";
  for (int index = 1; index < argc; index += 1) {
    const char *argument = argv[index];
    const size_t switch_length = strlen(insecure_localhost_switch);
    if (strcmp(argument, insecure_localhost_switch) == 0 ||
        (strncmp(argument, insecure_localhost_switch, switch_length) == 0 &&
         argument[switch_length] == '=')) {
      fprintf(stderr,
              "muon-launcher: --allow-insecure-localhost is not supported.\n");
      return 1;
    }
  }

  char *launcher_path = get_launcher_path(argv[0]);
  char *source_runtime_dir =
      launcher_path == NULL ? NULL : muon_parent_directory(launcher_path);
  char *app_id = launcher_path == NULL ? NULL : resolve_app_id(launcher_path);
#ifdef _WIN32
  for (int index = 1; index < argc; index += 1) {
    if (strcmp(argv[index], "--muon-notification-clear-history") != 0) continue;
    char *clsid = NULL;
    int result = 1;
    if (argc == 2 && launcher_path != NULL && app_id != NULL &&
        muon_launcher_get_embedded_notification_clsid(&clsid) == 0 && clsid != NULL) {
      result = muon_notification_clear_history(app_id, launcher_path, clsid);
    } else {
      fprintf(stderr, "muon-launcher: invalid notification maintenance configuration.\n");
    }
    free(clsid);
    free(launcher_path);
    free(source_runtime_dir);
    free(app_id);
    return result;
  }
#endif
  MuonInstallConfig install;
  install_config_init(&install);
  if (source_runtime_dir != NULL && read_install_config(source_runtime_dir, &install) != 0) {
    fprintf(stderr, "muon-launcher: failed to read install metadata.\n");
    free(launcher_path);
    free(source_runtime_dir);
    free(app_id);
    install_config_free(&install);
    return 1;
  }
  char *runtime_dir = NULL;
  if (install.is_system_setuid) {
    runtime_dir = duplicate_string(install.system_runtime_path);
  } else if (install.is_portable) {
    runtime_dir = duplicate_string(source_runtime_dir);
  } else {
    runtime_dir =
        app_id == NULL ? NULL : create_state_runtime_dir(app_id, get_default_target());
  }
  char *core_path = runtime_dir == NULL
                        ? NULL
                        : muon_path_join(runtime_dir, get_core_executable_name());
  if (launcher_path == NULL || source_runtime_dir == NULL || app_id == NULL ||
      runtime_dir == NULL || core_path == NULL) {
    fprintf(stderr, "muon-launcher: failed to resolve runtime directory.\n");
    free(launcher_path);
    free(source_runtime_dir);
    free(app_id);
    free(runtime_dir);
    free(core_path);
    install_config_free(&install);
    return 1;
  }
  char *cache_dir = NULL;
  MuonUpdate *update = NULL;
#ifndef _WIN32
  int system_lease = -1;
#endif
  int retry = 0;
  int exit_code = 1;
#ifdef _WIN32
  // Validate before preparing a runtime which Windows cannot use as a cwd.
  muon_windows_path directory = {0};
  if (resolve_runtime_working_directory(runtime_dir, &directory) != 0) goto done;
  muon_windows_path_destroy(&directory);
#endif
  if (muon_get_environment("MUON_CACHE_DIR", &cache_dir) != 0) {
    fprintf(stderr, "muon-launcher: failed to read cache environment.\n");
    goto done;
  }
  do {
    muon_update_close(update);
    update = NULL;
    if (!install.is_system_setuid && muon_launcher_is_deployed()) {
      update = muon_update_open(runtime_dir, cache_dir, app_id, install.is_portable);
      if (!update) {
        fprintf(stderr, "muon-launcher: failed to initialize CEF update state.\n");
        goto done;
      }
    }
    if (install.is_system_setuid) {
#ifdef _WIN32
      fprintf(stderr, "muon-launcher: system-setuid runtime is unsupported on Windows.\n");
      free(cache_dir);
      free(launcher_path);
      free(source_runtime_dir);
      free(app_id);
      free(runtime_dir);
      free(core_path);
      install_config_free(&install);
      return 1;
#else
      if (system_lease >= 0) close(system_lease);
      system_lease = -1;
      if (run_privileged_prepare_helper(install.privileged_prepare_path) != 0) {
        exit_code = 1;
        goto done;
      }
      char *parent = muon_parent_directory(runtime_dir);
      char *lease = parent ? muon_path_join3(parent, "cef-update", "in-use") : NULL;
      if (lease) system_lease = open(lease, O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
      free(lease);
      free(parent);
      if (system_lease < 0 || flock(system_lease, LOCK_SH) != 0) {
        fprintf(stderr, "muon-launcher: cannot lock system runtime.\n");
        exit_code = 1;
        goto done;
      }
#endif
    } else if (install.is_portable) {
      MuonLauncherProgress progress;
      muon_launcher_progress_init(&progress);
      const int has_progress = muon_launcher_progress_is_available(&progress);
      if (muon_prepare_in_place_with_progress(
              source_runtime_dir, get_default_target(), cache_dir, 0,
              has_progress, muon_update_in_use(update),
              has_progress ? on_prepare_progress : NULL,
              has_progress ? &progress : NULL) != 0) {
        if (has_progress) {
          muon_launcher_progress_fail(&progress);
        }
        muon_launcher_progress_dispose(&progress);
        free(cache_dir);
        free(launcher_path);
        free(source_runtime_dir);
        free(app_id);
        free(runtime_dir);
        free(core_path);
        install_config_free(&install);
        return 1;
      }
      muon_launcher_progress_dispose(&progress);
    } else if (should_prepare_staged_runtime(source_runtime_dir, runtime_dir)) {
      MuonLauncherProgress progress;
      muon_launcher_progress_init(&progress);
      const int has_progress = muon_launcher_progress_is_available(&progress);
      if (muon_prepare_staged_with_progress(
              source_runtime_dir, runtime_dir, get_default_target(), cache_dir, 0,
              has_progress, muon_update_in_use(update),
              has_progress ? on_prepare_progress : NULL,
              has_progress ? &progress : NULL) != 0) {
        if (has_progress) {
          muon_launcher_progress_fail(&progress);
        }
        muon_launcher_progress_dispose(&progress);
        free(cache_dir);
        free(launcher_path);
        free(source_runtime_dir);
        free(app_id);
        free(runtime_dir);
        free(core_path);
        return 1;
      }
      muon_launcher_progress_dispose(&progress);
    }
#ifndef _WIN32
    const char *registration_launcher =
        install.is_appimage && install.launcher_path != NULL
            ? install.launcher_path : launcher_path;
    const int clear_history = argc >= 2 &&
        strcmp(argv[1], "--muon-notification-clear-history") == 0;
    const int unregister_notifications = argc >= 2 &&
        strcmp(argv[1], "--muon-notification-unregister") == 0;
    MuonDesktopConfig desktop;
    const int desktop_result = read_desktop_config(runtime_dir, app_id, &desktop);
    if (clear_history || unregister_notifications) {
      if (argc != 2 || desktop_result != 0 ||
          (unregister_notifications &&
           !owns_linux_notification_registration(desktop.desktop_id, app_id,
                                                   registration_launcher))) {
        fprintf(stderr, "muon-launcher: notification registration is unavailable or belongs to another launcher.\n");
        if (desktop_result == 0) desktop_config_free(&desktop);
        exit_code = 1;
        break;
      }
      char *maintenance_argv[] = {argv[0], "--muon-notification-clear-history", NULL};
      exit_code = launch_core(runtime_dir, core_path, app_id,
          registration_launcher, install.is_appimage ? install.launcher_path : NULL,
          install.is_system_setuid, 2, maintenance_argv, NULL);
      if (exit_code == 0 && unregister_notifications &&
          remove_linux_notification_registration(desktop.desktop_id, app_id,
                                                   registration_launcher) != 0)
        exit_code = 1;
      desktop_config_free(&desktop);
      break;
    }
    if (desktop_result == 0) {
      if (!desktop.notifications_enabled &&
          owns_linux_notification_registration(desktop.desktop_id, app_id,
                                                 registration_launcher)) {
        char *maintenance_argv[] = {argv[0], "--muon-notification-clear-history", NULL};
        exit_code = launch_core(runtime_dir, core_path, app_id,
            registration_launcher, install.is_appimage ? install.launcher_path : NULL,
            install.is_system_setuid, 2, maintenance_argv, NULL);
        if (exit_code == 0 &&
            remove_linux_notification_registration(desktop.desktop_id, app_id,
                                                     registration_launcher) != 0)
          exit_code = 1;
        if (exit_code != 0) {
          desktop_config_free(&desktop);
          break;
        }
      }
      desktop_config_free(&desktop);
    }
#endif
    if (update_linux_desktop_entry(runtime_dir, launcher_path, app_id) != 0) {
      fprintf(stderr, "muon-launcher: failed to update desktop entry.\n");
    }
    if (update && muon_update_begin(update, !retry)) {
      fprintf(stderr, "muon-launcher: failed to prepare CEF update.\n");
      exit_code = 1;
      break;
    }
    exit_code = launch_core(runtime_dir, core_path, app_id,
                            install.is_appimage && install.launcher_path != NULL
            ? install.launcher_path : launcher_path,
                            install.is_appimage ? install.launcher_path : NULL,
                            install.is_system_setuid, argc, argv, update);
    retry = muon_update_finish(update, exit_code);
    if (retry < 0) {
      fprintf(stderr, "muon-launcher: failed to restore previous CEF.\n");
      exit_code = 1;
      break;
    }
  } while (retry || exit_code == MUON_RECYCLE_EXIT_CODE);
done:
#ifndef _WIN32
  if (system_lease >= 0) close(system_lease);
#endif
  muon_update_close(update);
  free(cache_dir);
  free(launcher_path);
  free(source_runtime_dir);
  free(app_id);
  free(runtime_dir);
  free(core_path);
  install_config_free(&install);
  return exit_code;
}

#ifdef _WIN32
int wmain(int argc, wchar_t **argv) {
  return muon_windows_main(argc, argv, run_launcher);
}
#else
int main(int argc, char **argv) {
  return run_launcher(argc, argv);
}
#endif
