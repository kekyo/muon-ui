/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "plugins/builtin/muon_builtin_services.h"
#include "plugins/builtin/muon_builtin_completion.h"
#include "plugins/builtin/muon_builtin_fs_dialogs.h"
#include "muon_json_helpers.h"
#include <map>
#include "services/muon_service_session.h"
#include "config/muon_config.h"
#include "config/muon_paths.h"
#include "config/muon_autostart.h"
#include "config/muon_startup.h"
#include "muon_filesystem.h"
#include "muon_service_policy.h"
#include "muon_service_process_lock.h"
#include "muon_service_startup.h"
#include "muon_service_renderer_generated.h"
#include "sha2.h"
#include <yyjson.h>
#include <array>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <system_error>
#if defined(_WIN32)
#include <windows.h>
#else
#include <unistd.h>
#endif

#if defined(__APPLE__)
#include "log/muon_log.h"
#include "plugins/builtin/muon_macos_service_session.h"
using BuiltinServiceSession = MuonMacServiceSession;
#else
using BuiltinServiceSession = MuonServiceSession;
#endif

static std::shared_ptr<BuiltinServiceSession> session;
static bool shutdown_requested = false;

struct UiOnlyLogin {
  std::filesystem::path directory;
  std::string startup;
  cardio::primitives::mutex access;
  bool refresh;
};
static std::shared_ptr<UiOnlyLogin> ui_only;

#if !defined(__APPLE__)
static cardio::promise<bool> UiOnlyPreference(std::shared_ptr<UiOnlyLogin> state,
    std::optional<bool> enabled) {
  auto lock = std::move(co_await state->access.lock());
  // Installer registration can run while the UI is committing an override.
  // Both must derive the OS entry from the preference in the same transaction.
  std::shared_ptr<void> transaction;
  if (state->refresh || enabled.has_value())
    transaction = std::move(co_await AcquireMuonServiceProcessLock(
        "ui-login:" + muon_internal::FilesystemPathToUtf8(state->directory), {}));
  auto policy = std::move(co_await CreateMuonServiceLoginPolicy(state->directory, {}, state->startup));
  if (state->refresh) {
    co_await policy->Reconcile();
    state->refresh = false;
  }
  if (enabled.has_value()) {
    const auto create_directory = [directory = state->directory] {
      std::filesystem::create_directories(muon_internal::FilesystemPathForIo(
          directory, muon_internal::FilesystemIoUsage::Tree));
    };
    co_await RunMuonServiceFileWork(create_directory);
    co_await policy->Set("", *enabled);
  }
  co_return policy->UiEnabled();
}

#endif

static cardio::promise<void> Start(std::shared_ptr<BuiltinServiceSession> state, std::shared_ptr<UiOnlyLogin> local) {
  try {
    if (state) {
#if defined(__APPLE__)
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelInfo, "Starting service monitor");
#endif
      co_await state->Start();
#if defined(__APPLE__)
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelInfo, "Service monitor connected");
#endif
    }
#if !defined(__APPLE__)
    else co_await UiOnlyPreference(local, std::nullopt);
#else
    (void)local;
#endif
  }
  catch (const std::exception& error) { std::fprintf(stderr, "muon services startup: %s\n", error.what()); }
}

static cardio::promise<void> Invoke(std::shared_ptr<BuiltinServiceSession> state,
    muon_completion_func completion, std::string operation, std::string json, std::string owner) {
  try {
    if (!state) throw std::runtime_error("service is not configured");
#if defined(__APPLE__)
    const bool acquire = operation == "acquire";
    if (acquire) LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelInfo, "Acquiring service");
#endif
    const auto result = co_await state->Call(std::move(owner), std::move(operation), std::move(json));
#if defined(__APPLE__)
    if (acquire) LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelInfo, "Service acquired");
#endif
    muon_internal::CompleteMuonString(completion, result);
  } catch (const std::exception& error) { muon_internal::CompleteMuonError(completion, error.what()); }
}

static std::map<std::string, std::shared_ptr<bool>> approval_pages;

