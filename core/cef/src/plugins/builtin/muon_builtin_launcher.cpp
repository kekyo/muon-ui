/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "plugins/builtin/muon_builtin_launcher.h"

#include "config/muon_paths.h"
#include "muon_string_helpers.h"
#include "plugins/builtin/muon_builtin_completion.h"
#include "yyjson.h"
#include "muon_service_renderer_generated.h"
#include "plugins/builtin/muon_update_channel.h"
#include "plugins/builtin/muon_builtin_environments.h"
#include "plugins/muon_plugin_policy.h"

#include <chrono>
#include <cctype>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <sstream>
#include <string>
#include <string_view>

namespace muon_internal {

static const muon_type_descriptor type_void = {
    MUON_TYPE_VOID,
    nullptr,
};

static const muon_type_descriptor type_string = {
    MUON_TYPE_STRING,
    nullptr,
};

static const muon_type_descriptor settings_args[] = {
    type_string, type_string,
};

static constexpr auto kLauncherConfigFileName = "muon-launcher.ini";
static constexpr auto kDefaultCatalogRefreshIntervalSeconds =
    uint64_t{604800};

static std::string g_default_mode = "auto";
static std::shared_ptr<MuonPluginPolicy> g_policy;
static std::map<std::string, std::shared_ptr<MuonPluginPolicy>> g_capabilities;

struct LauncherSettings {
  std::string mode = g_default_mode;
  bool has_mode = false;
  std::string cef_version_policy = "tested";
  bool has_cef_version_policy = false;
  std::string cef_exact_version;
  bool has_cef_exact_version = false;
  uint64_t catalog_refresh_interval_seconds =
      kDefaultCatalogRefreshIntervalSeconds;
  uint64_t cef_last_catalog_update_unix = 0;
  uint64_t node_last_catalog_update_unix = 0;
  bool update_requested = false;
  uint64_t update_requested_at_unix = 0;
};

enum class JsonPatchFieldState {
  Absent,
  Null,
  Value,
};

static std::string g_default_version_policy = "tested";

static uint64_t CurrentTimeSeconds();

static bool IsValidPolicy(std::string_view value) {
  return value == "tested" || value == "same-major-latest" ||
         value == "compat-latest" || value == "exact";
}

static std::string GetDefaultVersionPolicy() {
  return IsValidPolicy(g_default_version_policy) ? g_default_version_policy
                                                 : "tested";
}

static bool ParseUint64(const std::string& value, uint64_t* result) {
  if (value.empty()) {
    return false;
  }
  auto parsed = uint64_t{0};
  for (const auto character : value) {
    if (!std::isdigit(static_cast<unsigned char>(character))) {
      return false;
    }
    const auto digit = static_cast<uint64_t>(character - '0');
    if (parsed > (UINT64_MAX - digit) / 10U) {
      return false;
    }
    parsed = parsed * 10U + digit;
  }
  *result = parsed;
  return true;
}

static bool ParseBool(const std::string& value, bool* result) {
  if (value == "true" || value == "1") {
    *result = true;
    return true;
  }
  if (value == "false" || value == "0") {
    *result = false;
    return true;
  }
  return false;
}

static int Automation(const std::string& mode) {
  return mode == "manual" ? 0 : mode == "check-only" ? 1 :
         mode == "prepare-only" ? 2 : mode == "auto" ? 3 : -1;
}

static int AllowedOperations(const char* capability) {
  const auto scoped = capability && *capability;
  const auto found = g_capabilities.find(capability ? capability : "");
  int result = 0;
  int bit = 1;
  for (const auto* path : {"muon.launcher.checkCefUpdate", "muon.launcher.prepareCefUpdate",
                           "muon.launcher.scheduleCefUpdate"}) {
    if (g_policy && g_policy->IsAllowedFunctionPath(path) &&
        (!scoped || (found != g_capabilities.end() && found->second->IsAllowedFunctionPath(path))))
      result |= bit;
    bit <<= 1;
  }
  return result;
}

static bool ValidateSettings(const LauncherSettings& settings,
                             std::string* error_message) {
  if (Automation(settings.mode) < 0) {
    *error_message = "Invalid CEF update mode";
    return false;
  }
  if (!IsValidPolicy(settings.cef_version_policy)) {
    *error_message = "Invalid CEF version policy";
    return false;
  }
  if (settings.cef_version_policy == "exact" &&
      settings.cef_exact_version.empty()) {
    *error_message = "cefExactVersion is required for exact CEF policy";
    return false;
  }
  error_message->clear();
  return true;
}

static std::filesystem::path GetLauncherConfigPath() {
  return GetMuonExecutableDirectory() / kLauncherConfigFileName;
}

static bool ApplyEntry(LauncherSettings* settings,
                       const std::string& section,
                       const std::string& key,
                       const std::string& value,
                       std::string* error_message) {
  if (section == "cef" && key == "updateMode") {
    settings->mode = value;
    settings->has_mode = true;
    return true;
  }
  if (section == "cef" && key == "versionPolicy") {
    if (!IsValidPolicy(value)) {
      *error_message = "Invalid CEF version policy";
      return false;
    }
    settings->cef_version_policy = value;
    settings->has_cef_version_policy = true;
    return true;
  }
  if (section == "cef" && key == "exactVersion") {
    settings->cef_exact_version = value;
    settings->has_cef_exact_version = true;
    return true;
  }
  if (section == "runtime" && key == "catalogRefreshIntervalSeconds") {
    if (!ParseUint64(value, &settings->catalog_refresh_interval_seconds)) {
      *error_message = "Invalid catalogRefreshIntervalSeconds";
      return false;
    }
    return true;
  }
  if (section == "cef" && key == "lastCatalogUpdateUnix") {
    if (!ParseUint64(value, &settings->cef_last_catalog_update_unix)) {
      *error_message = "Invalid lastCatalogUpdateUnix";
      return false;
    }
    return true;
  }
  if (section == "node" && key == "lastCatalogUpdateUnix") {
    if (!ParseUint64(value, &settings->node_last_catalog_update_unix)) {
      *error_message = "Invalid lastCatalogUpdateUnix";
      return false;
    }
    return true;
  }
  if (section == "update" && key == "requested") {
    if (!ParseBool(value, &settings->update_requested)) {
      *error_message = "Invalid requested";
      return false;
    }
    return true;
  }
  if (section == "update" && key == "requestedAtUnix") {
    if (!ParseUint64(value, &settings->update_requested_at_unix)) {
      *error_message = "Invalid requestedAtUnix";
      return false;
    }
    return true;
  }
  return true;
}

static bool ReadSettings(LauncherSettings* settings,
                         std::string* error_message) {
  *settings = LauncherSettings{};
  settings->cef_version_policy = GetDefaultVersionPolicy();
  const auto path = GetLauncherConfigPath();
  if (!std::filesystem::exists(path)) {
    return ValidateSettings(*settings, error_message);
  }
  std::ifstream input(path);
  if (!input) {
    *error_message = "Failed to read muon-launcher.ini";
    return false;
  }
  std::string section;
  std::string line;
  while (std::getline(input, line)) {
    auto entry = TrimAscii(line);
    if (entry.empty() || entry[0] == '#' || entry[0] == ';') {
      continue;
    }
    if (entry.front() == '[' && entry.back() == ']') {
      section = TrimAscii(std::string_view(entry).substr(1, entry.size() - 2));
      continue;
    }
    const auto equals = entry.find('=');
    if (equals == std::string::npos) {
      continue;
    }
    if (!ApplyEntry(settings, section,
                    TrimAscii(std::string_view(entry).substr(0, equals)),
                    TrimAscii(std::string_view(entry).substr(equals + 1)),
                    error_message)) {
      return false;
    }
  }
  return ValidateSettings(*settings, error_message);
}

static std::string CreateSettingsIni(const LauncherSettings& settings) {
  std::ostringstream output;
  output << "[runtime]\n";
  output << "catalogRefreshIntervalSeconds="
         << settings.catalog_refresh_interval_seconds << "\n\n";
  output << "[cef]\n";
  if (settings.has_mode) output << "updateMode=" << settings.mode << "\n";
  if (settings.has_cef_version_policy) {
    output << "versionPolicy=" << settings.cef_version_policy << "\n";
  }
  if (settings.has_cef_exact_version) {
    output << "exactVersion=" << settings.cef_exact_version << "\n";
  }
  output << "lastCatalogUpdateUnix=" << settings.cef_last_catalog_update_unix
         << "\n\n";
  output << "[node]\n";
  output << "lastCatalogUpdateUnix=" << settings.node_last_catalog_update_unix
         << "\n\n";
  output << "[update]\n";
  output << "requested=" << (settings.update_requested ? "true" : "false")
         << "\n";
  output << "requestedAtUnix=" << settings.update_requested_at_unix << "\n";
  return output.str();
}

static bool WriteSettings(const LauncherSettings& settings,
                          std::string* error_message) {
#if defined(__APPLE__)
  (void)settings;
  *error_message = "macOS bundles cannot be modified by the launcher";
  return false;
#else
  if (!ValidateSettings(settings, error_message)) {
    return false;
  }
  const auto path = GetLauncherConfigPath();
  const auto temporary_path =
      path.parent_path() /
      (path.filename().string() + ".tmp." +
       std::to_string(CurrentTimeSeconds()));
  std::ofstream output(temporary_path, std::ios::binary | std::ios::trunc);
  if (!output) {
    *error_message = "Failed to write muon-launcher.ini";
    return false;
  }
  output << CreateSettingsIni(settings);
  output.close();
  if (!output) {
    std::error_code remove_error;
    std::filesystem::remove(temporary_path, remove_error);
    *error_message = "Failed to write muon-launcher.ini";
    return false;
  }
  std::error_code error;
  std::filesystem::rename(temporary_path, path, error);
  if (error) {
    std::filesystem::remove(path, error);
    error.clear();
    std::filesystem::rename(temporary_path, path, error);
  }
  if (error) {
    std::error_code remove_error;
    std::filesystem::remove(temporary_path, remove_error);
    *error_message = "Failed to replace muon-launcher.ini";
    return false;
  }
  error_message->clear();
  return true;
#endif
}

static uint64_t CurrentTimeSeconds() {
  return static_cast<uint64_t>(
      std::chrono::duration_cast<std::chrono::seconds>(
          std::chrono::system_clock::now().time_since_epoch())
          .count());
}

static bool AddString(yyjson_mut_doc* document,
                      yyjson_mut_val* object,
                      const char* key,
                      const std::string& value) {
  return yyjson_mut_obj_add_strncpy(document, object, key, value.data(),
                                    value.size());
}

static bool CreateSettingsJson(const LauncherSettings& settings,
                               std::string* result,
                               std::string* error_message) {
  auto* document = yyjson_mut_doc_new(nullptr);
  auto* root = document == nullptr ? nullptr : yyjson_mut_obj(document);
  if (document == nullptr || root == nullptr) {
    yyjson_mut_doc_free(document);
    *error_message = "Failed to create launcher settings JSON";
    return false;
  }
  yyjson_mut_doc_set_root(document, root);
  if (!AddString(document, root, "cefUpdateMode", settings.mode) ||
      !AddString(document, root, "cefVersionPolicy",
                 settings.cef_version_policy) ||
      !AddString(document, root, "cefExactVersion",
                 settings.cef_exact_version) ||
      !yyjson_mut_obj_add_uint(document, root,
                               "catalogRefreshIntervalSeconds",
                               settings.catalog_refresh_interval_seconds)) {
    yyjson_mut_doc_free(document);
    *error_message = "Failed to build launcher settings JSON";
    return false;
  }
  size_t json_size = 0;
  auto* json = yyjson_mut_write(document, YYJSON_WRITE_NOFLAG, &json_size);
  yyjson_mut_doc_free(document);
  if (json == nullptr) {
    *error_message = "Failed to serialize launcher settings JSON";
    return false;
  }
  result->assign(json, json_size);
  std::free(json);
  error_message->clear();
  return true;
}

static bool ReadJsonString(yyjson_val* object,
                           const char* key,
                           std::string* value,
                           JsonPatchFieldState* state,
                           std::string* error_message) {
  auto* field = yyjson_obj_get(object, key);
  if (field == nullptr) {
    *state = JsonPatchFieldState::Absent;
    return true;
  }
  if (yyjson_is_null(field)) {
    *state = JsonPatchFieldState::Null;
    return true;
  }
  if (!yyjson_is_str(field)) {
    *error_message = std::string(key) + " must be a string";
    return false;
  }
  *state = JsonPatchFieldState::Value;
  *value = yyjson_get_str(field);
  return true;
}

static bool ReadJsonUint64(yyjson_val* object,
                           const char* key,
                           uint64_t* value,
                           JsonPatchFieldState* state,
                           std::string* error_message) {
  auto* field = yyjson_obj_get(object, key);
  if (field == nullptr) {
    *state = JsonPatchFieldState::Absent;
    return true;
  }
  if (yyjson_is_null(field)) {
    *state = JsonPatchFieldState::Null;
    return true;
  }
  if (!yyjson_is_uint(field)) {
    *error_message = std::string(key) + " must be a non-negative integer";
    return false;
  }
  *state = JsonPatchFieldState::Value;
  *value = yyjson_get_uint(field);
  return true;
}

static bool ApplySettingsPatch(LauncherSettings* settings,
                               const char* patch_json,
                               std::string* error_message) {
  std::string patch(patch_json);
  yyjson_read_err error;
  auto* document = yyjson_read_opts(patch.data(), patch.size(),
                                    YYJSON_READ_NOFLAG, nullptr, &error);
  auto* root = document == nullptr ? nullptr : yyjson_doc_get_root(document);
  if (document == nullptr || root == nullptr || !yyjson_is_obj(root)) {
    yyjson_doc_free(document);
    *error_message = "Launcher settings patch must be a JSON object";
    return false;
  }
  auto state = JsonPatchFieldState::Absent;
  std::string string_value;
  uint64_t uint_value = 0;
  if (!ReadJsonString(root, "cefUpdateMode", &string_value, &state, error_message)) {
    yyjson_doc_free(document);
    return false;
  }
  if (state != JsonPatchFieldState::Absent) {
    settings->has_mode = state == JsonPatchFieldState::Value;
    settings->mode = settings->has_mode ? string_value : g_default_mode;
  }
  if (!ReadJsonString(root, "cefVersionPolicy", &string_value, &state,
                      error_message)) {
    yyjson_doc_free(document);
    return false;
  }
  if (state == JsonPatchFieldState::Value) {
    settings->cef_version_policy = string_value;
    settings->has_cef_version_policy = true;
  } else if (state == JsonPatchFieldState::Null) {
    settings->cef_version_policy = GetDefaultVersionPolicy();
    settings->has_cef_version_policy = false;
  }
  if (!ReadJsonString(root, "cefExactVersion", &string_value, &state,
                      error_message)) {
    yyjson_doc_free(document);
    return false;
  }
  if (state == JsonPatchFieldState::Value) {
    settings->cef_exact_version = string_value;
    settings->has_cef_exact_version = true;
  } else if (state == JsonPatchFieldState::Null) {
    settings->cef_exact_version.clear();
    settings->has_cef_exact_version = false;
  }
  if (!ReadJsonUint64(root, "catalogRefreshIntervalSeconds", &uint_value,
                      &state, error_message)) {
    yyjson_doc_free(document);
    return false;
  }
  if (state == JsonPatchFieldState::Value) {
    settings->catalog_refresh_interval_seconds = uint_value;
  } else if (state == JsonPatchFieldState::Null) {
    settings->catalog_refresh_interval_seconds =
        kDefaultCatalogRefreshIntervalSeconds;
  }
  yyjson_doc_free(document);
  return ValidateSettings(*settings, error_message);
}

extern "C" void muon_builtin_launcher_get_settings(
    muon_completion_func completion) {
  LauncherSettings settings;
  std::string error_message;
  if (!ReadSettings(&settings, &error_message)) {
    CompleteMuonError(completion, error_message);
    return;
  }
  std::string json;
  if (!CreateSettingsJson(settings, &json, &error_message)) {
    CompleteMuonError(completion, error_message);
    return;
  }
  CompleteMuonString(completion, json);
}

extern "C" void muon_builtin_launcher_set_settings(
    muon_completion_func completion,
    const char* settings_json, const char* capability) {
  LauncherSettings settings;
  std::string error_message;
  if (!settings_json || !ReadSettings(&settings, &error_message)) {
    CompleteMuonError(completion, error_message);
    return;
  }
  const auto before = Automation(settings.mode);
  if (!ApplySettingsPatch(&settings, settings_json, &error_message)) {
    CompleteMuonError(completion, error_message);
    return;
  }
  const auto allowed = AllowedOperations(capability);
  for (int step = before; step < Automation(settings.mode); ++step) {
    if (!(allowed & (1 << step))) {
      CompleteMuonError(completion, "Missing CEF update permission");
      return;
    }
  }
  if (HasLauncherChannel()) {
    RequestLauncherUpdate(completion, "settings " + std::to_string(allowed) + " " + settings_json, true);
    return;
  }
  if (!WriteSettings(settings, &error_message)) {
    CompleteMuonError(completion, error_message);
    return;
  }
  CompleteMuonVoid(completion);
}

extern "C" void muon_builtin_launcher_trigger_update(
    muon_completion_func completion) {
  LauncherSettings settings;
  std::string error_message;
  if (!ReadSettings(&settings, &error_message)) {
    CompleteMuonError(completion, error_message);
    return;
  }
  if (HasLauncherChannel()) {
    RequestLauncherUpdate(completion, "trigger", true);
    return;
  }
  settings.update_requested = true;
  settings.update_requested_at_unix = CurrentTimeSeconds();
  if (!WriteSettings(settings, &error_message)) {
    CompleteMuonError(completion, error_message);
    return;
  }
  CompleteMuonVoid(completion);
}

static const muon_plugin_function_metadata get_settings_function = {
    "__getSettings",
    reinterpret_cast<muon_native_function>(
        &muon_builtin_launcher_get_settings),
    {0, nullptr, &type_string},
    "getSettings",
};

static const muon_plugin_function_metadata set_settings_function = {
    "__setSettings",
    reinterpret_cast<muon_native_function>(
        &muon_builtin_launcher_set_settings),
    {2, settings_args, &type_void},
    "setSettings",
};

static const muon_plugin_function_metadata trigger_update_function = {
    "__triggerUpdate",
    reinterpret_cast<muon_native_function>(
        &muon_builtin_launcher_trigger_update),
    {0, nullptr, &type_void},
    "triggerUpdate",
};

static std::string UnsupportedUpdate() {
  LauncherSettings settings;
  std::string error;
  ReadSettings(&settings, &error);
  return "{\"phase\":\"unsupported\",\"mode\":\"" + settings.mode +
         "\",\"currentVersion\":\"" + GetMuonLoadedCef().version + "\"}";
}

static void GetUpdate(muon_completion_func completion) {
  if (!HasLauncherChannel()) CompleteMuonString(completion, UnsupportedUpdate());
  else RequestLauncherUpdate(completion, "get");
}

static void CheckUpdate(muon_completion_func completion) {
  if (!HasLauncherChannel()) CompleteMuonString(completion, UnsupportedUpdate());
  else RequestLauncherUpdate(completion, "check");
}

static void WatchUpdate(muon_completion_func completion, const char* request, const char* owner) {
  if (!HasLauncherChannel())
    CompleteMuonString(completion, "{\"state\":" + UnsupportedUpdate() + "}");
  else WatchLauncherUpdate(completion, request, owner);
}

static void UpdateById(muon_completion_func completion, const char* command, const char* value) {
  const std::string_view id(value ? value : "");
  if (id.empty() || id.size() > 128 ||
      id.find_first_not_of("0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-") !=
          std::string_view::npos) {
    CompleteMuonError(completion, "Invalid CEF update identifier");
    return;
  }
  RequestLauncherUpdate(completion, std::string(command) + " " + value);
}

static void PrepareUpdate(muon_completion_func completion, const char* id) {
  UpdateById(completion, "prepare", id);
}

static void ScheduleUpdate(muon_completion_func completion, const char* id) {
  UpdateById(completion, "schedule", id);
}

static void CancelUpdate(muon_completion_func completion, const char* id) {
  UpdateById(completion, "cancel", id);
}

static const muon_plugin_function_metadata get_update_function = {
    "__getCefUpdateState", reinterpret_cast<muon_native_function>(&GetUpdate),
    {0, nullptr, &type_string}, "getCefUpdateState"};
static const muon_plugin_function_metadata watch_update_function = {
    "__watchCefUpdate", reinterpret_cast<muon_native_function>(&WatchUpdate),
    {2, settings_args, &type_string}, "watchCefUpdate"};
static const muon_plugin_function_metadata check_update_function = {
    "__checkCefUpdate", reinterpret_cast<muon_native_function>(&CheckUpdate),
    {0, nullptr, &type_string}, "checkCefUpdate"};
static const muon_plugin_function_metadata prepare_update_function = {
    "__prepareCefUpdate", reinterpret_cast<muon_native_function>(&PrepareUpdate),
    {1, settings_args, &type_string}, "prepareCefUpdate"};
static const muon_plugin_function_metadata schedule_update_function = {
    "__scheduleCefUpdate", reinterpret_cast<muon_native_function>(&ScheduleUpdate),
    {1, settings_args, &type_string}, "scheduleCefUpdate"};
static const muon_plugin_function_metadata cancel_update_function = {
    "__cancelCefUpdate", reinterpret_cast<muon_native_function>(&CancelUpdate),
    {1, settings_args, &type_string}, "cancelCefUpdate"};

static const muon_plugin_function_metadata* const launcher_functions[] = {
    &get_update_function, &watch_update_function, &check_update_function,
    &prepare_update_function, &schedule_update_function, &cancel_update_function,
    &get_settings_function,
    &set_settings_function,
    &trigger_update_function,
    nullptr,
};

}  // namespace muon_internal