static cardio::promise<void> RequestOrigin(std::shared_ptr<BuiltinServiceSession> state,
    muon_completion_func completion, std::string json, std::string owner) {
  if (!state || owner.empty() || !approval_pages.empty()) {
    muon_internal::CompleteMuonError(completion, "HTTP confirmation unavailable");
    co_return;
  }
  try {
    auto page = std::make_shared<bool>(true);
    approval_pages[owner] = page;
    const auto checked = co_await state->Call(owner, "checkHttpOrigin", json);
    const auto parse = [](const std::string& text, const char* key) {
      muon_internal::MuonJsonDocument document(yyjson_read(text.data(), text.size(), 0));
      return muon_internal::ReadJsonString(yyjson_obj_get(yyjson_doc_get_root(document.get()), key));
    };
    const auto origin = parse(checked, "origin");
    const auto id = parse(json, "serviceId");
    if (!*page || origin.empty() || id.empty()) throw std::runtime_error("HTTP approval expired");
    const auto message = "Allow service " + id + " to access all paths on " + origin + "?";
    int choice = 0;
#if defined(__linux__)
    auto source = std::make_shared<cardio::promise_source<int>>();
    auto response = source->get_promise();
    muon_internal::ConfirmMuonHttpOrigin(message, [source](int value) { source->try_resolve(value); });
    choice = co_await response;
#elif defined(_WIN32)
    const auto prompt = [&] {
      const std::wstring question(message.begin(), message.end());
      choice = MessageBoxW(nullptr, (question + L"\nAllow for this session?").c_str(),
          L"Service network access", MB_ICONQUESTION | MB_YESNO | MB_DEFBUTTON2) == IDYES ? 1 : 0;
      if (choice && MessageBoxW(nullptr, (question + L"\nAlso allow after restart?").c_str(),
          L"Remember service network access", MB_ICONQUESTION | MB_YESNO | MB_DEFBUTTON2) == IDYES)
        choice = 2;
    };
    co_await RunMuonServiceFileWork(prompt);
#else
    throw std::runtime_error("HTTP approval unavailable");
#endif
    if (!*page) throw std::runtime_error("HTTP approval expired");
    std::string result;
    if (choice == 1) result = co_await state->Call(owner, "approveHttpOrigin", json);
    else if (choice == 2) result = co_await state->Call(owner, "persistHttpOrigin", json);
    else result = "{\"origin\":\"" + origin + "\",\"approved\":false,\"persistent\":false}";
    approval_pages.erase(owner);
    muon_internal::CompleteMuonString(completion, result);
  } catch (const std::exception& failure) {
    approval_pages.erase(owner);
    muon_internal::CompleteMuonError(completion, failure.what());
  }
}

static void RequestHttpOrigin(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(RequestOrigin(session, completion, json ? json : "", owner ? owner : ""));
}

static void GetApprovedHttpOrigins(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(Invoke(session, completion, "getApprovedHttpOrigins", json ? json : "", owner ? owner : ""));
}
static void RevokeHttpOrigin(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(Invoke(session, completion, "revokeHttpOrigin", json ? json : "", owner ? owner : ""));
}
static void Acquire(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(Invoke(session, completion, "acquire", json ? json : "", owner ? owner : ""));
}
static void Release(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(Invoke(session, completion, "release", json ? json : "", owner ? owner : ""));
}
static void GetState(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(Invoke(session, completion, "getState", json ? json : "", owner ? owner : ""));
}
static void SetAutostart(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(Invoke(session, completion, "setAutostart", json ? json : "", owner ? owner : ""));
}
static void WatchState(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(Invoke(session, completion, "watchState", json ? json : "", owner ? owner : ""));
}
static void Rpc(muon_completion_func completion, const char* json, const char* owner) {
  cardio::fire_and_forget(Invoke(session, completion, "rpc", json ? json : "", owner ? owner : ""));
}
static void ReleaseOwner(const char* owner) {
  if (!owner) return;
  const auto found = approval_pages.find(owner);
  if (found != approval_pages.end()) *found->second = false;
  if (session) session->ReleaseOwner(owner);
}

static cardio::promise<void> StopAsync(std::shared_ptr<BuiltinServiceSession> state,
    std::shared_ptr<UiOnlyLogin> local, bool shutdown, muon_plugin_stop_completion completion, void* data) {
  try {
    if (state) {
#if defined(__APPLE__)
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelInfo, "Stopping service session");
#endif
      co_await state->Stop(shutdown);
#if defined(__APPLE__)
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelInfo, "Service session stopped");
#endif
    }
    else if (local) { auto lock = std::move(co_await local->access.lock()); }
  }
  catch (const std::exception& error) { std::fprintf(stderr, "muon services shutdown: %s\n", error.what()); }
  catch (...) { std::fprintf(stderr, "muon services shutdown: unknown transport failure\n"); }
  completion(data);
}
static void Stop(muon_plugin_stop_completion completion, void* data) {
  cardio::fire_and_forget(StopAsync(session, ui_only, shutdown_requested, completion, data));
}

static const muon_type_descriptor string_type{MUON_TYPE_STRING, nullptr};
static const muon_type_descriptor arguments[] = {string_type, string_type};
static const muon_plugin_function_metadata acquire_function = {
    "__acquire", reinterpret_cast<muon_native_function>(&Acquire), {2, arguments, &string_type}, "acquire"};
static const muon_plugin_function_metadata release_function = {
    "__release", reinterpret_cast<muon_native_function>(&Release), {2, arguments, &string_type}, "release"};
static const muon_plugin_function_metadata state_function = {
    "__getState", reinterpret_cast<muon_native_function>(&GetState), {2, arguments, &string_type}, "getState"};
static const muon_plugin_function_metadata autostart_function = {
    "__setAutostart", reinterpret_cast<muon_native_function>(&SetAutostart), {2, arguments, &string_type}, "setAutostart"};
static const muon_plugin_function_metadata request_origin_function = {
    "__requestHttpOrigin", reinterpret_cast<muon_native_function>(&RequestHttpOrigin), {2, arguments, &string_type}, "requestHttpOrigin"};
static const muon_plugin_function_metadata origins_function = {
    "__getApprovedHttpOrigins", reinterpret_cast<muon_native_function>(&GetApprovedHttpOrigins),
    {2, arguments, &string_type}, "getApprovedHttpOrigins"};
static const muon_plugin_function_metadata revoke_origin_function = {
    "__revokeHttpOrigin", reinterpret_cast<muon_native_function>(&RevokeHttpOrigin),
    {2, arguments, &string_type}, "revokeHttpOrigin"};
static const muon_plugin_function_metadata watch_function = {
    "__watchState", reinterpret_cast<muon_native_function>(&WatchState), {2, arguments, &string_type}, "watchState"};
static const muon_plugin_function_metadata rpc_function = {
    "__rpc", reinterpret_cast<muon_native_function>(&Rpc), {2, arguments, &string_type}, "rpc"};
static const muon_plugin_function_metadata* const functions[] = {
    &acquire_function, &release_function, &state_function, &autostart_function, &request_origin_function,
    &origins_function, &revoke_origin_function, &watch_function, &rpc_function, nullptr};
static const muon_plugin_namespace service_namespace{"muon.services", kMuonServiceSetupScript, functions};
static const muon_plugin_namespace* const namespaces[] = {&service_namespace, nullptr};
static const muon_plugin_metadata metadata{namespaces, &Stop, &ReleaseOwner};

static std::string IdentityDigest(const std::string& identity) {
  SHA256_CTX hash{};
  std::array<uint8_t, SHA256_DIGEST_LENGTH> bytes{};
  if (!SHA256_Init(&hash) || !SHA256_Update(&hash, reinterpret_cast<const uint8_t*>(identity.data()), identity.size()) ||
      !SHA256_Final(bytes.data(), &hash)) throw std::runtime_error("Cannot resolve service endpoint identity");
  std::string digest;
  for (const auto byte : bytes) {
    digest.push_back("0123456789abcdef"[byte >> 4]);
    digest.push_back("0123456789abcdef"[byte & 15]);
  }
  return digest;
}