void InitializeMuonBuiltinLauncher(const std::string& default_version_policy,
    const std::string& mode, std::shared_ptr<MuonPluginPolicy> policy,
    const std::map<std::string, std::shared_ptr<MuonPluginPolicy>>& capabilities) {
  muon_internal::g_default_version_policy =
      muon_internal::IsValidPolicy(default_version_policy) ? default_version_policy : "tested";
  muon_internal::g_default_mode = mode;
  muon_internal::g_policy = std::move(policy);
  muon_internal::g_capabilities = capabilities;
  muon_internal::OpenLauncherChannel();
}

void BindMuonLauncherCaller(MuonRpcCallRequest& request,
    const std::vector<MuonFunctionMetadata>& functions) {
  if (request.kind != MuonRpcCallKind::Plugin || request.arguments.size() != 2) return;
  for (const auto& function : functions) {
    if (function.id != request.function_id || function.plugin_namespace != "muon.launcher") continue;
    MuonRpcValue value;
    value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
    if (function.public_name == "watchCefUpdate")
      value.string_value = CreateMuonRpcOwnerKey(request.owner);
    else if (function.public_name == "setSettings")
      value.string_value = request.capability.id;
    else return;
    request.arguments[1] = std::move(value);
    return;
  }
}

const muon_plugin_namespace kMuonBuiltinLauncherNamespace = {
    "muon.launcher",
    kMuonLauncherSetupScript,
    muon_internal::launcher_functions,
};

static const muon_plugin_namespace* const launcher_namespaces[] = {
    &kMuonBuiltinLauncherNamespace,
    nullptr,
};

static const muon_plugin_metadata launcher_metadata = {
    launcher_namespaces,
    nullptr,
    nullptr,
};

const muon_plugin_metadata* GetMuonBuiltinLauncherPluginMetadata() {
  return &launcher_metadata;
}