#if !defined(__APPLE__)
static std::string StartupMetadata(const MuonConfig& config,
    const std::vector<std::filesystem::path>& paths, const std::string& identity, bool refresh) {
  if (config.service_development) return {};
  MuonAutostartOptions options;
  std::string error;
  if (!CreateDefaultMuonAutostartOptions(&options, &error)) throw std::runtime_error(error);
  if (options.launch_source != kMuonLaunchSourceNone && options.launch_source != kMuonLaunchSourceNormal)
    return {};
  if (options.appimage_id.empty() && !config.launcher_path.empty()) options.executable_path = config.launcher_path;
  // The registration identifies the persistent profile, not a particular login
  // session. The IPC endpoint below additionally isolates OS login sessions.
  options.appimage_id = config.app_id + "-" + IdentityDigest(identity).substr(0, 16);
  auto document = std::unique_ptr<yyjson_mut_doc, decltype(&yyjson_mut_doc_free)>(yyjson_mut_doc_new(nullptr), yyjson_mut_doc_free);
  auto* root = yyjson_mut_obj(document.get());
  yyjson_mut_doc_set_root(document.get(), root);
  yyjson_mut_obj_add_strcpy(document.get(), root, "executable",
      muon_internal::FilesystemPathToUtf8(options.executable_path).c_str());
  yyjson_mut_obj_add_strcpy(document.get(), root, "source", options.launch_source.c_str());
  yyjson_mut_obj_add_strcpy(document.get(), root, "id", options.appimage_id.c_str());
  yyjson_mut_obj_add_bool(document.get(), root, "refresh", refresh);
  if (config.notifications.enabled && !config.service_registry.empty()) {
    auto* settings = yyjson_mut_obj(document.get());
    yyjson_mut_obj_add_val(document.get(), root, "notifications", settings);
    const auto add = [&](const char* key, const std::string& value) {
      yyjson_mut_obj_add_strcpy(document.get(), settings, key, value.c_str());
    };
    add("appId", config.app_id);
    add("desktopId", config.desktop_id);
    add("category", config.notifications.default_category);
    add("launcher", muon_internal::FilesystemPathToUtf8(config.launcher_path));
    add("displayName", config.notifications.windows_display_name);
    add("icon", muon_internal::FilesystemPathToUtf8(config.notifications.windows_icon_path));
    add("activator", config.notifications.windows_activator_clsid);
  }
  auto* arguments = yyjson_mut_arr(document.get());
  yyjson_mut_obj_add_val(document.get(), root, "arguments", arguments);
  yyjson_mut_arr_add_str(document.get(), arguments, "--muon-autostart");
  yyjson_mut_arr_add_strcpy(document.get(), arguments, ("--muon-launch-from=" + options.launch_source).c_str());
  for (const auto& path : paths) {
    yyjson_mut_arr_add_str(document.get(), arguments, "-c");
    yyjson_mut_arr_add_strcpy(document.get(), arguments, muon_internal::FilesystemPathToUtf8(path).c_str());
  }
  size_t size = 0;
  auto json = std::unique_ptr<char, decltype(&std::free)>(yyjson_mut_write(document.get(), 0, &size), std::free);
  if (!json) throw std::bad_alloc();
  return {json.get(), size};
}

#endif

static std::string ProfileIdentity(const MuonConfig& config) {
  return config.app_id + "\n" + muon_internal::FilesystemPathToUtf8(config.browser.profile.lexically_normal());
}

#if !defined(__APPLE__)
static std::shared_ptr<UiOnlyLogin> CreateUiOnlyLogin(const MuonConfig& config,
    const std::vector<std::filesystem::path>& paths, bool refresh) {
  auto local = std::make_shared<UiOnlyLogin>();
  local->directory = config.browser.profile / "services";
  local->startup = StartupMetadata(config, paths, ProfileIdentity(config), false);
  local->refresh = refresh;
  return local;
}

cardio::promise<bool> ReadMuonUiOnlyLogin(const MuonConfig& config,
    const std::vector<std::filesystem::path>& config_paths, bool refresh) {
  return UiOnlyPreference(CreateUiOnlyLogin(config, config_paths, refresh), std::nullopt);
}

#endif

std::shared_ptr<MuonServiceSession> CreateMuonBuiltinServiceSession(const MuonConfig& config,
    const std::vector<std::filesystem::path>& config_paths, bool refresh, bool login_launch) {
  if (!config.service_endpoint.empty()) {
    // The development command owns startup and shutdown. A stale page must
    // never spawn a replacement after that supervisor has ended its session.
    return std::make_shared<MuonServiceSession>(MuonServiceProcessOptions{
        "", muon_internal::FilesystemPathToUtf8(config.service_registry), config.service_endpoint,
        muon_internal::FilesystemPathToUtf8(config.browser.profile / "services"), "", true});
  }
  if (config.service_registry.empty() && !config.service_development) return nullptr;
  auto identity = ProfileIdentity(config);
#if defined(__APPLE__)
  (void)config_paths;
  (void)refresh;
  const auto startup = std::string{};
  // This host belongs to one browser session. Its inherited bootstrap channel
  // closes when the browser exits, even if the UI cannot request shutdown.
  identity += "\n" + std::to_string(getpid());
#else
  const auto startup = StartupMetadata(config, config_paths, identity, refresh);
#endif
#if defined(_WIN32)
  DWORD logon_session = 0;
  if (!ProcessIdToSessionId(GetCurrentProcessId(), &logon_session))
    throw std::system_error(GetLastError(), std::system_category(), "get service user session");
  identity += "\n" + std::to_string(logon_session);
#else
  if (const auto* logon_session = std::getenv("XDG_SESSION_ID")) identity += "\n" + std::string(logon_session);
#endif
  const auto digest = IdentityDigest(identity);
#if defined(_WIN32)
  const auto endpoint = "\\\\.\\pipe\\muon-service-" + digest;
  const auto executable = GetMuonExecutableDirectory() / "muon-service-host.exe";
#else
  const auto directory = "/tmp/muon-svc-" + std::to_string(geteuid()) + "-" + digest;
  const auto endpoint = directory + "/control";
  const auto executable = GetMuonExecutableDirectory() / "muon-service-host";
#endif
  return std::make_shared<MuonServiceSession>(MuonServiceProcessOptions{
      muon_internal::FilesystemPathToUtf8(executable),
      muon_internal::FilesystemPathToUtf8(config.service_registry), endpoint,
      muon_internal::FilesystemPathToUtf8(config.browser.profile / "services"), startup, false, login_launch});
}

MuonNotificationHostCall GetMuonServiceNotificationTransport(const MuonConfig& config) {
#if defined(__APPLE__)
  (void)config;
  return {};
#else
  if (!session || !config.notifications.enabled || config.service_development || config.service_registry.empty())
    return {};
  return [state = session](std::string owner, std::string json) {
    return state->Call(std::move(owner), "notification", std::move(json));
  };
#endif
}

void InitializeMuonBuiltinServices(const MuonConfig& config,
    const std::vector<std::filesystem::path>& config_paths) {
  shutdown_requested = false;
  const auto arguments = GetMuonStartupCommandLine();
  const auto login = std::find(arguments.begin(), arguments.end(), "--muon-autostart") != arguments.end();
  auto connections = CreateMuonBuiltinServiceSession(config, config_paths, !login, login);
#if defined(__APPLE__)
  session = connections ? std::make_shared<MuonMacServiceSession>(std::move(connections)) : nullptr;
#else
  session = std::move(connections);
  ui_only = session ? nullptr : CreateUiOnlyLogin(config, config_paths, !login);
#endif
  cardio::fire_and_forget(Start(session, ui_only));
}

#if !defined(__APPLE__)
static cardio::promise<void> CompleteUiOnlyPreference(std::shared_ptr<UiOnlyLogin> local,
    muon_completion_func completion, std::optional<bool> enabled) {
  try {
    const auto current = co_await UiOnlyPreference(local, enabled);
    if (enabled.has_value()) muon_internal::CompleteMuonVoid(completion);
    else muon_internal::CompleteMuonString(completion, current ? "true" : "false");
  } catch (const std::exception& error) { muon_internal::CompleteMuonError(completion, error.what()); }
}

void GetMuonBuiltinUiAutostart(muon_completion_func completion) {
  if (ui_only) cardio::fire_and_forget(CompleteUiOnlyPreference(ui_only, completion, std::nullopt));
  else cardio::fire_and_forget(Invoke(session, completion, "getUiAutostart", "{}", "@ui-policy"));
}

static cardio::promise<void> SetUiAutostart(std::shared_ptr<MuonServiceSession> state,
    muon_completion_func completion, bool enabled) {
  try {
    if (!state) throw std::runtime_error("UI service session is unavailable");
    co_await state->Call("@ui-policy", "setUiAutostart", enabled ? "{\"enabled\":true}" : "{\"enabled\":false}");
    muon_internal::CompleteMuonVoid(completion);
  } catch (const std::exception& error) { muon_internal::CompleteMuonError(completion, error.what()); }
}

void SetMuonBuiltinUiAutostart(muon_completion_func completion, bool enabled) {
  if (ui_only) cardio::fire_and_forget(CompleteUiOnlyPreference(ui_only, completion, enabled));
  else cardio::fire_and_forget(SetUiAutostart(session, completion, enabled));
}

#endif

const muon_plugin_metadata* GetMuonBuiltinServicesMetadata() { return session || ui_only ? &metadata : nullptr; }
void RequestMuonBuiltinServicesShutdown() { shutdown_requested = true; }
void ShutdownMuonBuiltinServices() { session.reset(); ui_only.reset(); }
