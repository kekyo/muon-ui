/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "browser/muon_client.h"
#include "plugins/builtin/muon_builtin_launcher.h"

#include "browser/muon_browser_background_color.h"
#include "browser/muon_browser_view_delegate.h"
#include "browser/muon_default_title_bar_icon.h"
#include "browser/muon_icon.h"
#include "browser/muon_modal_input.h"
#include "browser/muon_title_bar.h"
#include "browser/muon_window_delegate.h"
#include "plugins/muon_js_bridge.h"
#include "plugins/muon_cef_plugin_metadata.h"
#include "plugins/muon_plugin_metadata.h"
#include "network/muon_network_request_handler.h"
#include "notifications/muon_notification_rpc.h"
#include "services/muon_service_rpc.h"
#include "server/muon_server_rpc.h"
#include "browser/muon_window_state.h"
#include "browser/muon_window_title.h"
#include "browser/show_dev_tools_task.h"
#include "config/muon_startup.h"
#include "config/muon_linux_display_backend.h"
#include "log/muon_close_debug_log.h"
#include "log/muon_log.h"
#include "muon_json_helpers.h"
#include "plugins/builtin/muon_builtin_fs_dialogs_plugin.h"
#include "ui/muon_ui_fs_dialogs.h"
#include "ui/muon_ui_notification_activation.h"

#include "include/cef_app.h"
#include "include/cef_command_ids.h"
#include "include/internal/cef_types.h"
#include "include/cef_process_message.h"
#include "include/cef_request.h"
#include "include/cef_task.h"
#include "include/cef_urlrequest.h"
#include "include/views/cef_browser_view.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_helpers.h"

#include "yyjson.h"

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <functional>
#include <set>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

constexpr int kVirtualKeyF5 = 0x74;
constexpr int kVirtualKeyF11 = 0x7A;
constexpr int kVirtualKeyF12 = 0x7B;
constexpr int kVirtualKeyI = 0x49;
constexpr int kVirtualKeyR = 0x52;
constexpr int kVirtualKey0 = 0x30;
constexpr int kVirtualKeyOemPlus = 0xBB;
constexpr int kVirtualKeyOemMinus = 0xBD;

static bool IsMuonKnownPopupTargetUrl(const std::string& url) {
  if (url.empty()) {
    return false;
  }
  return url.rfind("about:blank", 0) != 0 &&
         url.rfind("about:srcdoc", 0) != 0;
}

static std::string GetMuonPopupNavigationUrl(const std::string& target_url) {
  return IsMuonKnownPopupTargetUrl(target_url) ? target_url : "about:blank";
}

static void QuitMuonMessageLoopOnce(const char* source) {
  static bool quit_executed = false;
  CEF_REQUIRE_UI_THREAD();
  if (quit_executed) {
    std::ostringstream log;
    log << source << " skip reason=already_quit";
    AppendMuonCloseDebugLog(log.str());
    return;
  }
  quit_executed = true;
  std::ostringstream log;
  log << source << " Execute CefQuitMessageLoop";
  AppendMuonCloseDebugLog(log.str());
  CefQuitMessageLoop();
}

class CloseMuonWindowTask final : public CefTask {
 public:
  explicit CloseMuonWindowTask(CefRefPtr<CefWindow> window)
      : window_(window) {}

  void Execute() override {
    CEF_REQUIRE_UI_THREAD();

    {
      std::ostringstream log;
      log << "CloseWindowTask Execute window="
          << FormatMuonCloseDebugPointer(window_.get());
      AppendMuonCloseDebugLog(log.str());
    }
    if (window_) {
      window_->Close();
    }
  }

 private:
  CefRefPtr<CefWindow> window_;

  IMPLEMENT_REFCOUNTING(CloseMuonWindowTask);
  DISALLOW_COPY_AND_ASSIGN(CloseMuonWindowTask);
};

class QuitMuonMessageLoopTask final : public CefTask {
 public:
  QuitMuonMessageLoopTask() = default;

  void Execute() override {
    CEF_REQUIRE_UI_THREAD();

    QuitMuonMessageLoopOnce("QuitMessageLoopTask");
  }

 private:
  IMPLEMENT_REFCOUNTING(QuitMuonMessageLoopTask);
  DISALLOW_COPY_AND_ASSIGN(QuitMuonMessageLoopTask);
};

class MuonFaviconUrlRequestClient final : public CefURLRequestClient {
 public:
  using Completion =
      std::function<void(bool, std::string, std::vector<uint8_t>)>;

  explicit MuonFaviconUrlRequestClient(Completion completion)
      : completion_(std::move(completion)) {}

  void OnRequestComplete(CefRefPtr<CefURLRequest> request) override {
    auto success = false;
    std::string mime_type;
    if (!response_over_budget_ && request &&
        request->GetRequestStatus() == UR_SUCCESS) {
      const auto response = request->GetResponse();
      const auto status = response ? response->GetStatus() : 0;
      if (status >= 200 && status < 300) {
        success = true;
        mime_type = response->GetMimeType().ToString();
      }
    }
    completion_(success, std::move(mime_type),
                success ? std::move(data_) : std::vector<uint8_t>());
  }

  void OnUploadProgress(CefRefPtr<CefURLRequest> request,
                        int64_t current,
                        int64_t total) override {
    (void)request;
    (void)current;
    (void)total;
  }

  void OnDownloadProgress(CefRefPtr<CefURLRequest> request,
                          int64_t current,
                          int64_t total) override {
    const auto limit = static_cast<int64_t>(
        kMuonIconPngDecodeLimits.max_encoded_bytes);
    if (current > limit || total > limit) {
      FailAndCancel(request);
    }
  }

  void OnDownloadData(CefRefPtr<CefURLRequest> request,
                      const void* data,
                      size_t data_length) override {
    if (response_over_budget_ || data_length == 0) {
      return;
    }
    if (!AppendMuonBytesWithinLimit(
            &data_, data, data_length,
            kMuonIconPngDecodeLimits.max_encoded_bytes)) {
      FailAndCancel(request);
    }
  }

  bool GetAuthCredentials(bool isProxy,
                          const CefString& host,
                          int port,
                          const CefString& realm,
                          const CefString& scheme,
                          CefRefPtr<CefAuthCallback> callback) override {
    (void)isProxy;
    (void)host;
    (void)port;
    (void)realm;
    (void)scheme;
    (void)callback;
    return false;
  }

 private:
  void FailAndCancel(CefRefPtr<CefURLRequest> request) {
    if (response_over_budget_) {
      return;
    }
    response_over_budget_ = true;
    ReleaseMuonByteBuffer(&data_);
    if (request) {
      request->Cancel();
    }
  }

  Completion completion_;
  std::vector<uint8_t> data_;
  bool response_over_budget_ = false;

  IMPLEMENT_REFCOUNTING(MuonFaviconUrlRequestClient);
  DISALLOW_COPY_AND_ASSIGN(MuonFaviconUrlRequestClient);
};

static CefRefPtr<CefWindow> GetMuonWindowForCloseBrowser(
    CefRefPtr<CefBrowser> browser) {
  if (!browser) {
    return nullptr;
  }
  const auto browser_view = CefBrowserView::GetForBrowser(browser);
  if (browser_view) {
    const auto window = browser_view->GetWindow();
    if (window) {
      return window;
    }
  }
  return nullptr;
}

class CloseMuonBrowsersForShutdownTask final : public CefTask {
 public:
  explicit CloseMuonBrowsersForShutdownTask(
      std::vector<CefRefPtr<CefBrowser>> browsers,
      std::function<void()> quit_when_no_browser)
      : browsers_(std::move(browsers)),
        quit_when_no_browser_(std::move(quit_when_no_browser)) {}

  void Execute() override {
    CEF_REQUIRE_UI_THREAD();

    auto started_close = false;
    {
      std::ostringstream log;
      log << "ShutdownCloseTask Execute browsers=" << browsers_.size();
      AppendMuonCloseDebugLog(log.str());
    }
    for (const auto& browser : browsers_) {
      if (!browser || !browser->IsValid()) {
        std::ostringstream log;
        log << "ShutdownCloseTask skip invalid browser="
            << FormatMuonCloseDebugPointer(browser.get());
        AppendMuonCloseDebugLog(log.str());
        continue;
      }
      auto host = browser->GetHost();
      if (!host) {
        std::ostringstream log;
        log << "ShutdownCloseTask skip no_host browser="
            << FormatMuonCloseDebugPointer(browser.get())
            << " browser_id=" << browser->GetIdentifier();
        AppendMuonCloseDebugLog(log.str());
        continue;
      }
      host->CloseDevTools();
      const auto window = GetMuonWindowForCloseBrowser(browser);
      if (window) {
        std::ostringstream log;
        log << "ShutdownCloseTask close window="
            << FormatMuonCloseDebugPointer(window.get())
            << " browser=" << FormatMuonCloseDebugPointer(browser.get())
            << " browser_id=" << browser->GetIdentifier();
        AppendMuonCloseDebugLog(log.str());
        window->Close();
        started_close = true;
        continue;
      }
      {
        std::ostringstream log;
        log << "ShutdownCloseTask close browser="
            << FormatMuonCloseDebugPointer(browser.get())
            << " browser_id=" << browser->GetIdentifier();
        AppendMuonCloseDebugLog(log.str());
      }
      host->CloseBrowser(true);
      started_close = true;
    }
    if (!started_close) {
      AppendMuonCloseDebugLog(
          "ShutdownCloseTask no_started_close request message loop quit");
      if (quit_when_no_browser_) {
        quit_when_no_browser_();
      }
    }
  }

 private:
  std::vector<CefRefPtr<CefBrowser>> browsers_;
  std::function<void()> quit_when_no_browser_;

  IMPLEMENT_REFCOUNTING(CloseMuonBrowsersForShutdownTask);
  DISALLOW_COPY_AND_ASSIGN(CloseMuonBrowsersForShutdownTask);
};

class OpenMuonDetachedPopupTask final : public CefTask {
 public:
  OpenMuonDetachedPopupTask(
      CefRefPtr<CefClient> client,
      CefRefPtr<MuonBrowserShortcutHandler> shortcut_handler,
      MuonWindowCloseHandler* close_handler,
      std::string target_url,
      MuonBrowserBackgroundColorConfig browser_background_color,
      CefRefPtr<CefDictionaryValue> extra_info,
      bool initial_title_bar_visibility,
      MuonTitleBarManifest title_bar_manifest,
      MuonTitleBarBackgroundColor title_bar_background_color,
      std::string linux_desktop_id)
      : client_(client),
        shortcut_handler_(shortcut_handler),
        close_handler_(close_handler),
        target_url_(std::move(target_url)),
        browser_background_color_(browser_background_color),
        extra_info_(extra_info),
        initial_title_bar_visibility_(initial_title_bar_visibility),
        title_bar_manifest_(std::move(title_bar_manifest)),
        title_bar_background_color_(title_bar_background_color),
        linux_desktop_id_(std::move(linux_desktop_id)) {}

  void Execute() override {
    CEF_REQUIRE_UI_THREAD();

    {
      std::ostringstream log;
      log << "DetachedPopupTask Execute target_url=" << target_url_
          << " client=" << FormatMuonCloseDebugPointer(client_.get())
          << " titlebar_custom="
          << FormatMuonCloseDebugBool(IsCustomMuonTitleBar(title_bar_manifest_));
      AppendMuonCloseDebugLog(log.str());
    }
    if (!client_) {
      return;
    }
    CefBrowserSettings settings;
    ApplyMuonBrowserBackgroundColor(settings, browser_background_color_);
    const auto browser_view = CefBrowserView::CreateBrowserView(
        client_, GetMuonPopupNavigationUrl(target_url_), settings,
        extra_info_, nullptr,
        new MuonBrowserViewDelegate(
            false, initial_title_bar_visibility_, title_bar_manifest_,
            title_bar_background_color_, shortcut_handler_, close_handler_,
            linux_desktop_id_));
    if (!browser_view) {
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelWarning,
                     "Failed to create detached popup browser view");
      AppendMuonCloseDebugLog(
          "DetachedPopupTask failed reason=no_browser_view");
      return;
    }
    {
      std::ostringstream log;
      log << "DetachedPopupTask CreateTopLevelWindow browser_view="
          << FormatMuonCloseDebugPointer(browser_view.get());
      AppendMuonCloseDebugLog(log.str());
    }
    CefWindow::CreateTopLevelWindow(
        new MuonWindowDelegate(browser_view, false,
                               kMuonBrowserInitialWindowStateNormal,
                               initial_title_bar_visibility_,
                               title_bar_manifest_,
                               title_bar_background_color_,
                               shortcut_handler_,
                               close_handler_,
                               linux_desktop_id_));
  }

 private:
  CefRefPtr<CefClient> client_;
  CefRefPtr<MuonBrowserShortcutHandler> shortcut_handler_;
  MuonWindowCloseHandler* close_handler_;
  const std::string target_url_;
  const MuonBrowserBackgroundColorConfig browser_background_color_;
  CefRefPtr<CefDictionaryValue> extra_info_;
  const bool initial_title_bar_visibility_;
  const MuonTitleBarManifest title_bar_manifest_;
  const MuonTitleBarBackgroundColor title_bar_background_color_;
  const std::string linux_desktop_id_;

  IMPLEMENT_REFCOUNTING(OpenMuonDetachedPopupTask);
  DISALLOW_COPY_AND_ASSIGN(OpenMuonDetachedPopupTask);
};

class CompleteCefFileDialogTask final : public CefTask {
 public:
  CompleteCefFileDialogTask(
      CefRefPtr<CefFileDialogCallback> callback,
      std::vector<std::string> file_paths,
      std::string error_message,
      std::function<void()> release_modal,
      std::function<void()> finish_pending)
      : callback_(callback),
        file_paths_(std::move(file_paths)),
        error_message_(std::move(error_message)),
        release_modal_(std::move(release_modal)),
        finish_pending_(std::move(finish_pending)) {}

  void Execute() override {
    CEF_REQUIRE_UI_THREAD();

    // Release input only after the native dialog has disappeared, and keep the
    // browser lifetime until CEF has consumed the selection or cancellation.
    release_modal_();
    if (!error_message_.empty()) {
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelWarning,
                     "CEF file dialog failed: " + error_message_);
      callback_->Cancel();
    } else if (file_paths_.empty()) {
      callback_->Cancel();
    } else {
      std::vector<CefString> cef_paths;
      cef_paths.reserve(file_paths_.size());
      for (const auto& path : file_paths_) {
        cef_paths.push_back(path);
      }
      callback_->Continue(cef_paths);
    }
    finish_pending_();
  }

 private:
  CefRefPtr<CefFileDialogCallback> callback_;
  std::vector<std::string> file_paths_;
  std::string error_message_;
  std::function<void()> release_modal_;
  std::function<void()> finish_pending_;

  IMPLEMENT_REFCOUNTING(CompleteCefFileDialogTask);
  DISALLOW_COPY_AND_ASSIGN(CompleteCefFileDialogTask);
};

static MuonRpcOwner CreateMuonRpcOwner(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefFrame> frame,
    int renderer_context_id = 0) {
  MuonRpcOwner owner;
  owner.browser_id = browser ? browser->GetIdentifier() : 0;
  owner.frame_id = frame ? frame->GetIdentifier().ToString() : "";
  owner.context_id = renderer_context_id;
  return owner;
}

#if defined(MUON_TEST_BUILD)
static CefRefPtr<CefDictionaryValue>
CreateMuonFunctionWrapperDiagnosticCountsDictionary(
    const MuonFunctionWrapperDiagnosticCounts& counts) {
  const auto dictionary = CefDictionaryValue::Create();
  dictionary->SetDouble("sources", static_cast<double>(counts.sources));
  dictionary->SetDouble("borrows", static_cast<double>(counts.borrows));
  dictionary->SetDouble("proxies", static_cast<double>(counts.proxies));
  dictionary->SetDouble("proxyLeases",
                        static_cast<double>(counts.proxy_leases));
  return dictionary;
}

static CefRefPtr<CefDictionaryValue>
CreateMuonFunctionWrapperDiagnosticsDictionary(
    const MuonFunctionWrapperDiagnostics& diagnostics) {
  const auto dictionary = CefDictionaryValue::Create();
  dictionary->SetDictionary(
      "owner", CreateMuonFunctionWrapperDiagnosticCountsDictionary(
                   diagnostics.owner));
  dictionary->SetDictionary(
      "global", CreateMuonFunctionWrapperDiagnosticCountsDictionary(
                    diagnostics.global));
  const auto ffi_closures = CefDictionaryValue::Create();
  ffi_closures->SetBool("enabled", diagnostics.ffi_closures_enabled);
  ffi_closures->SetDouble(
      "alloc", static_cast<double>(diagnostics.ffi_closure_alloc));
  ffi_closures->SetDouble(
      "free", static_cast<double>(diagnostics.ffi_closure_free));
  ffi_closures->SetDouble(
      "live", static_cast<double>(diagnostics.ffi_closure_live));
  ffi_closures->SetDouble(
      "highWater",
      static_cast<double>(diagnostics.ffi_closure_high_water));
  dictionary->SetDictionary("ffiClosures", ffi_closures);
  return dictionary;
}
#endif

static std::string CreateMuonRendererFunctionResultKey(
    const MuonRpcOwner& owner,
    int call_id) {
  return CreateMuonRpcOwnerKey(owner) + ":" +
         std::to_string(call_id);
}

static std::string CreateMuonRpcCallKey(const MuonRpcOwner& owner,
                                        uint32_t call_id) {
  return CreateMuonRpcOwnerKey(owner) + ":" + std::to_string(call_id);
}

static bool IsMuonPluginCallMessageName(const std::string& message_name) {
  return message_name == kMuonPluginCallSharedMessageName ||
         message_name == kMuonPluginCallMessageName ||
         message_name == kMuonPluginProxyCallSharedMessageName ||
         message_name == kMuonPluginProxyCallMessageName;
}

static int GetMuonPluginCallRendererContextId(
    const std::string& message_name,
    CefRefPtr<CefListValue> args) {
  if (!args) {
    return 0;
  }
  if (message_name == kMuonPluginCallMessageName && args->GetSize() >= 4) {
    return args->GetInt(3);
  }
  if (message_name == kMuonPluginProxyCallMessageName &&
      args->GetSize() >= 4) {
    return args->GetInt(3);
  }
  return 0;
}

static constexpr char kMuonFsDialogsNamespace[] = "muon.fs.dialogs";

struct MuonCefFileDialogState {
  CefRefPtr<CefFileDialogCallback> callback;
  std::function<void()> release_modal;
  std::function<void()> finish_pending;
};

static bool GetMuonUiDialogKindFromCefMode(
    CefDialogHandler::FileDialogMode mode,
    muon_ui_fs_dialog_kind* kind) {
  if (kind == nullptr) {
    return false;
  }
  switch (mode) {
    case FILE_DIALOG_OPEN:
      *kind = MUON_UI_FS_DIALOG_SELECT_FILE;
      return true;
    case FILE_DIALOG_OPEN_MULTIPLE:
      *kind = MUON_UI_FS_DIALOG_SELECT_FILES;
      return true;
    case FILE_DIALOG_OPEN_FOLDER:
      *kind = MUON_UI_FS_DIALOG_SELECT_DIRECTORY;
      return true;
    case FILE_DIALOG_SAVE:
      *kind = MUON_UI_FS_DIALOG_SELECT_SAVE_FILE;
      return true;
    case FILE_DIALOG_NUM_VALUES:
      return false;
  }
  return false;
}

static bool IsCefSaveDialogMode(CefDialogHandler::FileDialogMode mode) {
  return mode == FILE_DIALOG_SAVE;
}

static std::string GetDefaultCefFileDialogTitle(
    CefDialogHandler::FileDialogMode mode) {
  if (mode == FILE_DIALOG_SAVE) {
    return "Save";
  }
  if (mode == FILE_DIALOG_OPEN_FOLDER) {
    return "Select Folder";
  }
  return "Open";
}

static bool IsCefMimeFilter(const std::string& value) {
  return value.find('/') != std::string::npos;
}

static std::string NormalizeCefFileExtension(std::string value) {
  if (value.rfind("*.", 0) == 0) {
    value.erase(0, 2);
  } else if (!value.empty() && value[0] == '.') {
    value.erase(0, 1);
  }
  return value;
}

static void AppendCefFileDialogFilterExtensions(
    std::vector<std::string>* extensions,
    const std::string& source) {
  auto start = size_t{0};
  while (start <= source.size()) {
    const auto end = source.find(';', start);
    auto entry = source.substr(start, end == std::string::npos
                                          ? std::string::npos
                                          : end - start);
    entry = NormalizeCefFileExtension(entry);
    if (!entry.empty() && !IsCefMimeFilter(entry)) {
      extensions->push_back(std::move(entry));
    }
    if (end == std::string::npos) {
      break;
    }
    start = end + 1;
  }
}

static void AppendJsonStringArray(std::string* target,
                                  const std::vector<std::string>& values) {
  target->push_back('[');
  auto first = true;
  for (const auto& value : values) {
    if (!first) {
      target->push_back(',');
    }
    first = false;
    muon_internal::AppendJsonString(target, value);
  }
  target->push_back(']');
}

static std::vector<std::string> ReadCefAcceptMimeTypes(
    const std::vector<CefString>& accept_filters,
    const std::vector<CefString>& accept_extensions) {
  std::vector<std::string> mime_types;
  for (auto index = size_t{0}; index < accept_filters.size(); ++index) {
    const auto filter = accept_filters[index].ToString();
    const auto extensions = index < accept_extensions.size()
                                ? accept_extensions[index].ToString()
                                : std::string{};
    if (!filter.empty() && IsCefMimeFilter(filter) && extensions.empty()) {
      mime_types.push_back(filter);
    }
  }
  return mime_types;
}

static void AppendCefAcceptFiltersJson(
    std::string* target,
    const std::vector<CefString>& accept_filters,
    const std::vector<CefString>& accept_extensions,
    const std::vector<CefString>& accept_descriptions) {
  std::vector<std::pair<std::string, std::vector<std::string>>> filters;
  for (auto index = size_t{0}; index < accept_filters.size(); ++index) {
    const auto filter = accept_filters[index].ToString();
    const auto expanded_extensions = index < accept_extensions.size()
                                         ? accept_extensions[index].ToString()
                                         : std::string{};
    std::vector<std::string> extensions;
    if (!expanded_extensions.empty()) {
      AppendCefFileDialogFilterExtensions(&extensions, expanded_extensions);
    } else if (!filter.empty()) {
      AppendCefFileDialogFilterExtensions(&extensions, filter);
    }
    if (extensions.empty()) {
      continue;
    }
    auto name = index < accept_descriptions.size()
                    ? accept_descriptions[index].ToString()
                    : std::string{};
    if (name.empty()) {
      name = filter.empty() ? "Accepted files" : filter;
    }
    filters.push_back({std::move(name), std::move(extensions)});
  }
  if (filters.empty()) {
    return;
  }
  target->append(",\"filters\":[");
  auto first_filter = true;
  for (const auto& filter : filters) {
    if (!first_filter) {
      target->push_back(',');
    }
    first_filter = false;
    target->append("{\"name\":");
    muon_internal::AppendJsonString(target, filter.first);
    target->append(",\"extensions\":");
    AppendJsonStringArray(target, filter.second);
    target->push_back('}');
  }
  target->push_back(']');
}

static std::string CreateCefFileDialogOptionsJson(
    CefDialogHandler::FileDialogMode mode,
    const CefString& title,
    const CefString& default_file_path,
    const std::vector<CefString>& accept_filters,
    const std::vector<CefString>& accept_extensions,
    const std::vector<CefString>& accept_descriptions) {
  auto result = std::string("{\"title\":");
  const auto title_text = title.ToString().empty()
                              ? GetDefaultCefFileDialogTitle(mode)
                              : title.ToString();
  muon_internal::AppendJsonString(&result, title_text);
  const auto default_path = default_file_path.ToString();
  if (!default_path.empty()) {
    result.append(",\"defaultPath\":");
    if (IsCefSaveDialogMode(mode)) {
      const auto path = std::filesystem::path(default_path);
      const auto parent = path.parent_path();
      muon_internal::AppendJsonString(
          &result, parent.empty() ? default_path : parent.string());
      const auto filename = path.filename().string();
      if (!filename.empty()) {
        result.append(",\"defaultName\":");
        muon_internal::AppendJsonString(&result, filename);
      }
    } else {
      muon_internal::AppendJsonString(&result, default_path);
    }
  }
  AppendCefAcceptFiltersJson(
      &result, accept_filters, accept_extensions, accept_descriptions);
  const auto mime_types =
      ReadCefAcceptMimeTypes(accept_filters, accept_extensions);
  if (!mime_types.empty()) {
    result.append(",\"gtk\":{\"mimeTypes\":");
    AppendJsonStringArray(&result, mime_types);
    result.push_back('}');
  }
  result.push_back('}');
  return result;
}

static bool ParseMuonFsDialogResultJson(const char* result_json,
                                        std::vector<std::string>* paths,
                                        std::string* error_message) {
  paths->clear();
  if (result_json == nullptr) {
    return true;
  }
  yyjson_read_err read_error = {};
  auto* document = yyjson_read_opts(
      const_cast<char*>(result_json), std::strlen(result_json),
      YYJSON_READ_NOFLAG, nullptr, &read_error);
  if (document == nullptr) {
    *error_message = "Native dialog returned invalid JSON";
    return false;
  }
  auto* root = yyjson_doc_get_root(document);
  if (!yyjson_is_arr(root)) {
    yyjson_doc_free(document);
    *error_message = "Native dialog returned a non-array result";
    return false;
  }
  size_t index = 0;
  size_t max = 0;
  yyjson_val* entry = nullptr;
  yyjson_arr_foreach(root, index, max, entry) {
    if (!yyjson_is_str(entry)) {
      yyjson_doc_free(document);
      *error_message = "Native dialog returned a non-string path";
      return false;
    }
    paths->push_back(std::string(yyjson_get_str(entry), yyjson_get_len(entry)));
  }
  yyjson_doc_free(document);
  return true;
}

static void CompleteCefFileDialog(
    void* raw_state,
    const char* result_json,
    const char* error_message) {
  auto state = std::unique_ptr<MuonCefFileDialogState>(
      static_cast<MuonCefFileDialogState*>(raw_state));
  if (!state) {
    return;
  }
  std::vector<std::string> paths;
  std::string parsed_error;
  if (error_message != nullptr) {
    parsed_error = error_message;
  } else if (!ParseMuonFsDialogResultJson(
                 result_json, &paths, &parsed_error)) {
  }
  CefPostTask(TID_UI, new CompleteCefFileDialogTask(
                          state->callback, std::move(paths),
                          std::move(parsed_error),
                          std::move(state->release_modal),
                          std::move(state->finish_pending)));
}

static uint32_t ReadMuonShortcutModifiers(const CefKeyEvent& event) {
  auto modifiers = uint32_t{0};
  if ((event.modifiers & EVENTFLAG_SHIFT_DOWN) != 0) {
    modifiers |= kMuonShortcutModifierShift;
  }
  if ((event.modifiers & EVENTFLAG_CONTROL_DOWN) != 0) {
    modifiers |= kMuonShortcutModifierControl;
  }
  if ((event.modifiers & EVENTFLAG_ALT_DOWN) != 0) {
    modifiers |= kMuonShortcutModifierAlt;
  }
  if ((event.modifiers & EVENTFLAG_COMMAND_DOWN) != 0) {
    modifiers |= kMuonShortcutModifierMeta;
  }
  return modifiers;
}

static bool MatchesShortcut(const MuonKeyboardShortcut& shortcut,
                            const CefKeyEvent& event) {
  if (!shortcut.enabled || event.windows_key_code != shortcut.windows_key_code) {
    return false;
  }
  if ((event.modifiers & EVENTFLAG_ALTGR_DOWN) != 0) {
    return false;
  }
  const auto event_modifiers = ReadMuonShortcutModifiers(event);
  if (event_modifiers == shortcut.modifiers) {
    return true;
  }
  if (!shortcut.accepts_shift_variant ||
      (shortcut.modifiers & kMuonShortcutModifierShift) != 0) {
    return false;
  }
  return event_modifiers ==
         (shortcut.modifiers | kMuonShortcutModifierShift);
}

static bool MatchesShortcutSpec(int windows_key_code,
                                uint32_t modifiers,
                                bool accepts_shift_variant,
                                const CefKeyEvent& event) {
  MuonKeyboardShortcut shortcut;
  shortcut.enabled = true;
  shortcut.windows_key_code = windows_key_code;
  shortcut.modifiers = modifiers;
  shortcut.accepts_shift_variant = accepts_shift_variant;
  return MatchesShortcut(shortcut, event);
}

static bool MatchesShortcutSpec(int windows_key_code,
                                uint32_t modifiers,
                                const CefKeyEvent& event) {
  return MatchesShortcutSpec(windows_key_code, modifiers, false, event);
}

static void MarkKeyboardShortcut(bool* is_keyboard_shortcut) {
  if (is_keyboard_shortcut != nullptr) {
    *is_keyboard_shortcut = true;
  }
}

static MuonLogLevel GetMuonLogLevelFromCefSeverity(cef_log_severity_t level) {
  switch (level) {
    case LOGSEVERITY_VERBOSE:
      return kMuonLogLevelDebug;
    case LOGSEVERITY_INFO:
    case LOGSEVERITY_DEFAULT:
      return kMuonLogLevelInfo;
    case LOGSEVERITY_WARNING:
      return kMuonLogLevelWarning;
    case LOGSEVERITY_ERROR:
      return kMuonLogLevelError;
    case LOGSEVERITY_FATAL:
      return kMuonLogLevelFatal;
    case LOGSEVERITY_DISABLE:
      return kMuonLogLevelInfo;
  }
  return kMuonLogLevelInfo;
}

static MuonBrowserContextMenuState CreateMuonContextMenuState(
    CefRefPtr<CefContextMenuParams> params) {
  MuonBrowserContextMenuState state;
  if (!params) {
    return state;
  }
  const auto type_flags = params->GetTypeFlags();
  const auto edit_flags = params->GetEditStateFlags();
  state.editable =
      params->IsEditable() || ((type_flags & CM_TYPEFLAG_EDITABLE) != 0);
  state.selection = ((type_flags & CM_TYPEFLAG_SELECTION) != 0) ||
                    !params->GetSelectionText().ToString().empty();
  state.link = ((type_flags & CM_TYPEFLAG_LINK) != 0) ||
               !params->GetLinkUrl().ToString().empty();
  state.image =
      params->GetMediaType() == CM_MEDIATYPE_IMAGE || params->HasImageContents();
  state.can_copy = ((edit_flags & CM_EDITFLAG_CAN_COPY) != 0) ||
                   state.selection;
  state.can_paste = (edit_flags & CM_EDITFLAG_CAN_PASTE) != 0;
  return state;
}

static std::vector<int> GetContextMenuCommandIds(
    CefRefPtr<CefMenuModel> model) {
  std::vector<int> command_ids;
  if (!model) {
    return command_ids;
  }
  const auto count = model->GetCount();
  command_ids.reserve(count);
  for (auto index = size_t{0}; index < count; ++index) {
    command_ids.push_back(model->GetCommandIdAt(index));
  }
  return command_ids;
}

static size_t GetContextMenuInsertionIndex(
    CefRefPtr<CefMenuModel> model,
    MuonBrowserContextMenuPlacement placement) {
  const auto command_ids = GetContextMenuCommandIds(model);
  auto index = GetMuonBrowserContextMenuInsertionIndex(placement, command_ids);
  if (model && index > model->GetCount()) {
    index = model->GetCount();
  }
  return index;
}

static void AppendJsonComma(std::string* json, bool* first) {
  if (*first) {
    *first = false;
    return;
  }
  json->push_back(',');
}

static void AppendJsonStringMember(std::string* json,
                                   bool* first,
                                   const char* key,
                                   const std::string& value) {
  AppendJsonComma(json, first);
  muon_internal::AppendJsonString(json, key);
  json->push_back(':');
  muon_internal::AppendJsonString(json, value);
}

static void AppendJsonIntMember(std::string* json,
                                bool* first,
                                const char* key,
                                int value) {
  AppendJsonComma(json, first);
  muon_internal::AppendJsonString(json, key);
  json->push_back(':');
  *json += std::to_string(value);
}

static void AppendJsonBoolMember(std::string* json,
                                 bool* first,
                                 const char* key,
                                 bool value) {
  AppendJsonComma(json, first);
  muon_internal::AppendJsonString(json, key);
  json->push_back(':');
  *json += value ? "true" : "false";
}

static std::string CreateContextMenuCommandDetailJson(
    CefRefPtr<CefContextMenuParams> params,
    const std::string& token,
    const std::string& id) {
  const auto state = CreateMuonContextMenuState(params);
  auto json = std::string("{");
  auto first = true;
  AppendJsonStringMember(&json, &first, "token", token);
  AppendJsonStringMember(&json, &first, "id", id);
  AppendJsonIntMember(&json, &first, "x", params ? params->GetXCoord() : 0);
  AppendJsonIntMember(&json, &first, "y", params ? params->GetYCoord() : 0);
  AppendJsonStringMember(&json, &first, "pageUrl",
                         params ? params->GetPageUrl().ToString() : "");
  AppendJsonStringMember(&json, &first, "frameUrl",
                         params ? params->GetFrameUrl().ToString() : "");
  AppendJsonStringMember(&json, &first, "linkUrl",
                         params ? params->GetLinkUrl().ToString() : "");
  AppendJsonStringMember(&json, &first, "sourceUrl",
                         params ? params->GetSourceUrl().ToString() : "");
  AppendJsonStringMember(
      &json, &first, "selectionText",
      params ? params->GetSelectionText().ToString() : "");
  AppendJsonBoolMember(&json, &first, "editable", state.editable);
  AppendJsonBoolMember(&json, &first, "selection", state.selection);
  AppendJsonBoolMember(&json, &first, "link", state.link);
  AppendJsonBoolMember(&json, &first, "image", state.image);
  AppendJsonBoolMember(&json, &first, "canCopy", state.can_copy);
  AppendJsonBoolMember(&json, &first, "canPaste", state.can_paste);
  json.push_back('}');
  return json;
}

static bool InsertContextMenuItem(CefRefPtr<CefMenuModel> model,
                                  size_t index,
                                  int command_id,
                                  const MuonBrowserContextMenuItem& item) {
  if (!model) {
    return false;
  }
  if (item.type == kMuonBrowserContextMenuItemSeparator) {
    return model->InsertSeparatorAt(index);
  }
  if (!model->InsertItemAt(index, command_id, item.label)) {
    return false;
  }
  model->SetEnabled(command_id, item.enabled);
  return true;
}

static const char* GetMuonBuiltinBrowserFunctionKindName(
    MuonBuiltinBrowserFunctionKind kind) {
  switch (kind) {
    case MuonBuiltinBrowserFunctionKind::Reload:
      return "Reload";
    case MuonBuiltinBrowserFunctionKind::HardReload:
      return "HardReload";
    case MuonBuiltinBrowserFunctionKind::ToggleFullscreen:
      return "ToggleFullscreen";
    case MuonBuiltinBrowserFunctionKind::EnterFullscreen:
      return "EnterFullscreen";
    case MuonBuiltinBrowserFunctionKind::ExitFullscreen:
      return "ExitFullscreen";
    case MuonBuiltinBrowserFunctionKind::ZoomIn:
      return "ZoomIn";
    case MuonBuiltinBrowserFunctionKind::ZoomOut:
      return "ZoomOut";
    case MuonBuiltinBrowserFunctionKind::ResetZoom:
      return "ResetZoom";
    case MuonBuiltinBrowserFunctionKind::Show:
      return "Show";
    case MuonBuiltinBrowserFunctionKind::Hide:
      return "Hide";
    case MuonBuiltinBrowserFunctionKind::Focus:
      return "Focus";
    case MuonBuiltinBrowserFunctionKind::Blur:
      return "Blur";
    case MuonBuiltinBrowserFunctionKind::Minimize:
      return "Minimize";
    case MuonBuiltinBrowserFunctionKind::Maximize:
      return "Maximize";
    case MuonBuiltinBrowserFunctionKind::Restore:
      return "Restore";
    case MuonBuiltinBrowserFunctionKind::SetTitleBarVisibility:
      return "SetTitleBarVisibility";
    case MuonBuiltinBrowserFunctionKind::SetTitleBarIcon:
      return "SetTitleBarIcon";
    case MuonBuiltinBrowserFunctionKind::GetWindowBounds:
      return "GetWindowBounds";
    case MuonBuiltinBrowserFunctionKind::AppGetCapabilities:
      return "AppGetCapabilities";
    case MuonBuiltinBrowserFunctionKind::AppGetState:
      return "AppGetState";
    case MuonBuiltinBrowserFunctionKind::AppWatchState:
      return "AppWatchState";
    case MuonBuiltinBrowserFunctionKind::GetFileDragCapabilities:
      return "GetFileDragCapabilities";
    case MuonBuiltinBrowserFunctionKind::WatchFileDrops:
      return "WatchFileDrops";
    case MuonBuiltinBrowserFunctionKind::SetWindowBounds:
      return "SetWindowBounds";
    case MuonBuiltinBrowserFunctionKind::SetContextMenuItems:
      return "SetContextMenuItems";
    case MuonBuiltinBrowserFunctionKind::ClearContextMenuItems:
      return "ClearContextMenuItems";
    case MuonBuiltinBrowserFunctionKind::CreateTray:
      return "CreateTray";
    case MuonBuiltinBrowserFunctionKind::SetTrayMenu:
      return "SetTrayMenu";
    case MuonBuiltinBrowserFunctionKind::SetTrayIcon:
      return "SetTrayIcon";
    case MuonBuiltinBrowserFunctionKind::SetTrayTooltip:
      return "SetTrayTooltip";
    case MuonBuiltinBrowserFunctionKind::RemoveTray:
      return "RemoveTray";
    case MuonBuiltinBrowserFunctionKind::Close:
      return "Close";
    case MuonBuiltinBrowserFunctionKind::Shutdown:
      return "Shutdown";
    case MuonBuiltinBrowserFunctionKind::Recycle:
      return "Recycle";
    case MuonBuiltinBrowserFunctionKind::None:
      return "None";
  }
  return "Unknown";
}

MuonClient::MuonClient(std::shared_ptr<MuonPluginRuntime> plugin_runtime,
                       std::shared_ptr<MuonCefRpcBridge> rpc_bridge,
                       std::shared_ptr<MuonNetworkPolicy> network_policy,
                       std::shared_ptr<MuonNetworkPolicy> plugin_page_policy,
                       std::map<std::string,
                                std::shared_ptr<MuonPluginPolicy>>
                           plugin_capability_policies,
                       std::shared_ptr<MuonNetworkPolicy>
                           unsafe_parent_access_policy,
                       std::function<bool(int32_t)> shutdown_requester,
                       std::shared_ptr<MuonAppStorage> app_storage,
                       const MuonBrowserConfig& browser_config,
                       MuonTitleBarManifest title_bar_manifest,
                       MuonTitleBarBackgroundColor title_bar_background_color,
                       bool has_initial_title_bar_icon,
                       MuonTitleBarIcon initial_title_bar_icon,
                       std::string linux_desktop_id)
    : browser_config_(browser_config),
      title_bar_manifest_(std::move(title_bar_manifest)),
      title_bar_background_color_(title_bar_background_color),
      linux_desktop_id_(std::move(linux_desktop_id)),
      has_initial_title_bar_icon_(has_initial_title_bar_icon),
      initial_title_bar_icon_(std::move(initial_title_bar_icon)),
      shutdown_requester_(std::move(shutdown_requester)),
      app_storage_(std::move(app_storage)),
      plugin_runtime_(std::move(plugin_runtime)),
      rpc_bridge_(std::move(rpc_bridge)),
      network_policy_(std::move(network_policy)),
      plugin_page_policy_(std::move(plugin_page_policy)),
      unsafe_parent_access_policy_(std::move(unsafe_parent_access_policy)) {
  if (rpc_bridge_) {
    rpc_bridge_->AttachFrameResolver(
        [this](const MuonRpcOwner& owner) { return ResolveRpcFrame(owner); });
  }
  auto routes = std::vector<MuonRpcFunctionRoute>{};
  if (plugin_runtime_) {
    routes.reserve(plugin_runtime_->GetFunctions().size());
    for (const auto& function : plugin_runtime_->GetFunctions()) {
      MuonRpcFunctionRoute route;
      route.function_id = function.id;
      route.public_path = CreateMuonFunctionPublicPath(function);
      const auto platform_route_id =
          plugin_runtime_->GetPlatformFunctionRouteId(function.id);
      route.kind = platform_route_id == 0
                       ? MuonRpcRouteKind::Plugin
                       : MuonRpcRouteKind::Platform;
      routes.push_back(std::move(route));
    }
  }
  MuonRpcHostServices rpc_services;
  rpc_services.invoke_plugin =
      [this](const MuonRpcCallRequest& request,
             MuonRpcHostCompletion completion) {
        InvokeRpcPlugin(request, std::move(completion));
      };
  rpc_services.invoke_platform =
      [this](const MuonRpcCallRequest& request,
             MuonRpcHostCompletion completion) {
        InvokeRpcPlatform(request, std::move(completion));
      };
  rpc_services.cancel_call = [](const MuonRpcCallCancel&) {};
  rpc_services.release_plugin_proxy =
      [this](const MuonRpcPluginProxyRelease& release) {
        if (plugin_runtime_) {
          plugin_runtime_->ReleasePluginFunctionProxy(release);
        }
      };
  rpc_services.release_context =
      [this](const MuonRpcContextReleased& release) {
        if (plugin_runtime_) {
          plugin_runtime_->ReleaseFunctionContext(release);
        }
      };
  rpc_services.send_result =
      [this](const MuonRpcCallResult& result) { SendRpcResult(result); };
  const auto rpc_mode =
      browser_config_.plugin.mode == kMuonBrowserPluginModeValidate
          ? MuonRpcHostMode::Validate
          : MuonRpcHostMode::Simple;
  auto rpc_error = std::string{};
  if (!CreateMuonRpcHost(rpc_mode, routes, plugin_capability_policies,
                         std::move(rpc_services), &rpc_host_, &rpc_error)) {
    LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelError,
                   "Failed to initialize muon RPC host: " + rpc_error);
  }
  tray_service_ = CreateMuonBrowserTrayService(linux_desktop_id_);
  std::string tray_icon_error;
  if (has_initial_title_bar_icon_ &&
      LoadMuonBrowserTrayIconFromTitleBarIcon(
          initial_title_bar_icon_, "initial title bar icon",
          &default_title_bar_tray_icon_, &tray_icon_error)) {
    has_default_title_bar_tray_icon_ = true;
  } else {
    MuonTitleBarIcon default_title_bar_icon;
    if (LoadDefaultMuonTitleBarIcon(&default_title_bar_icon,
                                    &tray_icon_error) &&
        LoadMuonBrowserTrayIconFromTitleBarIcon(
            default_title_bar_icon, "embedded default title bar icon",
            &default_title_bar_tray_icon_, &tray_icon_error)) {
      has_default_title_bar_tray_icon_ = true;
    } else {
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelWarning,
                     tray_icon_error);
    }
  }
  std::ostringstream log;
  log << "MuonClient ctor this=" << FormatMuonCloseDebugPointer(this)
      << " titlebar_custom="
      << FormatMuonCloseDebugBool(IsCustomMuonTitleBar(title_bar_manifest_))
      << " has_initial_title_bar_icon="
      << FormatMuonCloseDebugBool(has_initial_title_bar_icon_);
  AppendMuonCloseDebugLog(log.str());
}

MuonClient::~MuonClient() {
  if (rpc_bridge_) {
    rpc_bridge_->DetachFrameResolver();
  }
}

CefRefPtr<CefLifeSpanHandler> MuonClient::GetLifeSpanHandler() {
  return this;
}

CefRefPtr<CefDisplayHandler> MuonClient::GetDisplayHandler() {
  return this;
}

CefRefPtr<CefContextMenuHandler> MuonClient::GetContextMenuHandler() {
  return this;
}

CefRefPtr<CefCommandHandler> MuonClient::GetCommandHandler() {
  return this;
}

CefRefPtr<CefKeyboardHandler> MuonClient::GetKeyboardHandler() {
  return this;
}

CefRefPtr<CefDialogHandler> MuonClient::GetDialogHandler() {
  return this;
}

CefRefPtr<CefDragHandler> MuonClient::GetDragHandler() {
  return this;
}

CefRefPtr<CefFrameHandler> MuonClient::GetFrameHandler() {
  return this;
}

CefRefPtr<CefPermissionHandler> MuonClient::GetPermissionHandler() {
  return this;
}

bool MuonClient::OnShowPermissionPrompt(
    CefRefPtr<CefBrowser> browser,
    uint64_t prompt_id,
    const CefString& requesting_origin,
    uint32_t requested_permissions,
    CefRefPtr<CefPermissionPromptCallback> callback) {
  CEF_REQUIRE_UI_THREAD();
  (void)browser;
  (void)prompt_id;
  if (!network_policy_ || !callback) {
    return false;
  }
  const auto decision = network_policy_->GetLocalAccessPermissionDecision(
      requesting_origin.ToString(), requested_permissions);
  if (decision == MuonLocalAccessPermissionDecision::kUnhandled) {
    return false;
  }
  callback->Continue(decision == MuonLocalAccessPermissionDecision::kAccept
                         ? CEF_PERMISSION_RESULT_ACCEPT
                         : CEF_PERMISSION_RESULT_DENY);
  return true;
}

CefRefPtr<CefRequestHandler> MuonClient::GetRequestHandler() {
  return this;
}

CefRefPtr<CefResourceRequestHandler> MuonClient::GetResourceRequestHandler(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefFrame> frame,
    CefRefPtr<CefRequest> request,
    bool is_navigation,
    bool is_download,
    const CefString& request_initiator,
    bool& disable_default_handling) {
  disable_default_handling = false;
  const auto is_top_level_navigation =
      is_navigation && (!frame || frame->IsMain());
  return CreateMuonNetworkResourceRequestHandler(
      network_policy_, is_top_level_navigation, request_initiator.ToString());
}

bool MuonClient::OnBeforeBrowse(CefRefPtr<CefBrowser> browser,
                                CefRefPtr<CefFrame> frame,
                                CefRefPtr<CefRequest> request,
                                bool user_gesture,
                                bool is_redirect) {
  CEF_REQUIRE_UI_THREAD();
  (void)request;
  (void)user_gesture;
  (void)is_redirect;

  if (browser && frame && frame->IsMain()) {
    ClearContextMenuRegistrationForBrowser(browser->GetIdentifier());
    ClearTrayRegistrationsForBrowser(browser->GetIdentifier());
  }
  if (IsCustomMuonTitleBar(title_bar_manifest_) && frame && frame->IsMain()) {
    CefRefPtr<CefBrowserView> browser_view;
    CefRefPtr<CefWindow> window;
    std::string error_message;
    if (GetBrowserViewAndWindow(browser, &browser_view, &window,
                                &error_message)) {
      SetRegisteredMuonPageDraggableRegions(window, browser_view, {});
    }
  }
  return false;
}

bool MuonClient::OnBeforePopup(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefFrame> frame,
    int popup_id,
    const CefString& target_url,
    const CefString& target_frame_name,
    CefLifeSpanHandler::WindowOpenDisposition target_disposition,
    bool user_gesture,
    const CefPopupFeatures& popupFeatures,
    CefWindowInfo& windowInfo,
    CefRefPtr<CefClient>& client,
    CefBrowserSettings& settings,
    CefRefPtr<CefDictionaryValue>& extra_info,
    bool* no_javascript_access) {
  CEF_REQUIRE_UI_THREAD();
  (void)browser;
  (void)frame;
  (void)popup_id;
  (void)target_frame_name;
  (void)target_disposition;
  (void)user_gesture;
  (void)popupFeatures;
  (void)windowInfo;

  const auto url = target_url.ToString();
  const auto has_known_target_url = IsPopupTargetUrlKnown(url);
  const auto is_network_allowed_target =
      !has_known_target_url || !network_policy_ ||
      network_policy_->IsAllowedRequest(url, true, "");
  {
    std::ostringstream log;
    log << "MuonClient OnBeforePopup browser="
        << FormatMuonCloseDebugPointer(browser.get())
        << " browser_id=" << (browser ? browser->GetIdentifier() : 0)
        << " popup_id=" << popup_id
        << " target_url=" << url
        << " has_known_target_url="
        << FormatMuonCloseDebugBool(has_known_target_url)
        << " is_network_allowed_target="
        << FormatMuonCloseDebugBool(is_network_allowed_target)
        << " tracked=" << browsers_by_id_.size();
    AppendMuonCloseDebugLog(log.str());
  }

  client = this;
  if (plugin_runtime_) {
    extra_info = CreateMuonRendererMetadata(plugin_runtime_->GetNamespaces(),
                                            plugin_runtime_->GetFunctions());
    WriteMuonRendererUrlHint(extra_info, url);
  }
  ApplyMuonBrowserBackgroundColor(settings, browser_config_.background_color);

  const auto cef_requests_no_javascript_access =
      no_javascript_access != nullptr && *no_javascript_access;
  const auto allows_opener_access =
      is_network_allowed_target && has_known_target_url &&
      unsafe_parent_access_policy_ &&
      unsafe_parent_access_policy_->IsAllowedUrl(url) &&
      !cef_requests_no_javascript_access;
  if (allows_opener_access) {
    AppendMuonCloseDebugLog(
        "MuonClient OnBeforePopup allow_cef_default reason=opener_access");
    if (no_javascript_access != nullptr) {
      *no_javascript_access = false;
    }
    return false;
  }

  CefRefPtr<CefDictionaryValue> detached_extra_info;
  if (plugin_runtime_) {
    detached_extra_info =
        CreateMuonRendererMetadata(plugin_runtime_->GetNamespaces(),
                                   plugin_runtime_->GetFunctions());
    if (has_known_target_url) {
      WriteMuonRendererUrlHint(detached_extra_info, url);
    }
  }
  CefRefPtr<MuonBrowserShortcutHandler> shortcut_handler(this);
  auto* close_handler = static_cast<MuonWindowCloseHandler*>(this);
  AppendMuonCloseDebugLog(
      "MuonClient OnBeforePopup post DetachedPopupTask");
  CefPostTask(TID_UI, new OpenMuonDetachedPopupTask(
                          client, shortcut_handler, close_handler, url,
                          browser_config_.background_color,
                          detached_extra_info,
                          browser_config_.initial_title_bar_visibility,
                          title_bar_manifest_, title_bar_background_color_,
                          linux_desktop_id_));
  return true;
}

void MuonClient::ActivateNotificationWindow(std::string startup_id) {
  CEF_REQUIRE_UI_THREAD();
  if (message_loop_quit_requested_) return;
  notification_activation_pending_ = true;
  notification_startup_id_ = std::move(startup_id);
  // Prefer the application's original window, then a surviving popup if the
  // original has closed. Never create another browser for an OS interaction.
  for (const auto popup : {false, true}) {
    for (const auto& [id, browser] : browsers_by_id_) {
      if (!browser || browser->IsPopup() != popup) continue;
      CefRefPtr<CefBrowserView> view;
      CefRefPtr<CefWindow> window;
      std::string error;
      if (!GetBrowserViewAndWindow(browser, &view, &window, &error) || window->IsClosed()) continue;
      notification_activation_pending_ = false;
#if defined(OS_LINUX)
      if (PresentMuonModalDialog(window)) return;
#endif
      if (window->IsMinimized()) window->Restore();
      window->Show();
      window->Activate();
#if defined(OS_LINUX)
      const auto backend = ResolveMuonLinuxDisplayBackend(
          GetMuonStartupCommandLine(), std::getenv("XDG_SESSION_TYPE"),
          std::getenv("WAYLAND_DISPLAY"), std::getenv("DISPLAY"));
      if (backend == kMuonLinuxDisplayBackendX11)
        muon_ui_notification_activate_x11(window->GetWindowHandle(),
                                          notification_startup_id_.c_str());
#endif
      notification_startup_id_.clear();
      view->RequestFocus();
      return;
    }
  }
}

void MuonClient::SignalActivation() {
  ActivateNotificationWindow({});
  for (const auto& [id, browser] : browsers_by_id_) {
    if (!browser || !browser->IsValid()) continue;
    const auto frame = browser->GetMainFrame();
    if (frame && frame->IsValid())
      frame->ExecuteJavaScript(
          "globalThis.dispatchEvent(new Event('muon-activation-change'))", "", 0);
  }
}

void MuonClient::NotifyAppStateChanged() {
  for (const auto& [id, browser] : browsers_by_id_) {
    if (!browser || !browser->IsValid()) continue;
    const auto frame = browser->GetMainFrame();
    if (frame && frame->IsValid())
      frame->ExecuteJavaScript(
          "globalThis.dispatchEvent(new Event('muon-app-state-change'))", "", 0);
  }
}

void MuonClient::OnAfterCreated(CefRefPtr<CefBrowser> browser) {
  CEF_REQUIRE_UI_THREAD();
  {
    std::ostringstream log;
    log << "MuonClient OnAfterCreated begin this="
        << FormatMuonCloseDebugPointer(this)
        << " browser=" << FormatMuonCloseDebugPointer(browser.get())
        << " browser_id=" << (browser ? browser->GetIdentifier() : 0)
        << " tracked_before=" << browsers_by_id_.size()
        << " quit_requested="
        << FormatMuonCloseDebugBool(message_loop_quit_requested_);
    AppendMuonCloseDebugLog(log.str());
  }
  browsers_by_id_[browser->GetIdentifier()] = browser;
  NotifyMuonLauncherStarted();
  NotifyAppStateChanged();
  const auto browser_view = CefBrowserView::GetForBrowser(browser);
  if (browser_view) {
    RegisterMuonTitleBarBrowserViewBrowser(
        browser_view, browser->GetIdentifier());
  }
  RestoreInitialTitleBarIconForBrowser(
      browser, BeginTitleBarIconUpdateForBrowser(browser->GetIdentifier()));
  if (!message_loop_quit_requested_) {
    quit_message_loop_after_pending_fs_dialogs_ = false;
    quit_message_loop_after_pending_fs_dialogs_browser_id_ = 0;
  }
  if (notification_activation_pending_)
    ActivateNotificationWindow(std::move(notification_startup_id_));
  {
    std::ostringstream log;
    log << "MuonClient OnAfterCreated end this="
        << FormatMuonCloseDebugPointer(this)
        << " browser=" << FormatMuonCloseDebugPointer(browser.get())
        << " browser_id=" << browser->GetIdentifier()
        << " browser_view="
        << FormatMuonCloseDebugPointer(browser_view.get())
        << " tracked_after=" << browsers_by_id_.size()
        << " quit_requested="
        << FormatMuonCloseDebugBool(message_loop_quit_requested_);
    AppendMuonCloseDebugLog(log.str());
  }
}

void MuonClient::ReleaseFunctionBrowserState(int browser_id) {
  CEF_REQUIRE_UI_THREAD();
  if (browser_id <= 0) {
    return;
  }
  if (HasPendingKeepAliveFsDialogCallForBrowser(browser_id)) {
    deferred_function_browser_releases_.insert(browser_id);
    return;
  }
  ReleaseFunctionBrowserStateNow(browser_id);
}

void MuonClient::ReleaseFunctionBrowserStateNow(int browser_id) {
  CEF_REQUIRE_UI_THREAD();
  if (browser_id <= 0) {
    return;
  }
  deferred_function_browser_releases_.erase(browser_id);
  deferred_function_frame_releases_.erase(browser_id);
  if (plugin_runtime_) {
    plugin_runtime_->ReleaseFunctionBrowser(browser_id);
  }
  const auto belongs_to_browser = [browser_id](
                                      const MuonRpcOwner&
                                          context) {
    return context.browser_id == browser_id;
  };
  for (auto iterator = pending_plugin_calls_.begin();
       iterator != pending_plugin_calls_.end();) {
    if (belongs_to_browser(iterator->second.context)) {
      iterator = pending_plugin_calls_.erase(iterator);
    } else {
      ++iterator;
    }
  }
  for (auto iterator = pending_plugin_call_payloads_.begin();
       iterator != pending_plugin_call_payloads_.end();) {
    if (belongs_to_browser(iterator->second.context)) {
      iterator = pending_plugin_call_payloads_.erase(iterator);
    } else {
      ++iterator;
    }
  }
  for (auto iterator = pending_renderer_function_result_messages_.begin();
       iterator != pending_renderer_function_result_messages_.end();) {
    if (belongs_to_browser(iterator->second.context)) {
      iterator = pending_renderer_function_result_messages_.erase(iterator);
    } else {
      ++iterator;
    }
  }
  for (auto iterator = pending_renderer_function_result_payloads_.begin();
       iterator != pending_renderer_function_result_payloads_.end();) {
    if (belongs_to_browser(iterator->second.result.context)) {
      iterator = pending_renderer_function_result_payloads_.erase(iterator);
    } else {
      ++iterator;
    }
  }
}

void MuonClient::ReleaseFunctionFrameState(int browser_id,
                                           const std::string& frame_id) {
  CEF_REQUIRE_UI_THREAD();
  if (browser_id <= 0 || frame_id.empty()) {
    return;
  }
  if (HasPendingKeepAliveFsDialogCallForBrowser(browser_id)) {
    deferred_function_frame_releases_[browser_id].insert(frame_id);
    return;
  }
  ReleaseFunctionFrameStateNow(browser_id, frame_id);
}

void MuonClient::ReleaseFunctionFrameStateNow(int browser_id,
                                              const std::string& frame_id) {
  CEF_REQUIRE_UI_THREAD();
  if (browser_id <= 0 || frame_id.empty()) {
    return;
  }
  if (plugin_runtime_) {
    plugin_runtime_->ReleaseFunctionFrame(browser_id, frame_id);
  }
  const auto belongs_to_frame =
      [browser_id, &frame_id](const MuonRpcOwner& context) {
        return context.browser_id == browser_id && context.frame_id == frame_id;
      };
  for (auto iterator = pending_plugin_calls_.begin();
       iterator != pending_plugin_calls_.end();) {
    if (belongs_to_frame(iterator->second.context)) {
      iterator = pending_plugin_calls_.erase(iterator);
    } else {
      ++iterator;
    }
  }
  for (auto iterator = pending_plugin_call_payloads_.begin();
       iterator != pending_plugin_call_payloads_.end();) {
    if (belongs_to_frame(iterator->second.context)) {
      iterator = pending_plugin_call_payloads_.erase(iterator);
    } else {
      ++iterator;
    }
  }
  for (auto iterator = pending_renderer_function_result_messages_.begin();
       iterator != pending_renderer_function_result_messages_.end();) {
    if (belongs_to_frame(iterator->second.context)) {
      iterator = pending_renderer_function_result_messages_.erase(iterator);
    } else {
      ++iterator;
    }
  }
  for (auto iterator = pending_renderer_function_result_payloads_.begin();
       iterator != pending_renderer_function_result_payloads_.end();) {
    if (belongs_to_frame(iterator->second.result.context)) {
      iterator = pending_renderer_function_result_payloads_.erase(iterator);
    } else {
      ++iterator;
    }
  }
}

bool MuonClient::HasPendingKeepAliveFsDialogCallForBrowser(
    int browser_id) const {
  if (browser_id <= 0) {
    return false;
  }
  const auto pending =
      pending_keep_alive_fs_dialog_calls_by_browser_.find(browser_id);
  return pending != pending_keep_alive_fs_dialog_calls_by_browser_.end() &&
         pending->second > 0;
}

void MuonClient::FlushDeferredFunctionReleasesForBrowser(int browser_id) {
  CEF_REQUIRE_UI_THREAD();
  if (browser_id <= 0 ||
      HasPendingKeepAliveFsDialogCallForBrowser(browser_id)) {
    return;
  }

  const auto browser_release =
      deferred_function_browser_releases_.find(browser_id);
  if (browser_release != deferred_function_browser_releases_.end()) {
    ReleaseFunctionBrowserStateNow(browser_id);
    return;
  }

  auto frame_release = deferred_function_frame_releases_.find(browser_id);
  if (frame_release == deferred_function_frame_releases_.end()) {
    return;
  }
  auto frame_ids = std::vector<std::string>(
      frame_release->second.begin(), frame_release->second.end());
  deferred_function_frame_releases_.erase(frame_release);
  for (const auto& frame_id : frame_ids) {
    ReleaseFunctionFrameStateNow(browser_id, frame_id);
  }
}

void MuonClient::OnBeforeClose(CefRefPtr<CefBrowser> browser) {
  CEF_REQUIRE_UI_THREAD();
  const auto browser_id = browser->GetIdentifier();
  {
    std::ostringstream log;
    log << "MuonClient OnBeforeClose begin this="
        << FormatMuonCloseDebugPointer(this)
        << " browser=" << FormatMuonCloseDebugPointer(browser.get())
        << " browser_id=" << browser_id
        << " tracked_before=" << browsers_by_id_.size()
        << " has_browser="
        << FormatMuonCloseDebugBool(
               browsers_by_id_.find(browser_id) != browsers_by_id_.end())
        << " pending_fs=" << pending_fs_dialog_calls_
        << " quit_requested="
        << FormatMuonCloseDebugBool(message_loop_quit_requested_);
    AppendMuonCloseDebugLog(log.str());
  }
  ClearModalBrowserViewDisable(browser_id, false);
  muon_ui_fs_dialogs_cancel_owner_browser(browser_id);
  if (plugin_runtime_) {
    plugin_runtime_->CancelPlatformOperationsForOwner(browser_id);
  }
  ReleaseFunctionBrowserState(browser_id);
  const auto pending_favicon_request =
      pending_favicon_requests_.find(browser_id);
  if (pending_favicon_request != pending_favicon_requests_.end() &&
      pending_favicon_request->second) {
    pending_favicon_request->second->Cancel();
  }
  pending_favicon_requests_.erase(browser_id);
  title_bar_icon_update_generations_.erase(browser_id);
  title_bar_tray_icons_by_browser_.erase(browser_id);
  close_windows_after_pending_fs_dialogs_.erase(browser_id);
  close_windows_after_keep_alive_fs_dialogs_.erase(browser_id);
  ClearContextMenuRegistrationForBrowser(browser_id);
  ClearTrayRegistrationsForBrowser(browser_id);
  browsers_by_id_.erase(browser_id);
  NotifyAppStateChanged();
  {
    std::ostringstream log;
    log << "MuonClient OnBeforeClose after_erase this="
        << FormatMuonCloseDebugPointer(this)
        << " browser_id=" << browser_id
        << " tracked_after=" << browsers_by_id_.size()
        << " pending_fs=" << pending_fs_dialog_calls_
        << " quit_requested="
        << FormatMuonCloseDebugBool(message_loop_quit_requested_);
    AppendMuonCloseDebugLog(log.str());
  }
  QuitMessageLoopWhenIdle();
}

void MuonClient::OnRenderProcessTerminated(
    CefRefPtr<CefBrowser> browser,
    TerminationStatus status,
    int error_code,
    const CefString& error_string) {
  CEF_REQUIRE_UI_THREAD();
  (void)status;
  (void)error_code;
  (void)error_string;
  if (!browser) {
    return;
  }
  const auto browser_id = browser->GetIdentifier();
  if (plugin_runtime_) {
    plugin_runtime_->CancelPlatformOperationsForOwner(browser_id);
  }
  ReleaseFunctionBrowserState(browser_id);
}

void MuonClient::OnFrameDestroyed(CefRefPtr<CefBrowser> browser,
                                  CefRefPtr<CefFrame> frame) {
  CEF_REQUIRE_UI_THREAD();
  if (!browser || !frame) {
    return;
  }
  ReleaseFunctionFrameState(
      browser->GetIdentifier(), frame->GetIdentifier().ToString());
}

void MuonClient::BeginPendingFsDialogCall(
    int browser_id,
    PendingFsDialogPolicy policy) {
  CEF_REQUIRE_UI_THREAD();
  pending_fs_dialog_calls_ += 1;
  if (policy == PendingFsDialogPolicy::CancelOnOwnerClose && browser_id > 0) {
    pending_fs_dialog_calls_by_browser_[browser_id] += 1;
  } else if (policy == PendingFsDialogPolicy::KeepAliveOnly &&
             browser_id > 0) {
    pending_keep_alive_fs_dialog_calls_by_browser_[browser_id] += 1;
  }
}

void MuonClient::EndPendingFsDialogCall(
    int browser_id,
    PendingFsDialogPolicy policy) {
  CEF_REQUIRE_UI_THREAD();
  {
    std::ostringstream log;
    log << "MuonClient EndPendingFsDialogCall begin this="
        << FormatMuonCloseDebugPointer(this)
        << " browser_id=" << browser_id
        << " pending_before=" << pending_fs_dialog_calls_
        << " tracked=" << browsers_by_id_.size()
        << " quit_after_pending="
        << FormatMuonCloseDebugBool(quit_message_loop_after_pending_fs_dialogs_)
        << " quit_after_pending_browser_id="
        << quit_message_loop_after_pending_fs_dialogs_browser_id_;
    AppendMuonCloseDebugLog(log.str());
  }
  if (pending_fs_dialog_calls_ > 0) {
    pending_fs_dialog_calls_ -= 1;
  }
  if (policy == PendingFsDialogPolicy::CancelOnOwnerClose && browser_id > 0) {
    const auto iterator =
        pending_fs_dialog_calls_by_browser_.find(browser_id);
    if (iterator != pending_fs_dialog_calls_by_browser_.end()) {
      iterator->second -= 1;
      if (iterator->second <= 0) {
        pending_fs_dialog_calls_by_browser_.erase(iterator);
      }
    }
  } else if (policy == PendingFsDialogPolicy::KeepAliveOnly &&
             browser_id > 0) {
    const auto iterator =
        pending_keep_alive_fs_dialog_calls_by_browser_.find(browser_id);
    if (iterator != pending_keep_alive_fs_dialog_calls_by_browser_.end()) {
      iterator->second -= 1;
      if (iterator->second <= 0) {
        pending_keep_alive_fs_dialog_calls_by_browser_.erase(iterator);
      }
    }
  }
  CefRefPtr<CefWindow> close_window_after_pending;
  if (policy == PendingFsDialogPolicy::CancelOnOwnerClose && browser_id > 0 &&
      !HasPendingFsDialogCallForBrowser(browser_id)) {
    const auto close_iterator =
        close_windows_after_pending_fs_dialogs_.find(browser_id);
    if (close_iterator != close_windows_after_pending_fs_dialogs_.end()) {
      close_window_after_pending = close_iterator->second;
      close_windows_after_pending_fs_dialogs_.erase(close_iterator);
    }
  } else if (policy == PendingFsDialogPolicy::KeepAliveOnly && browser_id > 0 &&
             !HasPendingKeepAliveFsDialogCallForBrowser(browser_id)) {
    const auto close_iterator =
        close_windows_after_keep_alive_fs_dialogs_.find(browser_id);
    if (close_iterator != close_windows_after_keep_alive_fs_dialogs_.end()) {
      close_window_after_pending = close_iterator->second;
      close_windows_after_keep_alive_fs_dialogs_.erase(close_iterator);
    }
  }
  if (close_window_after_pending && close_window_after_pending->IsValid()) {
    std::ostringstream log;
    log << "MuonClient EndPendingFsDialogCall retry_window_close browser_id="
        << browser_id
        << " window="
        << FormatMuonCloseDebugPointer(close_window_after_pending.get());
    AppendMuonCloseDebugLog(log.str());
    close_window_after_pending->Close();
  }
  if (policy == PendingFsDialogPolicy::KeepAliveOnly && browser_id > 0 &&
      !browsers_by_id_.empty()) {
    FlushDeferredFunctionReleasesForBrowser(browser_id);
  }
  if (pending_fs_dialog_calls_ == 0) {
    if (quit_message_loop_after_pending_fs_dialogs_) {
      auto has_other_browser = false;
      for (const auto& browser_entry : browsers_by_id_) {
        if (browser_entry.first !=
            quit_message_loop_after_pending_fs_dialogs_browser_id_) {
          has_other_browser = true;
          break;
        }
      }
      quit_message_loop_after_pending_fs_dialogs_ = false;
      quit_message_loop_after_pending_fs_dialogs_browser_id_ = 0;
      if (!has_other_browser) {
        RequestMessageLoopQuit(true);
        return;
      }
      QuitMessageLoopWhenIdle();
      return;
    }
    QuitMessageLoopWhenIdle();
  }
  {
    std::ostringstream log;
    log << "MuonClient EndPendingFsDialogCall end this="
        << FormatMuonCloseDebugPointer(this)
        << " browser_id=" << browser_id
        << " pending_after=" << pending_fs_dialog_calls_
        << " tracked=" << browsers_by_id_.size()
        << " quit_after_pending="
        << FormatMuonCloseDebugBool(quit_message_loop_after_pending_fs_dialogs_)
        << " quit_after_pending_browser_id="
        << quit_message_loop_after_pending_fs_dialogs_browser_id_;
    AppendMuonCloseDebugLog(log.str());
  }
}

bool MuonClient::RequestCloseAfterPendingFsDialog(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefWindow> window) {
  CEF_REQUIRE_UI_THREAD();
  if (!browser || !window) {
    return false;
  }
  const auto browser_id = browser->GetIdentifier();
  if (!HasPendingFsDialogCallForBrowser(browser_id)) {
    return false;
  }
  close_windows_after_pending_fs_dialogs_[browser_id] = window;
  ClearModalBrowserViewDisable(browser_id, false);
  if (plugin_runtime_) {
    plugin_runtime_->CancelPlatformOperationsForOwner(browser_id);
  }
  muon_ui_fs_dialogs_cancel_owner_browser(browser_id);
  std::ostringstream log;
  log << "MuonClient RequestCloseAfterPendingFsDialog browser_id="
      << browser_id
      << " window=" << FormatMuonCloseDebugPointer(window.get())
      << " pending_fs=" << pending_fs_dialog_calls_;
  AppendMuonCloseDebugLog(log.str());
  return true;
}

bool MuonClient::RequestCloseAfterKeepAliveFsDialog(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefWindow> window) {
  CEF_REQUIRE_UI_THREAD();
  if (!browser || !window) {
    return false;
  }
  const auto browser_id = browser->GetIdentifier();
  if (!HasPendingKeepAliveFsDialogCallForBrowser(browser_id)) {
    return false;
  }
  close_windows_after_keep_alive_fs_dialogs_[browser_id] = window;
  if (window->IsValid()) {
    window->Hide();
  }
  std::ostringstream log;
  log << "MuonClient RequestCloseAfterKeepAliveFsDialog browser_id="
      << browser_id
      << " window=" << FormatMuonCloseDebugPointer(window.get())
      << " pending_fs=" << pending_fs_dialog_calls_;
  AppendMuonCloseDebugLog(log.str());
  return true;
}

bool MuonClient::HasPendingFsDialogCallForBrowser(int browser_id) const {
  CEF_REQUIRE_UI_THREAD();
  const auto pending = pending_fs_dialog_calls_by_browser_.find(browser_id);
  return pending != pending_fs_dialog_calls_by_browser_.end() &&
         pending->second > 0;
}

void MuonClient::RequestMessageLoopQuit(bool post_task) {
  CEF_REQUIRE_UI_THREAD();
#if defined(__APPLE__)
  // A plugin may finish stopping inside a CFRunLoop source. Return from that
  // callback before asking CEF to unwind its own application message loop.
  post_task = true;
#endif
  {
    std::ostringstream log;
    log << "MuonClient RequestMessageLoopQuit enter this="
        << FormatMuonCloseDebugPointer(this)
        << " post_task=" << FormatMuonCloseDebugBool(post_task)
        << " already_requested="
        << FormatMuonCloseDebugBool(message_loop_quit_requested_)
        << " tracked=" << browsers_by_id_.size()
        << " pending_fs=" << pending_fs_dialog_calls_;
    AppendMuonCloseDebugLog(log.str());
  }
  if (message_loop_quit_requested_) {
    return;
  }
  message_loop_quit_requested_ = true;
  if (plugin_runtime_) {
    auto self = CefRefPtr<MuonClient>(this);
    plugin_runtime_->Stop([self, post_task]() {
      self->CompleteMessageLoopQuitRequest(post_task);
    });
    return;
  }
  CompleteMessageLoopQuitRequest(post_task);
}

void MuonClient::CompleteMessageLoopQuitRequest(bool post_task) {
  CEF_REQUIRE_UI_THREAD();
  if (post_task) {
    AppendMuonCloseDebugLog(
        "MuonClient RequestMessageLoopQuit post QuitMessageLoopTask");
    CefPostTask(TID_UI, new QuitMuonMessageLoopTask());
    return;
  }
  QuitMuonMessageLoopOnce("MuonClient RequestMessageLoopQuit direct");
}

void MuonClient::QuitMessageLoopWhenIdle() {
  CEF_REQUIRE_UI_THREAD();
  {
    std::ostringstream log;
    log << "MuonClient QuitWhenIdle enter this="
        << FormatMuonCloseDebugPointer(this)
        << " tracked=" << browsers_by_id_.size()
        << " pending_fs=" << pending_fs_dialog_calls_
        << " quit_requested="
        << FormatMuonCloseDebugBool(message_loop_quit_requested_);
    AppendMuonCloseDebugLog(log.str());
  }
  if (!browsers_by_id_.empty() || message_loop_quit_requested_) {
    AppendMuonCloseDebugLog(
        "MuonClient QuitWhenIdle return reason=busy_or_already_requested");
    return;
  }
  if (pending_fs_dialog_calls_ > 0) {
    quit_message_loop_after_pending_fs_dialogs_ = true;
    quit_message_loop_after_pending_fs_dialogs_browser_id_ = 0;
    AppendMuonCloseDebugLog(
        "MuonClient QuitWhenIdle defer reason=pending_fs_dialogs");
    return;
  }
  quit_message_loop_after_pending_fs_dialogs_ = false;
  quit_message_loop_after_pending_fs_dialogs_browser_id_ = 0;
  AppendMuonCloseDebugLog(
      "MuonClient QuitWhenIdle request_quit reason=no_tracked_browsers");
  RequestMessageLoopQuit(false);
}

bool MuonClient::PrepareShutdown(
    int32_t exit_code,
    std::vector<CefRefPtr<CefBrowser>>* browsers,
    bool* should_start_shutdown,
    std::string* error_message) {
  CEF_REQUIRE_UI_THREAD();
  {
    std::ostringstream log;
    log << "MuonClient PrepareShutdown begin this="
        << FormatMuonCloseDebugPointer(this)
        << " exit_code=" << exit_code
        << " tracked=" << browsers_by_id_.size()
        << " shutdown_started="
        << FormatMuonCloseDebugBool(shutdown_started_)
        << " quit_requested="
        << FormatMuonCloseDebugBool(message_loop_quit_requested_);
    AppendMuonCloseDebugLog(log.str());
  }
  if (browsers == nullptr || should_start_shutdown == nullptr ||
      error_message == nullptr) {
    return false;
  }
  browsers->clear();
  *should_start_shutdown = false;
  error_message->clear();
  if (shutdown_started_) {
    return true;
  }
  if (!shutdown_requester_) {
    *error_message = "muon shutdown is unavailable";
    return false;
  }
  if (!shutdown_requester_(exit_code)) {
    *error_message = "muon shutdown was not accepted";
    return false;
  }

  shutdown_started_ = true;
  *should_start_shutdown = true;
  for (const auto& browser_entry : browsers_by_id_) {
    browsers->push_back(browser_entry.second);
  }
  {
    std::ostringstream log;
    log << "MuonClient PrepareShutdown end this="
        << FormatMuonCloseDebugPointer(this)
        << " exit_code=" << exit_code
        << " should_start_shutdown="
        << FormatMuonCloseDebugBool(*should_start_shutdown)
        << " browsers_to_close=" << browsers->size();
    AppendMuonCloseDebugLog(log.str());
  }
  return true;
}

uint64_t MuonClient::BeginTitleBarIconUpdateForBrowser(int browser_id) {
  if (browser_id <= 0) {
    return 0;
  }
  const auto pending_favicon_request =
      pending_favicon_requests_.find(browser_id);
  if (pending_favicon_request != pending_favicon_requests_.end() &&
      pending_favicon_request->second) {
    pending_favicon_request->second->Cancel();
  }
  pending_favicon_requests_.erase(browser_id);
  auto& generation = title_bar_icon_update_generations_[browser_id];
  generation += 1;
  return generation;
}

bool MuonClient::IsCurrentTitleBarIconUpdate(int browser_id,
                                             uint64_t generation) const {
  if (browser_id <= 0 || generation == 0) {
    return false;
  }
  const auto iterator = title_bar_icon_update_generations_.find(browser_id);
  return iterator != title_bar_icon_update_generations_.end() &&
         iterator->second == generation;
}

void MuonClient::RestoreInitialTitleBarIconForBrowser(
    CefRefPtr<CefBrowser> browser,
    uint64_t generation) {
  CEF_REQUIRE_UI_THREAD();
  if (!browser ||
      !IsCurrentTitleBarIconUpdate(browser->GetIdentifier(), generation)) {
    return;
  }

  std::string title_bar_icon_error;
  if (!SetTitleBarIconForBrowser(
          browser,
          has_initial_title_bar_icon_ ? &initial_title_bar_icon_ : nullptr,
          &title_bar_icon_error)) {
    LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelWarning,
                   title_bar_icon_error);
  }
}

void MuonClient::StartFaviconTitleBarIconUpdate(
    CefRefPtr<CefBrowser> browser,
    std::vector<std::string> icon_urls) {
  CEF_REQUIRE_UI_THREAD();
  if (!browser) {
    return;
  }
  const auto generation =
      BeginTitleBarIconUpdateForBrowser(browser->GetIdentifier());
  if (icon_urls.empty()) {
    RestoreInitialTitleBarIconForBrowser(browser, generation);
    return;
  }
  ContinueFaviconTitleBarIconUpdate(browser, std::move(icon_urls), 0,
                                    generation);
}

void MuonClient::ContinueFaviconTitleBarIconUpdate(
    CefRefPtr<CefBrowser> browser,
    std::vector<std::string> icon_urls,
    size_t icon_url_index,
    uint64_t generation) {
  CEF_REQUIRE_UI_THREAD();
  if (!browser ||
      !IsCurrentTitleBarIconUpdate(browser->GetIdentifier(), generation)) {
    return;
  }
  while (icon_url_index < icon_urls.size() &&
         icon_urls[icon_url_index].empty()) {
    ++icon_url_index;
  }
  if (icon_url_index >= icon_urls.size()) {
    RestoreInitialTitleBarIconForBrowser(browser, generation);
    return;
  }

  const auto frame = browser->GetMainFrame();
  if (!frame || !frame->IsValid()) {
    RestoreInitialTitleBarIconForBrowser(browser, generation);
    return;
  }

  auto request = CefRequest::Create();
  request->SetMethod("GET");
  request->SetURL(icon_urls[icon_url_index]);

  CefRefPtr<MuonClient> self(this);
  CefRefPtr<MuonFaviconUrlRequestClient> client(new MuonFaviconUrlRequestClient(
      [self, browser, icon_urls, icon_url_index,
       generation](bool success, std::string mime_type,
                   std::vector<uint8_t> data) mutable {
        if (!success) {
          data.clear();
        }
        self->CompleteFaviconTitleBarIconUpdate(
            browser, std::move(icon_urls), icon_url_index, generation,
            std::move(mime_type), std::move(data));
      }));
  auto url_request = frame->CreateURLRequest(request, client);
  if (!url_request) {
    ContinueFaviconTitleBarIconUpdate(browser, std::move(icon_urls),
                                      icon_url_index + 1, generation);
    return;
  }
  pending_favicon_requests_[browser->GetIdentifier()] = url_request;
}

void MuonClient::CompleteFaviconTitleBarIconUpdate(
    CefRefPtr<CefBrowser> browser,
    std::vector<std::string> icon_urls,
    size_t icon_url_index,
    uint64_t generation,
    const std::string& mime_type,
    std::vector<uint8_t> data) {
  CEF_REQUIRE_UI_THREAD();
  if (!browser ||
      !IsCurrentTitleBarIconUpdate(browser->GetIdentifier(), generation)) {
    return;
  }
  pending_favicon_requests_.erase(browser->GetIdentifier());

  if (!data.empty()) {
    MuonTitleBarIcon icon;
    std::string error_message;
    if (LoadMuonTitleBarIconFromImageBytes(
            data.data(), data.size(), mime_type, icon_urls[icon_url_index],
            !IsCustomMuonTitleBar(title_bar_manifest_), &icon,
            &error_message) &&
        SetTitleBarIconForBrowser(browser, &icon, &error_message)) {
      return;
    }
  }

  ContinueFaviconTitleBarIconUpdate(browser, std::move(icon_urls),
                                    icon_url_index + 1, generation);
}

bool MuonClient::SetTitleBarIconForBrowser(
    CefRefPtr<CefBrowser> browser,
    const MuonTitleBarIcon* icon,
    std::string* error_message) {
  if (!browser) {
    if (error_message != nullptr) {
      *error_message = "Browser is not available";
    }
    return false;
  }
  const auto browser_id = browser->GetIdentifier();
  SetRegisteredMuonTitleBarIconForBrowser(browser_id, icon);
  if (!HasRegisteredMuonWindowForBrowser(browser_id)) {
    UpdateFollowingTrayIconForBrowser(browser_id, icon);
    return true;
  }

  CefRefPtr<CefBrowserView> browser_view;
  CefRefPtr<CefWindow> window;
  if (!GetBrowserViewAndWindow(browser, &browser_view, &window,
                               error_message)) {
    return false;
  }
  (void)browser_view;
  SetRegisteredMuonTitleBarIcon(window, icon);
  UpdateFollowingTrayIconForBrowser(browser_id, icon);
  return true;
}

void MuonClient::OnAddressChange(CefRefPtr<CefBrowser> browser,
                                 CefRefPtr<CefFrame> frame,
                                 const CefString& url) {
  CEF_REQUIRE_UI_THREAD();
  (void)url;
  if (!browser || !frame || !frame->IsMain()) {
    return;
  }
  RestoreInitialTitleBarIconForBrowser(
      browser, BeginTitleBarIconUpdateForBrowser(browser->GetIdentifier()));
}

void MuonClient::OnTitleChange(CefRefPtr<CefBrowser> browser,
                                const CefString& title) {
  CEF_REQUIRE_UI_THREAD();
  const auto window_title = GetMuonWindowTitleOrDefault(title.ToString());
  if (browser) {
    SetRegisteredMuonTitleBarTitleForBrowser(
        browser->GetIdentifier(), window_title);
  }
  CefRefPtr<CefBrowserView> browser_view;
  CefRefPtr<CefWindow> window;
  std::string error_message;
  if (!GetBrowserViewAndWindow(browser, &browser_view, &window,
                               &error_message)) {
    return;
  }
  window->SetTitle(window_title);
  SetRegisteredMuonTitleBarTitle(window, window_title);
}

void MuonClient::OnFaviconURLChange(
    CefRefPtr<CefBrowser> browser,
    const std::vector<CefString>& icon_urls) {
  CEF_REQUIRE_UI_THREAD();
  std::vector<std::string> urls;
  urls.reserve(icon_urls.size());
  for (const auto& icon_url : icon_urls) {
    urls.push_back(icon_url.ToString());
  }
  StartFaviconTitleBarIconUpdate(browser, std::move(urls));
}

bool MuonClient::OnConsoleMessage(CefRefPtr<CefBrowser> browser,
                                  cef_log_severity_t level,
                                  const CefString& message,
                                  const CefString& source,
                                  int line) {
  CEF_REQUIRE_UI_THREAD();
  (void)browser;
  auto formatted = std::string();
  const auto source_text = source.ToString();
  if (!source_text.empty()) {
    formatted += source_text;
    if (line > 0) {
      formatted += ":" + std::to_string(line);
    }
    formatted += " ";
  }
  formatted += message.ToString();
  LogMuonMessage(kMuonLogSourceConsole, GetMuonLogLevelFromCefSeverity(level),
                 formatted);
  return true;
}

void MuonClient::OnBeforeContextMenu(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefFrame> frame,
    CefRefPtr<CefContextMenuParams> params,
    CefRefPtr<CefMenuModel> model) {
  CEF_REQUIRE_UI_THREAD();
  (void)frame;
  if (!model) {
    return;
  }
  const auto browser_id = browser ? browser->GetIdentifier() : 0;
  if (browser_id > 0) {
    active_context_menu_commands_by_browser_.erase(browser_id);
  }

  if (browser_config_.context_menu_mode ==
      kMuonBrowserContextMenuModeDisabled) {
    model->Clear();
    return;
  }
  if (browser_config_.context_menu_mode == kMuonBrowserContextMenuModeCustom) {
    model->Clear();
  }
  if (browser_id <= 0) {
    return;
  }

  const auto registration_iterator =
      context_menu_registrations_.find(browser_id);
  if (registration_iterator == context_menu_registrations_.end()) {
    return;
  }

  const auto state = CreateMuonContextMenuState(params);
  auto& active_commands =
      active_context_menu_commands_by_browser_[browser_id];
  auto next_command_id = static_cast<int>(MENU_ID_USER_FIRST);
  const auto insert_placement =
      [&](MuonBrowserContextMenuPlacement placement) {
        auto insertion_index = GetContextMenuInsertionIndex(model, placement);
        for (const auto& item : registration_iterator->second.items) {
          if (item.placement != placement ||
              !IsMuonBrowserContextMenuItemVisible(item, state)) {
            continue;
          }
          auto command_id = 0;
          if (item.type == kMuonBrowserContextMenuItemCommand) {
            if (next_command_id > MENU_ID_USER_LAST) {
              return;
            }
            command_id = next_command_id;
          }
          if (!InsertContextMenuItem(model, insertion_index, command_id,
                                     item)) {
            continue;
          }
          if (item.type == kMuonBrowserContextMenuItemCommand) {
            ActiveContextMenuCommand command;
            command.id = item.id;
            command.token = registration_iterator->second.token;
            command.frame = registration_iterator->second.frame;
            active_commands[command_id] = std::move(command);
            next_command_id += 1;
          }
          insertion_index += 1;
        }
      };

  insert_placement(kMuonBrowserContextMenuPlacementStart);
  insert_placement(kMuonBrowserContextMenuPlacementAfterEdit);
  insert_placement(kMuonBrowserContextMenuPlacementEnd);
}

bool MuonClient::OnContextMenuCommand(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefFrame> frame,
    CefRefPtr<CefContextMenuParams> params,
    int command_id,
    CefContextMenuHandler::EventFlags event_flags) {
  CEF_REQUIRE_UI_THREAD();
  (void)frame;
  (void)event_flags;
  if (!browser) {
    return false;
  }
  const auto browser_id = browser->GetIdentifier();
  const auto browser_iterator =
      active_context_menu_commands_by_browser_.find(browser_id);
  if (browser_iterator == active_context_menu_commands_by_browser_.end()) {
    return false;
  }
  const auto command_iterator = browser_iterator->second.find(command_id);
  if (command_iterator == browser_iterator->second.end()) {
    return false;
  }
  DispatchContextMenuCommand(browser, params, command_iterator->second);
  return true;
}

void MuonClient::OnContextMenuDismissed(CefRefPtr<CefBrowser> browser,
                                        CefRefPtr<CefFrame> frame) {
  CEF_REQUIRE_UI_THREAD();
  (void)frame;
  if (!browser) {
    return;
  }
  active_context_menu_commands_by_browser_.erase(browser->GetIdentifier());
}

bool MuonClient::OnChromeCommand(
    CefRefPtr<CefBrowser> browser,
    int command_id,
    cef_window_open_disposition_t disposition) {
  CEF_REQUIRE_UI_THREAD();
  return command_id == IDC_RELOAD ||
         command_id == IDC_RELOAD_BYPASSING_CACHE ||
         command_id == IDC_RELOAD_CLEARING_CACHE ||
         command_id == IDC_FULLSCREEN ||
         command_id == IDC_ZOOM_PLUS ||
         command_id == IDC_ZOOM_MINUS ||
         command_id == IDC_ZOOM_NORMAL;
}

bool MuonClient::OnPreKeyEvent(CefRefPtr<CefBrowser> browser,
                                const CefKeyEvent& event,
                                CefEventHandle os_event,
                                bool* is_keyboard_shortcut) {
  CEF_REQUIRE_UI_THREAD();
  return HandleBrowserShortcut(browser, event, is_keyboard_shortcut);
}

bool MuonClient::HandleBrowserShortcut(CefRefPtr<CefBrowser> browser,
                                       const CefKeyEvent& event,
                                       bool* is_keyboard_shortcut) {
  CEF_REQUIRE_UI_THREAD();
  if (browser) {
    const auto modal = modal_browser_view_disable_states_.find(
        browser->GetIdentifier());
    if (modal != modal_browser_view_disable_states_.end()) {
      PresentMuonModalDialog(modal->second.window);
      return true;
    }
  }
  if (event.type != KEYEVENT_RAWKEYDOWN && event.type != KEYEVENT_KEYDOWN) {
    return false;
  }

  if (MatchesShortcut(browser_config_.devtools, event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    CefPostTask(TID_UI, new ShowDevToolsTask(browser));
    return true;
  }
  if (MatchesShortcut(browser_config_.reload, event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    if (browser) {
      browser->Reload();
    }
    return true;
  }
  if (MatchesShortcut(browser_config_.hard_reload, event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    if (browser) {
      browser->ReloadIgnoreCache();
    }
    return true;
  }
  if (MatchesShortcut(browser_config_.fullscreen, event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    ToggleFullscreen(browser);
    return true;
  }
  if (MatchesShortcut(browser_config_.zoom_in, event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    ZoomBrowser(browser, CEF_ZOOM_COMMAND_IN);
    return true;
  }
  if (MatchesShortcut(browser_config_.zoom_out, event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    ZoomBrowser(browser, CEF_ZOOM_COMMAND_OUT);
    return true;
  }
  if (MatchesShortcut(browser_config_.reset_zoom, event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    ZoomBrowser(browser, CEF_ZOOM_COMMAND_RESET);
    return true;
  }
  if (MatchesShortcut(browser_config_.recycle, event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    std::vector<CefRefPtr<CefBrowser>> browsers;
    auto should_start_shutdown = false;
    std::string error_message;
    if (!PrepareShutdown(kMuonRecycleExitCode, &browsers,
                         &should_start_shutdown, &error_message)) {
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelWarning,
                     "muon recycle shortcut failed: " + error_message);
      return true;
    }
    if (should_start_shutdown) {
      auto self = CefRefPtr<MuonClient>(this);
      CefPostTask(TID_UI,
                  new CloseMuonBrowsersForShutdownTask(
                      std::move(browsers), [self]() {
                        self->RequestMessageLoopQuit(false);
                      }));
    }
    return true;
  }
  if (IsKnownBrowserShortcut(event)) {
    MarkKeyboardShortcut(is_keyboard_shortcut);
    return true;
  }
  return false;
}

bool MuonClient::OnFileDialog(
    CefRefPtr<CefBrowser> browser,
    CefDialogHandler::FileDialogMode mode,
    const CefString& title,
    const CefString& default_file_path,
    const std::vector<CefString>& accept_filters,
    const std::vector<CefString>& accept_extensions,
    const std::vector<CefString>& accept_descriptions,
    CefRefPtr<CefFileDialogCallback> callback) {
  CEF_REQUIRE_UI_THREAD();
  if (!callback) {
    return true;
  }

  auto kind = MUON_UI_FS_DIALOG_SELECT_FILE;
  if (!GetMuonUiDialogKindFromCefMode(mode, &kind)) {
    callback->Cancel();
    return true;
  }

  const auto options_json = CreateCefFileDialogOptionsJson(
      mode, title, default_file_path, accept_filters, accept_extensions,
      accept_descriptions);
  int owner_browser_id = 0;
  CefWindowHandle owner_window_handle = 0;
  std::string error_message;
  if (!BeginModalBrowserViewDisable(browser, &owner_browser_id,
                                    &owner_window_handle, &error_message)) {
    callback->Cancel();
    return true;
  }
  auto args = CefListValue::Create();
  args->SetString(0, options_json);
  CefRefPtr<CefListValue> owned_args;
  if (!CreateFsDialogArgsWithOwnerBrowserId(
          args, owner_browser_id, owner_window_handle, &owned_args,
          &error_message)) {
    EndModalBrowserViewDisable(owner_browser_id);
    callback->Cancel();
    return true;
  }
  const auto owned_options_json = owned_args->GetString(0).ToString();
  BeginPendingFsDialogCall(owner_browser_id, PendingFsDialogPolicy::CancelOnOwnerClose);
  auto state = std::make_unique<MuonCefFileDialogState>();
  state->callback = callback;
  const auto self = CefRefPtr<MuonClient>(this);
  state->release_modal = [self, owner_browser_id]() {
    self->EndModalBrowserViewDisable(owner_browser_id);
  };
  state->finish_pending = [self, owner_browser_id]() {
    self->EndPendingFsDialogCall(owner_browser_id,
                                 PendingFsDialogPolicy::CancelOnOwnerClose);
  };
  auto* raw_state = state.release();
  auto operation = muon_ui_fs_dialog_operation_handle{};
  const auto started = muon_ui_fs_dialogs_run(
      kind, owned_options_json.c_str(), owner_browser_id, &CompleteCefFileDialog,
      raw_state, &operation);
  if (started != 0) {
    state.reset(raw_state);
    state->release_modal();
    callback->Cancel();
    state->finish_pending();
    return true;
  }
  return true;
}

void MuonClient::OnDraggableRegionsChanged(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefFrame> frame,
    const std::vector<CefDraggableRegion>& regions) {
  CEF_REQUIRE_UI_THREAD();

  if (!IsCustomMuonTitleBar(title_bar_manifest_) || !frame ||
      !frame->IsMain()) {
    return;
  }

  CefRefPtr<CefBrowserView> browser_view;
  CefRefPtr<CefWindow> window;
  std::string error_message;
  if (!GetBrowserViewAndWindow(browser, &browser_view, &window,
                               &error_message)) {
    return;
  }
  SetRegisteredMuonPageDraggableRegions(window, browser_view, regions);
}

bool MuonClient::OnProcessMessageReceived(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefFrame> frame,
    CefProcessId source_process,
    CefRefPtr<CefProcessMessage> message) {
  CEF_REQUIRE_UI_THREAD();
  if (source_process != PID_RENDERER) {
    return false;
  }

  const auto message_name = message->GetName().ToString();
#if defined(MUON_TEST_BUILD)
  if (message_name ==
      kMuonFunctionWrapperDiagnosticsRequestMessageName) {
    const auto args = message->GetArgumentList();
    if (!args || args->GetSize() != 2 ||
        args->GetType(0) != VTYPE_INT || args->GetInt(0) <= 0 ||
        args->GetType(1) != VTYPE_INT || args->GetInt(1) <= 0 ||
        !frame || !frame->IsValid()) {
      return true;
    }
    const auto renderer_context_id = args->GetInt(0);
    const auto request_id = args->GetInt(1);
    const auto invocation_context = CreateMuonRpcOwner(
        browser, frame, renderer_context_id);
    const auto success = plugin_runtime_ &&
                         IsPluginPageAllowed(frame, plugin_page_policy_);
    auto diagnostics = CefDictionaryValue::Create();
    auto error_message = std::string{};
    if (success) {
      diagnostics = CreateMuonFunctionWrapperDiagnosticsDictionary(
          plugin_runtime_->GetFunctionWrapperDiagnostics(
              invocation_context));
    } else {
      error_message = "Function wrapper diagnostics are unavailable";
    }
    const auto result = CefProcessMessage::Create(
        kMuonFunctionWrapperDiagnosticsResultMessageName);
    const auto result_args = result->GetArgumentList();
    result_args->SetSize(5);
    result_args->SetInt(0, renderer_context_id);
    result_args->SetInt(1, request_id);
    result_args->SetBool(2, success);
    result_args->SetDictionary(3, diagnostics);
    result_args->SetString(4, error_message);
    frame->SendProcessMessage(PID_RENDERER, result);
    return true;
  }
#endif
  if (message_name == kMuonPluginProxyReleaseMessageName) {
    const auto args = message->GetArgumentList();
    if (!rpc_host_ || !args || args->GetSize() != 3 ||
        args->GetType(0) != VTYPE_INT ||
        args->GetType(1) != VTYPE_INT ||
        args->GetInt(1) <= 0 ||
        args->GetType(2) != VTYPE_STRING ||
        args->GetString(2).ToString().empty()) {
      return true;
    }
    MuonRpcPluginProxyRelease release;
    release.owner = CreateMuonRpcOwner(browser, frame, args->GetInt(0));
    release.proxy_id = static_cast<uint32_t>(args->GetInt(1));
    release.lease_token = args->GetString(2).ToString();
    (void)rpc_host_->HandleMessage(release);
    return true;
  }
  if (IsMuonPluginCallMessageName(message_name) &&
      !IsPluginPageAllowed(frame, plugin_page_policy_)) {
    const auto args = message->GetArgumentList();
    if ((message_name == kMuonPluginCallMessageName ||
         message_name == kMuonPluginProxyCallMessageName) &&
        args && args->GetSize() >= 1) {
      PendingPluginCall rejected_call;
      rejected_call.context = CreateMuonRpcOwner(
          browser, frame,
          GetMuonPluginCallRendererContextId(message_name, args));
      rejected_call.frame = frame;
      rejected_call.call_id = args->GetInt(0);
      RejectPluginCall(rejected_call,
                       "muon plugin API is not available for this page");
    }
    return true;
  }
  if (message_name == kMuonPluginCallSharedMessageName ||
      message_name == kMuonPluginProxyCallSharedMessageName) {
    auto call_id = 0;
    auto renderer_context_id = 0;
    std::string metadata_error_message;
    if (!ReadMuonSharedBufferPayloadMetadata(
            message, &call_id, &renderer_context_id,
            &metadata_error_message)) {
      return true;
    }
    auto decoded_call_id = 0;
    std::shared_ptr<MuonSharedBufferPayload> payload;
    std::string error_message;
    const auto decoded = DecodeMuonSharedBufferPayload(
        message, &decoded_call_id, &payload, &error_message);
    const auto payload_valid =
        decoded && decoded_call_id == call_id && payload &&
        payload->renderer_context_id == renderer_context_id;
    if (!payload_valid && decoded) {
      payload = nullptr;
      error_message = "Shared buffer call metadata is inconsistent";
    }
    const auto invocation_context = CreateMuonRpcOwner(
        browser, frame, renderer_context_id);
    const auto key = CreatePendingSharedKey(message_name,
                                            invocation_context,
                                            call_id);
    const auto pending_iterator = pending_plugin_calls_.find(key);
    if (pending_iterator != pending_plugin_calls_.end()) {
      const auto pending_call = pending_iterator->second;
      pending_plugin_calls_.erase(pending_iterator);
      if (!payload_valid) {
        RejectPluginCall(pending_call, error_message);
      } else {
        DispatchPluginCall(pending_call, payload);
      }
      return true;
    }
    PendingSharedPayload pending_payload;
    pending_payload.context = invocation_context;
    pending_payload.payload = payload;
    pending_payload.error_message = error_message;
    pending_payload.has_error = !payload_valid;
    pending_plugin_call_payloads_[key] = pending_payload;
    return true;
  }
  if (message_name == kMuonPluginCallMessageName) {
    const auto args = message->GetArgumentList();
    if (!plugin_runtime_ || !args || args->GetSize() < 3) {
      return true;
    }

    const auto call_id = args->GetInt(0);
    const auto function_id = static_cast<uint32_t>(args->GetInt(1));
    const auto encoded_args = args->GetList(2);
    const auto renderer_context_id = args->GetSize() >= 4 ? args->GetInt(3) : 0;
    const auto invocation_context = CreateMuonRpcOwner(
        browser, frame, renderer_context_id);
    PendingPluginCall pending_call;
    pending_call.context = invocation_context;
    pending_call.browser = browser;
    pending_call.frame = frame;
    pending_call.encoded_args = encoded_args;
    pending_call.call_id = call_id;
    pending_call.function_id = function_id;
    pending_call.proxy_call = false;
    if (args->GetSize() >= 6 &&
        args->GetType(4) == VTYPE_STRING &&
        args->GetType(5) == VTYPE_STRING) {
      pending_call.capability_id = args->GetString(4).ToString();
      pending_call.capability_function_path =
          args->GetString(5).ToString();
    }
    const auto has_shared_placeholders =
        CefListValueHasMuonSharedBufferPlaceholders(encoded_args);
    const auto shared_key =
        has_shared_placeholders
            ? CreatePendingSharedKey(kMuonPluginCallSharedMessageName,
                                     invocation_context, call_id)
            : std::string{};
    if (has_shared_placeholders) {
      const auto payload_iterator =
          pending_plugin_call_payloads_.find(shared_key);
      if (payload_iterator == pending_plugin_call_payloads_.end()) {
        pending_plugin_calls_[shared_key] = pending_call;
        return true;
      }
      const auto pending_payload = payload_iterator->second;
      pending_plugin_call_payloads_.erase(payload_iterator);
      if (pending_payload.has_error) {
        RejectPluginCall(pending_call, pending_payload.error_message);
        return true;
      }
      DispatchPluginCall(pending_call, pending_payload.payload);
      return true;
    }
    DispatchPluginCall(pending_call, nullptr);
    return true;
  }
  if (message_name == kMuonPluginProxyCallMessageName) {
    const auto args = message->GetArgumentList();
    const auto valid_call =
        plugin_runtime_ && args && args->GetSize() == 5 &&
        args->GetType(0) == VTYPE_INT &&
        args->GetType(1) == VTYPE_INT && args->GetInt(1) > 0 &&
        args->GetType(2) == VTYPE_LIST &&
        args->GetType(3) == VTYPE_INT &&
        args->GetType(4) == VTYPE_STRING &&
        !args->GetString(4).ToString().empty();
    if (!valid_call) {
      if (args && args->GetSize() >= 1 &&
          args->GetType(0) == VTYPE_INT) {
        PendingPluginCall rejected_call;
        const auto renderer_context_id =
            args->GetSize() >= 4 && args->GetType(3) == VTYPE_INT
                ? args->GetInt(3)
                : 0;
        rejected_call.context = CreateMuonRpcOwner(
            browser, frame, renderer_context_id);
        rejected_call.frame = frame;
        rejected_call.call_id = args->GetInt(0);
        RejectPluginCall(rejected_call,
                         "Invalid muon function proxy call");
      }
      return true;
    }

    const auto call_id = args->GetInt(0);
    const auto proxy_id = static_cast<uint32_t>(args->GetInt(1));
    const auto encoded_args = args->GetList(2);
    const auto renderer_context_id = args->GetInt(3);
    const auto invocation_context = CreateMuonRpcOwner(
        browser, frame, renderer_context_id);
    PendingPluginCall pending_call;
    pending_call.context = invocation_context;
    pending_call.browser = browser;
    pending_call.frame = frame;
    pending_call.encoded_args = encoded_args;
    pending_call.call_id = call_id;
    pending_call.function_id = proxy_id;
    pending_call.proxy_lease_token = args->GetString(4).ToString();
    pending_call.proxy_call = true;
    if (CefListValueHasMuonSharedBufferPlaceholders(encoded_args)) {
      const auto key = CreatePendingSharedKey(
          kMuonPluginProxyCallSharedMessageName, invocation_context, call_id);
      const auto payload_iterator = pending_plugin_call_payloads_.find(key);
      if (payload_iterator == pending_plugin_call_payloads_.end()) {
        pending_plugin_calls_[key] = pending_call;
        return true;
      }
      const auto pending_payload = payload_iterator->second;
      pending_plugin_call_payloads_.erase(payload_iterator);
      if (pending_payload.has_error) {
        RejectPluginCall(pending_call, pending_payload.error_message);
        return true;
      }
      DispatchPluginCall(pending_call, pending_payload.payload);
      return true;
    }
    DispatchPluginCall(pending_call, nullptr);
    return true;
  }
  if (message_name == kMuonRendererFunctionResultSharedMessageName) {
    auto call_id = 0;
    auto renderer_context_id = 0;
    std::string metadata_error_message;
    if (!ReadMuonSharedBufferPayloadMetadata(
            message, &call_id, &renderer_context_id,
            &metadata_error_message)) {
      return true;
    }
    auto decoded_call_id = 0;
    std::shared_ptr<MuonSharedBufferPayload> payload;
    std::string error_message;
    const auto decoded = DecodeMuonSharedBufferPayload(
        message, &decoded_call_id, &payload, &error_message);
    const auto payload_valid =
        decoded && decoded_call_id == call_id && payload &&
        payload->renderer_context_id == renderer_context_id;
    if (!payload_valid && decoded) {
      payload = nullptr;
      error_message = "Shared buffer result metadata is inconsistent";
    }
    const auto sender_context = CreateMuonRpcOwner(
        browser, frame, renderer_context_id);
    const auto result_key =
        CreateMuonRendererFunctionResultKey(sender_context, call_id);
    const auto metadata_iterator =
        pending_renderer_function_result_messages_.find(result_key);
    if (metadata_iterator !=
        pending_renderer_function_result_messages_.end()) {
      const auto metadata = metadata_iterator->second;
      pending_renderer_function_result_messages_.erase(metadata_iterator);
      if (!payload_valid) {
        RejectRendererFunctionResult(metadata.context,
                                     static_cast<uint32_t>(call_id),
                                     error_message);
      } else {
        CompleteRendererFunctionResult(metadata.context, metadata.message,
                                       payload);
      }
      return true;
    }
    PendingRendererFunctionResultPayload pending_payload;
    pending_payload.result.context = sender_context;
    pending_payload.result.payload = payload;
    pending_payload.result.error_message = error_message;
    pending_payload.result.has_error = !payload_valid;
    pending_renderer_function_result_payloads_[result_key] =
        std::move(pending_payload);
    return true;
  }
  if (message_name == kMuonRendererFunctionResultMessageName) {
    if (plugin_runtime_) {
      const auto args = message->GetArgumentList();
      if (!args || args->GetSize() != 5 ||
          args->GetType(0) != VTYPE_INT ||
          args->GetType(1) != VTYPE_BOOL ||
          args->GetType(4) != VTYPE_INT) {
        return true;
      }
      const auto sender_context = CreateMuonRpcOwner(
          browser, frame, args->GetInt(4));
      const auto needs_shared = args->GetBool(1) &&
                                CefListValueHasMuonSharedBufferPlaceholders(
                                    args);
      if (needs_shared) {
        const auto call_id = args->GetInt(0);
        const auto result_key =
            CreateMuonRendererFunctionResultKey(sender_context, call_id);
        const auto payload_iterator =
            pending_renderer_function_result_payloads_.find(result_key);
        if (payload_iterator ==
            pending_renderer_function_result_payloads_.end()) {
          PendingRendererFunctionResultMessage pending_message;
          pending_message.context = sender_context;
          pending_message.message = message;
          pending_renderer_function_result_messages_[result_key] =
              std::move(pending_message);
          return true;
        }
        const auto pending_payload = payload_iterator->second;
        pending_renderer_function_result_payloads_.erase(payload_iterator);
        if (pending_payload.result.has_error) {
          RejectRendererFunctionResult(
              sender_context, static_cast<uint32_t>(call_id),
              pending_payload.result.error_message);
          return true;
        }
        CompleteRendererFunctionResult(
            sender_context, message, pending_payload.result.payload);
        return true;
      }
      CompleteRendererFunctionResult(sender_context, message, nullptr);
    }
    return true;
  }
  if (message_name == kMuonFunctionContextReleasedMessageName) {
    const auto args = message->GetArgumentList();
    if (!args || args->GetSize() != 1 ||
        args->GetType(0) != VTYPE_INT) {
      return true;
    }
    const auto invocation_context = CreateMuonRpcOwner(
        browser, frame, args->GetInt(0));
    if (rpc_host_) {
      MuonRpcContextReleased release;
      release.owner = invocation_context;
      (void)rpc_host_->HandleMessage(release);
    }
    const auto belongs_to_released_context =
        [&invocation_context](const MuonRpcOwner& candidate) {
      return candidate.browser_id == invocation_context.browser_id &&
             candidate.frame_id == invocation_context.frame_id &&
             candidate.context_id ==
                 invocation_context.context_id;
    };
    for (auto iterator = pending_plugin_calls_.begin();
         iterator != pending_plugin_calls_.end();) {
      if (belongs_to_released_context(iterator->second.context)) {
        iterator = pending_plugin_calls_.erase(iterator);
      } else {
        ++iterator;
      }
    }
    for (auto iterator = pending_plugin_call_payloads_.begin();
         iterator != pending_plugin_call_payloads_.end();) {
      if (belongs_to_released_context(iterator->second.context)) {
        iterator = pending_plugin_call_payloads_.erase(iterator);
      } else {
        ++iterator;
      }
    }
    for (auto iterator =
             pending_renderer_function_result_messages_.begin();
         iterator != pending_renderer_function_result_messages_.end();) {
      if (belongs_to_released_context(iterator->second.context)) {
        iterator =
            pending_renderer_function_result_messages_.erase(iterator);
      } else {
        ++iterator;
      }
    }
    for (auto iterator =
             pending_renderer_function_result_payloads_.begin();
         iterator != pending_renderer_function_result_payloads_.end();) {
      if (belongs_to_released_context(iterator->second.result.context)) {
        iterator =
            pending_renderer_function_result_payloads_.erase(iterator);
      } else {
        ++iterator;
      }
    }
    // The RPC host discards completions after context release. Retire the CEF
    // call state here; the native completion still owns dialog accounting.
    for (auto iterator = active_rpc_calls_.begin();
         iterator != active_rpc_calls_.end();) {
      if (belongs_to_released_context(iterator->second.context)) {
        platform_rpc_completions_.erase(iterator->first);
        iterator = active_rpc_calls_.erase(iterator);
      } else {
        ++iterator;
      }
    }
    return true;
  }
  return false;
}

bool MuonClient::IsKnownBrowserShortcut(const CefKeyEvent& event) {
  return
      // DevTools defaults.
      MatchesShortcutSpec(kVirtualKeyF12, 0, event) ||
      MatchesShortcutSpec(kVirtualKeyI,
                          kMuonShortcutModifierControl |
                              kMuonShortcutModifierShift,
                          event) ||
      MatchesShortcutSpec(kVirtualKeyI,
                          kMuonShortcutModifierMeta |
                              kMuonShortcutModifierAlt,
                          event) ||
      // Fullscreen defaults.
      MatchesShortcutSpec(kVirtualKeyF11, 0, event) ||
      // Reload defaults.
      MatchesShortcutSpec(kVirtualKeyF5, 0, event) ||
      MatchesShortcutSpec(kVirtualKeyR, kMuonShortcutModifierControl,
                          event) ||
      MatchesShortcutSpec(kVirtualKeyR, kMuonShortcutModifierMeta, event) ||
      MatchesShortcutSpec(kVirtualKeyF5, kMuonShortcutModifierControl,
                          event) ||
      MatchesShortcutSpec(kVirtualKeyF5, kMuonShortcutModifierShift, event) ||
      MatchesShortcutSpec(kVirtualKeyR,
                          kMuonShortcutModifierControl |
                              kMuonShortcutModifierShift,
                          event) ||
      MatchesShortcutSpec(kVirtualKeyR,
                          kMuonShortcutModifierMeta |
                              kMuonShortcutModifierShift,
                          event) ||
      // Zoom defaults.
      MatchesShortcutSpec(kVirtualKeyOemPlus, kMuonShortcutModifierControl,
                          true, event) ||
      MatchesShortcutSpec(kVirtualKeyOemPlus, kMuonShortcutModifierMeta,
                          true, event) ||
      MatchesShortcutSpec(kVirtualKeyOemMinus, kMuonShortcutModifierControl,
                          event) ||
      MatchesShortcutSpec(kVirtualKeyOemMinus, kMuonShortcutModifierMeta,
                          event) ||
      MatchesShortcutSpec(kVirtualKey0, kMuonShortcutModifierControl,
                          event) ||
      MatchesShortcutSpec(kVirtualKey0, kMuonShortcutModifierMeta,
                          event);
}

bool MuonClient::GetBrowserViewAndWindow(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefBrowserView>* browser_view,
    CefRefPtr<CefWindow>* window,
    std::string* error_message) {
  if (browser_view != nullptr) {
    *browser_view = nullptr;
  }
  if (window != nullptr) {
    *window = nullptr;
  }
  if (!browser) {
    if (error_message != nullptr) {
      *error_message = "muon browser is unavailable";
    }
    return false;
  }
  const auto resolved_browser_view = CefBrowserView::GetForBrowser(browser);
  if (!resolved_browser_view) {
    if (error_message != nullptr) {
      *error_message = "muon browser view is unavailable";
    }
    return false;
  }
  auto resolved_window = resolved_browser_view->GetWindow();
  if (!resolved_window) {
    if (error_message != nullptr) {
      *error_message = "muon browser window is unavailable";
    }
    return false;
  }
  if (browser_view != nullptr) {
    *browser_view = resolved_browser_view;
  }
  if (window != nullptr) {
    *window = resolved_window;
  }
  return true;
}

bool MuonClient::ReadFsDialogModal(CefRefPtr<CefListValue> encoded_args) {
  if (!encoded_args || encoded_args->GetSize() == 0 ||
      encoded_args->GetType(0) != VTYPE_STRING) {
    return true;
  }
  const auto options_json = encoded_args->GetString(0).ToString();
  yyjson_read_err read_error = {};
  auto* document = yyjson_read_opts(
      const_cast<char*>(options_json.data()), options_json.size(),
      YYJSON_READ_NOFLAG, nullptr, &read_error);
  if (document == nullptr) {
    return true;
  }
  auto modal = true;
  auto* root = yyjson_doc_get_root(document);
  if (root != nullptr && yyjson_is_obj(root)) {
    auto* value = yyjson_obj_get(root, "modal");
    if (value != nullptr && yyjson_is_bool(value)) {
      modal = yyjson_get_bool(value);
    }
  }
  yyjson_doc_free(document);
  return modal;
}

std::uintptr_t GetCefWindowHandleValue(CefWindowHandle handle) {
#if defined(_WIN32) || defined(__APPLE__)
  return reinterpret_cast<std::uintptr_t>(handle);
#else
  return static_cast<std::uintptr_t>(handle);
#endif
}

bool MuonClient::CreateFsDialogArgsWithOwnerBrowserId(
    CefRefPtr<CefListValue> encoded_args,
    int browser_id,
    CefWindowHandle owner_window_handle,
    CefRefPtr<CefListValue>* target,
    std::string* error_message) {
  if (target != nullptr) {
    *target = nullptr;
  }
  if (!encoded_args || encoded_args->GetSize() == 0 ||
      encoded_args->GetType(0) != VTYPE_STRING) {
    if (error_message != nullptr) {
      *error_message = "Filesystem dialog options are unavailable";
    }
    return false;
  }

  const auto options_json = encoded_args->GetString(0).ToString();
  yyjson_read_err read_error = {};
  auto* document = yyjson_read_opts(
      const_cast<char*>(options_json.data()), options_json.size(),
      YYJSON_READ_NOFLAG, nullptr, &read_error);
  if (document == nullptr) {
    if (error_message != nullptr) {
      *error_message = "Filesystem dialog options JSON is invalid";
    }
    return false;
  }

  auto* root = yyjson_doc_get_root(document);
  if (root == nullptr || !yyjson_is_obj(root)) {
    yyjson_doc_free(document);
    if (error_message != nullptr) {
      *error_message = "Filesystem dialog options JSON root must be an object";
    }
    return false;
  }
  const auto object_size = yyjson_obj_size(root);
  yyjson_doc_free(document);

  const auto insertion_position =
      options_json.find_last_not_of(" \t\r\n");
  if (insertion_position == std::string::npos ||
      options_json[insertion_position] != '}') {
    if (error_message != nullptr) {
      *error_message = "Filesystem dialog options JSON object is invalid";
    }
    return false;
  }

  auto owner_options_json = options_json;
  auto owner_options = std::string("\"") +
                       kMuonFsDialogsOwnerBrowserIdOption + "\":" +
                       std::to_string(browser_id);
  const auto owner_window_handle_value =
      GetCefWindowHandleValue(owner_window_handle);
  if (owner_window_handle_value != 0) {
    owner_options += std::string(",\"") +
                     kMuonFsDialogsOwnerWindowHandleOption + "\":\"" +
                     std::to_string(owner_window_handle_value) + "\"";
#if defined(OS_LINUX)
    const auto backend = ResolveMuonLinuxDisplayBackend(
        GetMuonStartupCommandLine(), std::getenv("XDG_SESSION_TYPE"),
        std::getenv("WAYLAND_DISPLAY"), std::getenv("DISPLAY"));
    const auto backend_name = backend == kMuonLinuxDisplayBackendX11 ? "x11"
        : backend == kMuonLinuxDisplayBackendWayland ? "wayland" : "unknown";
    owner_options += std::string(",\"") +
                     kMuonFsDialogsOwnerWindowBackendOption + "\":\"" +
                     backend_name + "\"";
#endif
  }
  owner_options_json.insert(
      insertion_position,
      std::string(object_size == 0 ? "" : ",") + owner_options);

  const auto copied_args = encoded_args->Copy();
  copied_args->SetString(0, owner_options_json);
  if (target != nullptr) {
    *target = copied_args;
  }
  return true;
}

bool MuonClient::IsFsDialogFunction(uint32_t function_id) const {
  if (!plugin_runtime_) {
    return false;
  }
  for (const auto& function : plugin_runtime_->GetFunctions()) {
    if (function.id != function_id) continue;
    if (function.plugin_namespace == kMuonFsDialogsNamespace) {
      return true;
    }
    if (function.plugin_namespace == "muon.documents") {
      const auto& name = function.public_name;
      return name == "open" || name == "openMultiple" || name == "openDirectory" ||
             name == "importFile" || name == "exportFile";
    }
  }
  return false;
}

bool MuonClient::BeginModalBrowserViewDisable(
    CefRefPtr<CefBrowser> browser,
    int* browser_id,
    CefWindowHandle* owner_window_handle,
    std::string* error_message) {
  if (browser_id != nullptr) {
    *browser_id = 0;
  }
  if (owner_window_handle != nullptr) {
    *owner_window_handle = 0;
  }
  CefRefPtr<CefBrowserView> browser_view;
  CefRefPtr<CefWindow> window;
  if (!GetBrowserViewAndWindow(browser, &browser_view, &window,
                               error_message)) {
    return false;
  }
  const auto resolved_browser_id = browser->GetIdentifier();
  auto& state = modal_browser_view_disable_states_[resolved_browser_id];
  if (state.depth == 0) {
    state.browser_view = browser_view;
    state.window = window;
    state.restore_focus = window->GetFocusedView();
    state.restore_browser_view_enabled = browser_view->IsEnabled();
    if (state.restore_browser_view_enabled) {
      browser_view->SetEnabled(false);
    }
    // CEF BrowserView disabling does not reliably stop native child-window
    // input on Linux, so cover the full client area, including the title bar.
    state.overlay_controller = CreateMuonModalInputOverlay(
        window, [resolved_browser_id]() {
          muon_ui_fs_dialogs_present_owner_browser(resolved_browser_id, 0);
        });
    UpdateRegisteredMuonDraggableRegions(window);
  }
  state.depth += 1;
  if (browser_id != nullptr) {
    *browser_id = resolved_browser_id;
  }
  if (owner_window_handle != nullptr) {
    *owner_window_handle = window->GetWindowHandle();
  }
  return true;
}

void MuonClient::EndModalBrowserViewDisable(int browser_id) {
  const auto it = modal_browser_view_disable_states_.find(browser_id);
  if (it == modal_browser_view_disable_states_.end()) {
    return;
  }
  auto& state = it->second;
  state.depth -= 1;
  if (state.depth > 0) {
    PresentMuonModalDialog(state.window);
    return;
  }
  ClearModalBrowserViewDisable(browser_id, true);
}

void MuonClient::ClearModalBrowserViewDisable(int browser_id, bool restore_focus) {
  const auto it = modal_browser_view_disable_states_.find(browser_id);
  if (it == modal_browser_view_disable_states_.end()) {
    return;
  }
  const auto browser_view = it->second.browser_view;
  const auto window = it->second.window;
  const auto focus = it->second.restore_focus;
  const auto overlay_controller = it->second.overlay_controller;
  const auto current_focus = window && window->IsValid()
      ? window->GetFocusedView() : nullptr;
  const auto can_restore_focus = restore_focus &&
      (!current_focus || (overlay_controller && overlay_controller->IsValid() &&
       current_focus->IsSame(overlay_controller->GetContentsView())));
  const auto restore_browser_view_enabled =
      it->second.restore_browser_view_enabled;
  modal_browser_view_disable_states_.erase(it);
  UnregisterMuonModalInput(window);
  if (overlay_controller && overlay_controller->IsValid()) {
    overlay_controller->Destroy();
  }
  if (restore_browser_view_enabled && browser_view && browser_view->IsValid()) {
    browser_view->SetEnabled(true);
  }
  if (window && window->IsValid() && !window->IsClosed()) {
    UpdateRegisteredMuonDraggableRegions(window);
    if (can_restore_focus && window->IsVisible() && focus && focus->IsValid() &&
        focus->IsFocusable() && focus->GetWindow() &&
        focus->GetWindow()->IsSame(window) &&
        !window->GetFocusedView()) {
      focus->RequestFocus();
    }
  }
}

void MuonClient::ClearContextMenuRegistrationForBrowser(int browser_id) {
  context_menu_registrations_.erase(browser_id);
  active_context_menu_commands_by_browser_.erase(browser_id);
}

bool MuonClient::SetContextMenuItemsForBrowser(
    const PendingPluginCall& call,
    std::string* error_message) {
  if (!call.browser) {
    if (error_message != nullptr) {
      *error_message = "muon browser is unavailable";
    }
    return false;
  }
  if (!call.frame || !call.frame->IsValid()) {
    if (error_message != nullptr) {
      *error_message = "muon browser frame is unavailable";
    }
    return false;
  }
  if (!call.encoded_args || call.encoded_args->GetSize() != 2 ||
      call.encoded_args->GetType(0) != VTYPE_STRING ||
      call.encoded_args->GetType(1) != VTYPE_STRING) {
    if (error_message != nullptr) {
      *error_message = "Invalid context menu items";
    }
    return false;
  }

  const auto items_json = call.encoded_args->GetString(0).ToString();
  const auto token = call.encoded_args->GetString(1).ToString();
  if (token.empty()) {
    if (error_message != nullptr) {
      *error_message = "Invalid context menu token";
    }
    return false;
  }
  BrowserContextMenuRegistration registration;
  registration.token = token;
  registration.frame = call.frame;
  if (!ParseMuonBrowserContextMenuItemsJson(items_json, &registration.items,
                                            error_message)) {
    return false;
  }

  const auto browser_id = call.browser->GetIdentifier();
  context_menu_registrations_[browser_id] = std::move(registration);
  active_context_menu_commands_by_browser_.erase(browser_id);
  return true;
}

bool MuonClient::ClearContextMenuItemsForBrowser(
    const PendingPluginCall& call,
    std::string* error_message) {
  if (!call.browser) {
    if (error_message != nullptr) {
      *error_message = "muon browser is unavailable";
    }
    return false;
  }
  if (!call.encoded_args || call.encoded_args->GetSize() != 0) {
    if (error_message != nullptr) {
      *error_message = "Invalid context menu clear request";
    }
    return false;
  }
  ClearContextMenuRegistrationForBrowser(call.browser->GetIdentifier());
  return true;
}

void MuonClient::DispatchContextMenuCommand(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefContextMenuParams> params,
    const ActiveContextMenuCommand& command) {
  CefRefPtr<CefFrame> target_frame = command.frame;
  if ((!target_frame || !target_frame->IsValid()) && browser) {
    target_frame = browser->GetMainFrame();
  }
  if (!target_frame || !target_frame->IsValid()) {
    return;
  }

  const auto detail_json =
      CreateContextMenuCommandDetailJson(params, command.token, command.id);
  auto script =
      std::string("(() => { const detail = ") + detail_json +
      "; if (typeof globalThis.dispatchEvent === \"function\" && "
      "typeof globalThis.CustomEvent === \"function\") { "
      "globalThis.dispatchEvent(new globalThis.CustomEvent("
      "\"muon-browser-context-menu-command\", { detail })); } })();";
  target_frame->ExecuteJavaScript(
      script, "muon://browser/context-menu-command", 1);
}

void MuonClient::ClearTrayRegistrationsForBrowser(int browser_id) {
  tray_registrations_by_browser_.erase(browser_id);
  if (tray_service_) {
    tray_service_->RemoveTraysForBrowser(browser_id);
  }
}

MuonBrowserTrayEventCallback MuonClient::CreateTrayEventCallback(
    int browser_id) {
  return [this, browser_id](const MuonBrowserTrayEvent& event) {
    if (!CefCurrentlyOn(TID_UI)) {
      return;
    }
    DispatchTrayEvent(browser_id, event);
  };
}

bool MuonClient::ResolveTitleBarTrayIconForBrowser(
    int browser_id,
    MuonBrowserTrayIcon* icon,
    std::string* error_message) const {
  if (icon == nullptr || error_message == nullptr) {
    return false;
  }
  const auto current_icon = title_bar_tray_icons_by_browser_.find(browser_id);
  if (current_icon != title_bar_tray_icons_by_browser_.end()) {
    *icon = current_icon->second;
    return true;
  }
  if (has_default_title_bar_tray_icon_) {
    *icon = default_title_bar_tray_icon_;
    return true;
  }
  *error_message = "Default tray icon is unavailable";
  return false;
}

void MuonClient::UpdateFollowingTrayIconForBrowser(
    int browser_id,
    const MuonTitleBarIcon* icon) {
  if (browser_id <= 0) {
    return;
  }
  if (icon == nullptr || icon->bitmap == nullptr) {
    title_bar_tray_icons_by_browser_.erase(browser_id);
    return;
  }
  MuonBrowserTrayIcon tray_icon;
  std::string error_message;
  if (!LoadMuonBrowserTrayIconFromTitleBarIcon(
          *icon, "current title bar icon", &tray_icon, &error_message)) {
    title_bar_tray_icons_by_browser_.erase(browser_id);
    return;
  }
  title_bar_tray_icons_by_browser_[browser_id] = tray_icon;
  if (tray_service_) {
    tray_service_->SetFollowingTrayIconForBrowser(browser_id, tray_icon);
  }
}

bool MuonClient::CreateTrayForBrowser(const PendingPluginCall& call,
                                      std::string* tray_id,
                                      std::string* error_message) {
  if (tray_id == nullptr || error_message == nullptr) {
    return false;
  }
  if (!call.browser) {
    *error_message = "muon browser is unavailable";
    return false;
  }
  if (!call.frame || !call.frame->IsValid()) {
    *error_message = "muon browser frame is unavailable";
    return false;
  }
  if (!call.encoded_args || call.encoded_args->GetSize() != 2 ||
      call.encoded_args->GetType(0) != VTYPE_STRING ||
      call.encoded_args->GetType(1) != VTYPE_STRING) {
    *error_message = "Invalid tray options";
    return false;
  }

  const auto options_json = call.encoded_args->GetString(0).ToString();
  const auto token = call.encoded_args->GetString(1).ToString();
  if (token.empty()) {
    *error_message = "Invalid tray token";
    return false;
  }
  MuonBrowserTrayOptions options;
  if (!ParseMuonBrowserTrayOptionsJson(options_json, &options, error_message)) {
    return false;
  }
  MuonBrowserTrayIcon icon;
  if (options.follow_title_bar_icon) {
    if (!ResolveTitleBarTrayIconForBrowser(call.browser->GetIdentifier(), &icon,
                                           error_message)) {
      return false;
    }
  } else {
    if (!LoadMuonBrowserTrayIconFromStorage(app_storage_, options.icon_path,
                                            &icon, error_message)) {
      return false;
    }
  }
  if (!tray_service_) {
    *error_message = "System tray service is unavailable";
    return false;
  }
  const auto browser_id = call.browser->GetIdentifier();
  if (!tray_service_->CreateTray(browser_id, options, std::move(icon),
                                 CreateTrayEventCallback(browser_id), tray_id,
                                 error_message)) {
    return false;
  }
  BrowserTrayRegistration registration;
  registration.token = token;
  registration.frame = call.frame;
  tray_registrations_by_browser_[browser_id][*tray_id] =
      std::move(registration);
  return true;
}

bool MuonClient::SetTrayMenuForBrowser(const PendingPluginCall& call,
                                       std::string* error_message) {
  if (!call.browser) {
    if (error_message != nullptr) {
      *error_message = "muon browser is unavailable";
    }
    return false;
  }
  if (!call.frame || !call.frame->IsValid()) {
    if (error_message != nullptr) {
      *error_message = "muon browser frame is unavailable";
    }
    return false;
  }
  if (!call.encoded_args || call.encoded_args->GetSize() != 3 ||
      call.encoded_args->GetType(0) != VTYPE_STRING ||
      call.encoded_args->GetType(1) != VTYPE_STRING ||
      call.encoded_args->GetType(2) != VTYPE_STRING) {
    if (error_message != nullptr) {
      *error_message = "Invalid tray menu";
    }
    return false;
  }
  const auto tray_id = call.encoded_args->GetString(0).ToString();
  const auto items_json = call.encoded_args->GetString(1).ToString();
  const auto token = call.encoded_args->GetString(2).ToString();
  if (!IsValidMuonBrowserTrayId(tray_id)) {
    if (error_message != nullptr) {
      *error_message = "Tray id is invalid: " + tray_id;
    }
    return false;
  }
  if (token.empty()) {
    if (error_message != nullptr) {
      *error_message = "Invalid tray token";
    }
    return false;
  }
  std::vector<MuonBrowserTrayMenuItem> menu_items;
  if (!ParseMuonBrowserTrayMenuItemsJson(items_json, &menu_items,
                                         error_message)) {
    return false;
  }
  if (!tray_service_) {
    if (error_message != nullptr) {
      *error_message = "System tray service is unavailable";
    }
    return false;
  }
  if (!tray_service_->SetTrayMenu(call.browser->GetIdentifier(), tray_id,
                                  std::move(menu_items),
                                  CreateTrayEventCallback(
                                      call.browser->GetIdentifier()),
                                  error_message)) {
    return false;
  }
  BrowserTrayRegistration registration;
  registration.token = token;
  registration.frame = call.frame;
  tray_registrations_by_browser_[call.browser->GetIdentifier()][tray_id] =
      std::move(registration);
  return true;
}

bool MuonClient::SetTrayIconForBrowser(const PendingPluginCall& call,
                                       std::string* error_message) {
  if (!call.browser) {
    if (error_message != nullptr) {
      *error_message = "muon browser is unavailable";
    }
    return false;
  }
  if (!call.encoded_args || call.encoded_args->GetSize() != 2 ||
      call.encoded_args->GetType(0) != VTYPE_STRING ||
      call.encoded_args->GetType(1) != VTYPE_STRING) {
    if (error_message != nullptr) {
      *error_message = "Invalid tray icon";
    }
    return false;
  }
  const auto tray_id = call.encoded_args->GetString(0).ToString();
  const auto icon_path = call.encoded_args->GetString(1).ToString();
  if (!IsValidMuonBrowserTrayId(tray_id) || icon_path.empty()) {
    if (error_message != nullptr) {
      *error_message = "Invalid tray icon";
    }
    return false;
  }
  MuonBrowserTrayIcon icon;
  if (!LoadMuonBrowserTrayIconFromStorage(app_storage_, icon_path, &icon,
                                          error_message)) {
    return false;
  }
  if (!tray_service_) {
    if (error_message != nullptr) {
      *error_message = "System tray service is unavailable";
    }
    return false;
  }
  return tray_service_->SetTrayIcon(call.browser->GetIdentifier(), tray_id,
                                   std::move(icon), error_message);
}

bool MuonClient::SetTrayTooltipForBrowser(const PendingPluginCall& call,
                                          std::string* error_message) {
  if (!call.browser) {
    if (error_message != nullptr) {
      *error_message = "muon browser is unavailable";
    }
    return false;
  }
  if (!call.encoded_args || call.encoded_args->GetSize() != 2 ||
      call.encoded_args->GetType(0) != VTYPE_STRING ||
      call.encoded_args->GetType(1) != VTYPE_STRING) {
    if (error_message != nullptr) {
      *error_message = "Invalid tray tooltip";
    }
    return false;
  }
  const auto tray_id = call.encoded_args->GetString(0).ToString();
  if (!IsValidMuonBrowserTrayId(tray_id)) {
    if (error_message != nullptr) {
      *error_message = "Tray id is invalid: " + tray_id;
    }
    return false;
  }
  if (!tray_service_) {
    if (error_message != nullptr) {
      *error_message = "System tray service is unavailable";
    }
    return false;
  }
  return tray_service_->SetTrayTooltip(
      call.browser->GetIdentifier(), tray_id,
      call.encoded_args->GetString(1).ToString(), error_message);
}

bool MuonClient::RemoveTrayForBrowser(const PendingPluginCall& call,
                                      std::string* error_message) {
  if (!call.browser) {
    if (error_message != nullptr) {
      *error_message = "muon browser is unavailable";
    }
    return false;
  }
  if (!call.encoded_args || call.encoded_args->GetSize() != 1 ||
      call.encoded_args->GetType(0) != VTYPE_STRING) {
    if (error_message != nullptr) {
      *error_message = "Invalid tray removal request";
    }
    return false;
  }
  const auto tray_id = call.encoded_args->GetString(0).ToString();
  if (!IsValidMuonBrowserTrayId(tray_id)) {
    if (error_message != nullptr) {
      *error_message = "Tray id is invalid: " + tray_id;
    }
    return false;
  }
  const auto browser_id = call.browser->GetIdentifier();
  if (!tray_service_) {
    if (error_message != nullptr) {
      *error_message = "System tray service is unavailable";
    }
    return false;
  }
  if (!tray_service_->RemoveTray(browser_id, tray_id, error_message)) {
    return false;
  }
  const auto browser_iterator = tray_registrations_by_browser_.find(browser_id);
  if (browser_iterator != tray_registrations_by_browser_.end()) {
    browser_iterator->second.erase(tray_id);
    if (browser_iterator->second.empty()) {
      tray_registrations_by_browser_.erase(browser_iterator);
    }
  }
  return true;
}

void MuonClient::DispatchTrayEvent(int browser_id,
                                   const MuonBrowserTrayEvent& event) {
  CEF_REQUIRE_UI_THREAD();
  const auto browser_iterator = browsers_by_id_.find(browser_id);
  if (browser_iterator == browsers_by_id_.end()) {
    return;
  }
  const auto registrations_iterator =
      tray_registrations_by_browser_.find(browser_id);
  if (registrations_iterator == tray_registrations_by_browser_.end()) {
    return;
  }
  const auto registration_iterator =
      registrations_iterator->second.find(event.tray_id);
  if (registration_iterator == registrations_iterator->second.end()) {
    return;
  }

  CefRefPtr<CefFrame> target_frame = registration_iterator->second.frame;
  if (!target_frame || !target_frame->IsValid()) {
    target_frame = browser_iterator->second->GetMainFrame();
  }
  if (!target_frame || !target_frame->IsValid()) {
    return;
  }

  const auto detail_json = CreateMuonBrowserTrayEventDetailJson(
      registration_iterator->second.token, event);
  auto script = std::string("(() => { const detail = ") + detail_json +
                "; if (typeof globalThis.dispatchEvent === \"function\" && "
                "typeof globalThis.CustomEvent === \"function\") { "
                "globalThis.dispatchEvent(new globalThis.CustomEvent("
                "\"muon-browser-tray-event\", { detail })); } })();";
  target_frame->ExecuteJavaScript(script, "muon://browser/tray-event", 1);
}

void MuonClient::SetFullscreen(CefRefPtr<CefBrowser> browser,
                                bool fullscreen) {
  CefRefPtr<CefWindow> window;
  std::string error_message;
  if (!GetBrowserViewAndWindow(browser, nullptr, &window, &error_message)) {
    return;
  }
  SetMuonWindowFullscreen(window, fullscreen);
}

void MuonClient::ToggleFullscreen(CefRefPtr<CefBrowser> browser) {
  CefRefPtr<CefWindow> window;
  std::string error_message;
  if (!GetBrowserViewAndWindow(browser, nullptr, &window, &error_message)) {
    return;
  }
  SetFullscreen(browser, !window->IsFullscreen());
}

void MuonClient::ZoomBrowser(CefRefPtr<CefBrowser> browser,
                              cef_zoom_command_t command) {
  if (!browser) {
    return;
  }
  const auto host = browser->GetHost();
  if (host && host->CanZoom(command)) {
    host->Zoom(command);
  }
}

std::string MuonClient::CreatePendingSharedKey(
    const std::string& message_name,
    const MuonRpcOwner& context,
    int call_id) {
  return message_name + ":" + std::to_string(context.browser_id) + ":" +
         context.frame_id + ":" +
         std::to_string(context.context_id) + ":" +
         std::to_string(call_id);
}

bool MuonClient::IsPluginPageAllowed(
    CefRefPtr<CefFrame> frame,
    const std::shared_ptr<MuonNetworkPolicy>& plugin_page_policy) {
  if (!frame || !frame->IsMain() || !plugin_page_policy) {
    return false;
  }
  const auto url = frame->GetURL().ToString();
  if (url.rfind("devtools://", 0) == 0 ||
      url.rfind("chrome-devtools://", 0) == 0) {
    return false;
  }
  return plugin_page_policy->IsAllowedUrl(url);
}

bool MuonClient::IsPopupTargetUrlKnown(const std::string& url) {
  return IsMuonKnownPopupTargetUrl(url);
}

void MuonClient::DispatchPluginCall(
    const PendingPluginCall& call,
    std::shared_ptr<MuonSharedBufferPayload> payload) {
  if (!plugin_runtime_ || !rpc_bridge_ || !rpc_host_) {
    RejectPluginCall(call, "muon plugin runtime is unavailable");
    return;
  }

  auto prepared_call = call;
  auto modal_browser_id = 0;
  auto modal_owner_window_handle = CefWindowHandle{};
  auto invoke_args = prepared_call.encoded_args;
  const auto fs_dialog_call =
      !call.proxy_call && IsFsDialogFunction(call.function_id);
  const auto fs_dialog_modal =
      fs_dialog_call && ReadFsDialogModal(call.encoded_args);
  if (fs_dialog_modal) {
    std::string error_message;
    if (!BeginModalBrowserViewDisable(call.browser, &modal_browser_id,
                                      &modal_owner_window_handle,
                                      &error_message)) {
      RejectPluginCall(call, error_message);
      return;
    }
    if (!CreateFsDialogArgsWithOwnerBrowserId(
            call.encoded_args, modal_browser_id, modal_owner_window_handle,
            &invoke_args, &error_message)) {
      EndModalBrowserViewDisable(modal_browser_id);
      RejectPluginCall(call, error_message);
      return;
    }
  }
  prepared_call.encoded_args = invoke_args;
  prepared_call.modal_browser_id = modal_browser_id;
  prepared_call.track_fs_dialog_call = fs_dialog_call;
  prepared_call.cancel_fs_dialog_on_owner_close = fs_dialog_modal;

  MuonRpcCallRequest request;
  request.owner = call.context;
  request.call_id = call.call_id > 0
                        ? static_cast<uint32_t>(call.call_id)
                        : 0;
  request.kind = call.proxy_call ? MuonRpcCallKind::PluginProxy
                                 : MuonRpcCallKind::Plugin;
  request.function_id = call.function_id;
  request.proxy_lease_token = call.proxy_lease_token;
  request.capability.id = call.capability_id;
  request.capability.function_path = call.capability_function_path;
  auto argument_types = std::vector<MuonTypeMetadata>{};
  auto error_message = std::string{};
  if (!plugin_runtime_->GetCallArgumentTypes(
          request, &argument_types, &error_message) ||
      !rpc_bridge_->DecodeArguments(
          request.owner, argument_types, invoke_args, std::move(payload),
          &request.arguments, &error_message)) {
    if (modal_browser_id != 0) {
      EndModalBrowserViewDisable(modal_browser_id);
    }
    RejectPluginCall(call, error_message.empty()
                               ? "Invalid muon plugin call"
                               : error_message);
    return;
  }

  const auto call_key = CreateMuonRpcCallKey(request.owner, request.call_id);
  if (active_rpc_calls_.find(call_key) != active_rpc_calls_.end()) {
    if (modal_browser_id != 0) {
      EndModalBrowserViewDisable(modal_browser_id);
    }
    RejectPluginCall(call, "Duplicate muon plugin call");
    return;
  }
  active_rpc_calls_.emplace(call_key, std::move(prepared_call));
  if (!rpc_host_->DispatchCall(request)) {
    const auto active_iterator = active_rpc_calls_.find(call_key);
    if (active_iterator != active_rpc_calls_.end() &&
        active_iterator->second.modal_browser_id != 0) {
      EndModalBrowserViewDisable(
          active_iterator->second.modal_browser_id);
    }
    active_rpc_calls_.erase(call_key);
    RejectPluginCall(call, "Invalid muon plugin call");
  }
}

void MuonClient::InvokeRpcPlugin(const MuonRpcCallRequest& request,
                                 MuonRpcHostCompletion completion) {
  const auto call_key = CreateMuonRpcCallKey(request.owner, request.call_id);
  const auto call_iterator = active_rpc_calls_.find(call_key);
  if (!plugin_runtime_ || call_iterator == active_rpc_calls_.end()) {
    MuonRpcCallResult result;
    result.owner = request.owner;
    result.call_id = request.call_id;
    result.success = false;
    result.error_message = "muon plugin call state is unavailable";
    completion(result);
    return;
  }
  const auto call = call_iterator->second;
  const auto fs_dialog_policy =
      call.cancel_fs_dialog_on_owner_close
          ? PendingFsDialogPolicy::CancelOnOwnerClose
          : PendingFsDialogPolicy::KeepAliveOnly;
  if (call.track_fs_dialog_call) {
    BeginPendingFsDialogCall(call.context.browser_id, fs_dialog_policy);
  }
  CefRefPtr<MuonClient> self(this);
  auto bound_request = request;
  BindMuonNotificationWatchOwner(bound_request, plugin_runtime_->GetFunctions());
  BindMuonServiceOwner(bound_request, plugin_runtime_->GetFunctions());
  BindMuonLauncherCaller(bound_request, plugin_runtime_->GetFunctions());
  BindMuonServerOwner(bound_request, plugin_runtime_->GetFunctions());
  plugin_runtime_->Invoke(
      bound_request,
      [self, completion = std::move(completion), call_key,
       modal_browser_id = call.modal_browser_id,
       track_fs_dialog_call = call.track_fs_dialog_call,
       fs_dialog_browser_id = call.context.browser_id,
       fs_dialog_policy](const MuonRpcCallResult& result) mutable {
        if (modal_browser_id != 0) {
          self->EndModalBrowserViewDisable(modal_browser_id);
          const auto active_iterator =
              self->active_rpc_calls_.find(call_key);
          if (active_iterator != self->active_rpc_calls_.end()) {
            active_iterator->second.modal_browser_id = 0;
          }
        }
        completion(result);
        if (track_fs_dialog_call) {
          self->EndPendingFsDialogCall(fs_dialog_browser_id,
                                       fs_dialog_policy);
        }
      });
}

void MuonClient::InvokeRpcPlatform(const MuonRpcCallRequest& request,
                                   MuonRpcHostCompletion completion) {
  const auto call_key = CreateMuonRpcCallKey(request.owner, request.call_id);
  const auto call_iterator = active_rpc_calls_.find(call_key);
  if (call_iterator == active_rpc_calls_.end()) {
    MuonRpcCallResult result;
    result.owner = request.owner;
    result.call_id = request.call_id;
    result.success = false;
    result.error_message = "muon platform call state is unavailable";
    completion(result);
    return;
  }
  // Built-in operations preserve the historical ordering that reports the
  // result before applying the browser action. The synchronous completion
  // removes active_rpc_calls_, so retain the CEF objects for the whole action.
  const auto call = call_iterator->second;
  platform_rpc_completions_[call_key] = std::move(completion);
  DispatchBuiltinBrowserCall(
      static_cast<MuonBuiltinBrowserFunctionKind>(
          plugin_runtime_->GetPlatformFunctionRouteId(request.function_id)),
      call);
}

void MuonClient::SendRpcResult(const MuonRpcCallResult& result) {
  const auto call_key = CreateMuonRpcCallKey(result.owner, result.call_id);
  const auto call_iterator = active_rpc_calls_.find(call_key);
  if (call_iterator != active_rpc_calls_.end()) {
    if (call_iterator->second.modal_browser_id != 0) {
      EndModalBrowserViewDisable(call_iterator->second.modal_browser_id);
    }
    active_rpc_calls_.erase(call_iterator);
  }
  platform_rpc_completions_.erase(call_key);
  auto error_message = std::string{};
  if (!rpc_bridge_ || !rpc_bridge_->SendMessage(result, &error_message)) {
    if (!error_message.empty()) {
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelDebug, error_message);
    }
  }
}

void MuonClient::CompleteRendererFunctionResult(
    const MuonRpcOwner& owner,
    CefRefPtr<CefProcessMessage> message,
    std::shared_ptr<MuonSharedBufferPayload> payload) {
  if (!plugin_runtime_ || !rpc_bridge_ || !message) {
    return;
  }
  const auto args = message->GetArgumentList();
  if (!args || args->GetSize() < 1 || args->GetType(0) != VTYPE_INT ||
      args->GetInt(0) <= 0) {
    return;
  }
  const auto call_id = static_cast<uint32_t>(args->GetInt(0));
  MuonTypeMetadata return_type;
  if (!plugin_runtime_->GetRendererFunctionReturnType(
          owner, call_id, &return_type)) {
    return;
  }
  MuonRpcRendererFunctionResult result;
  auto error_message = std::string{};
  if (!rpc_bridge_->DecodeRendererFunctionResult(
          owner, return_type, message, std::move(payload), &result,
          &error_message)) {
    RejectRendererFunctionResult(owner, call_id, error_message);
    return;
  }
  plugin_runtime_->CompleteRendererFunctionCall(result);
}

void MuonClient::RejectRendererFunctionResult(
    const MuonRpcOwner& owner,
    uint32_t call_id,
    const std::string& error_message) {
  if (!plugin_runtime_) {
    return;
  }
  MuonTypeMetadata return_type;
  if (!plugin_runtime_->GetRendererFunctionReturnType(
          owner, call_id, &return_type)) {
    return;
  }
  MuonRpcRendererFunctionResult result;
  result.owner = owner;
  result.call_id = call_id;
  result.success = false;
  result.error_message = error_message.empty()
                             ? "Renderer function result is invalid"
                             : error_message;
  plugin_runtime_->CompleteRendererFunctionCall(result);
}

void MuonClient::DispatchBuiltinBrowserCall(
    MuonBuiltinBrowserFunctionKind kind,
    const PendingPluginCall& call) {
  CEF_REQUIRE_UI_THREAD();

  std::string error_message;
  if (!call.browser) {
    std::ostringstream log;
    log << "MuonClient DispatchBuiltinBrowserCall no_browser kind="
        << GetMuonBuiltinBrowserFunctionKindName(kind);
    AppendMuonCloseDebugLog(log.str());
    RejectPluginCall(call, "muon browser is unavailable");
    return;
  }
  {
    std::ostringstream log;
    log << "MuonClient DispatchBuiltinBrowserCall kind="
        << GetMuonBuiltinBrowserFunctionKindName(kind)
        << " browser=" << FormatMuonCloseDebugPointer(call.browser.get())
        << " browser_id=" << call.browser->GetIdentifier()
        << " tracked=" << browsers_by_id_.size()
        << " pending_fs=" << pending_fs_dialog_calls_
        << " quit_requested="
        << FormatMuonCloseDebugBool(message_loop_quit_requested_);
    AppendMuonCloseDebugLog(log.str());
  }

  MuonRpcCallResult result;
  result.owner = call.context;
  result.call_id = static_cast<uint32_t>(call.call_id);
  result.success = true;
  result.value.type = CreateMuonPrimitiveType(MUON_TYPE_VOID);

  switch (kind) {
    case MuonBuiltinBrowserFunctionKind::Reload:
      SendPluginResult(call.context, call.frame, call.call_id, result);
      call.browser->Reload();
      break;
    case MuonBuiltinBrowserFunctionKind::HardReload:
      SendPluginResult(call.context, call.frame, call.call_id, result);
      call.browser->ReloadIgnoreCache();
      break;
    case MuonBuiltinBrowserFunctionKind::ToggleFullscreen:
      if (!GetBrowserViewAndWindow(call.browser, nullptr, nullptr,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      ToggleFullscreen(call.browser);
      break;
    case MuonBuiltinBrowserFunctionKind::EnterFullscreen:
      if (!GetBrowserViewAndWindow(call.browser, nullptr, nullptr,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      SetFullscreen(call.browser, true);
      break;
    case MuonBuiltinBrowserFunctionKind::ExitFullscreen:
      if (!GetBrowserViewAndWindow(call.browser, nullptr, nullptr,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      SetFullscreen(call.browser, false);
      break;
    case MuonBuiltinBrowserFunctionKind::ZoomIn:
      SendPluginResult(call.context, call.frame, call.call_id, result);
      ZoomBrowser(call.browser, CEF_ZOOM_COMMAND_IN);
      break;
    case MuonBuiltinBrowserFunctionKind::ZoomOut:
      SendPluginResult(call.context, call.frame, call.call_id, result);
      ZoomBrowser(call.browser, CEF_ZOOM_COMMAND_OUT);
      break;
    case MuonBuiltinBrowserFunctionKind::ResetZoom:
      SendPluginResult(call.context, call.frame, call.call_id, result);
      ZoomBrowser(call.browser, CEF_ZOOM_COMMAND_RESET);
      break;
    case MuonBuiltinBrowserFunctionKind::Show: {
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      ShowMuonWindow(window);
      NotifyAppStateChanged();
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Hide: {
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      window->Hide();
      NotifyAppStateChanged();
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Focus: {
      CefRefPtr<CefBrowserView> browser_view;
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, &browser_view, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
#if defined(OS_LINUX)
      if (PresentMuonModalDialog(window)) {
        break;
      }
#endif
      ShowMuonWindow(window);
      window->Activate();
      browser_view->RequestFocus();
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Blur: {
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      window->Deactivate();
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Minimize: {
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      window->Minimize();
      NotifyAppStateChanged();
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Maximize: {
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      window->Maximize();
      NotifyAppStateChanged();
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Restore: {
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      window->Restore();
      NotifyAppStateChanged();
      break;
    }
    case MuonBuiltinBrowserFunctionKind::SetTitleBarVisibility: {
      if (!call.encoded_args || call.encoded_args->GetSize() != 1 ||
          call.encoded_args->GetType(0) != VTYPE_BOOL) {
        RejectPluginCall(call, "Invalid title bar visibility");
        return;
      }
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      const auto visible = call.encoded_args->GetBool(0);
      SendPluginResult(call.context, call.frame, call.call_id, result);
      if (!SetRegisteredMuonTitleBarVisibilityForBrowser(
              call.browser->GetIdentifier(), visible)) {
        SetRegisteredMuonTitleBarVisibility(window, visible);
      }
      break;
    }
    case MuonBuiltinBrowserFunctionKind::SetTitleBarIcon: {
      if (!call.encoded_args || call.encoded_args->GetSize() != 1) {
        RejectPluginCall(call, "Invalid title bar icon");
        return;
      }
      const auto arg_type = call.encoded_args->GetType(0);
      if (arg_type == VTYPE_NULL) {
        BeginTitleBarIconUpdateForBrowser(call.browser->GetIdentifier());
        if (!SetTitleBarIconForBrowser(call.browser, nullptr,
                                       &error_message)) {
          RejectPluginCall(call, error_message);
          return;
        }
        SendPluginResult(call.context, call.frame, call.call_id, result);
        break;
      }
      if (arg_type != VTYPE_STRING) {
        RejectPluginCall(call, "Invalid title bar icon");
        return;
      }
      MuonTitleBarIcon icon;
      const auto icon_path = call.encoded_args->GetString(0).ToString();
      const auto icon_loaded =
          IsCustomMuonTitleBar(title_bar_manifest_)
              ? LoadMuonTitleBarIconDataUrlFromStorage(
                    app_storage_, icon_path, &icon, &error_message)
              : LoadMuonTitleBarIconFromStorage(
                    app_storage_, icon_path, &icon, &error_message);
      if (!icon_loaded) {
        RejectPluginCall(call, error_message);
        return;
      }
      BeginTitleBarIconUpdateForBrowser(call.browser->GetIdentifier());
      if (!SetTitleBarIconForBrowser(call.browser, &icon, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::AppGetCapabilities:
      result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
      result.value.string_value = R"({"suspending":false,"resumed":false,"memoryPressure":false})";
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    case MuonBuiltinBrowserFunctionKind::AppGetState:
    case MuonBuiltinBrowserFunctionKind::AppWatchState: {
      std::set<CefWindow*> windows;
      size_t visible = 0;
      bool active = false;
      for (const auto& [id, browser] : browsers_by_id_) {
        CefRefPtr<CefWindow> window;
        if (!browser || !browser->IsValid() ||
            !GetBrowserViewAndWindow(browser, nullptr, &window, &error_message) ||
            window->IsClosed() || !windows.insert(window.get()).second) continue;
        if (window->IsVisible() && !window->IsMinimized()) {
          ++visible;
          active |= window->IsActive();
        }
      }
      std::ostringstream state;
      state << std::boolalpha << R"({"windowCount":)" << windows.size()
            << R"(,"visibleWindowCount":)" << visible
            << R"(,"foreground":)" << (visible > 0)
            << R"(,"active":)" << active << "}";
      result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
      result.value.string_value = state.str();
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::GetFileDragCapabilities:
      result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
#if defined(__APPLE__)
      result.value.string_value = R"({"receive":{"state":"unsupported","reason":"Unavailable on macOS"},"send":{"state":"unsupported","reason":"Unavailable on macOS"}})";
#else
      result.value.string_value = R"({"receive":{"state":"supported","reason":null},"send":{"state":"unsupported","reason":"Use document export"}})";
#endif
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    case MuonBuiltinBrowserFunctionKind::WatchFileDrops:
#if defined(__APPLE__)
      RejectPluginCall(call, "File drops are unavailable on macOS");
#else
      SendPluginResult(call.context, call.frame, call.call_id, result);
#endif
      break;
    case MuonBuiltinBrowserFunctionKind::GetWindowBounds: {
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      const auto bounds = window->GetBounds();
      result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
      result.value.string_value = "{\"x\":" + std::to_string(bounds.x) +
                                  ",\"y\":" + std::to_string(bounds.y) +
                                  ",\"width\":" +
                                  std::to_string(bounds.width) +
                                  ",\"height\":" +
                                  std::to_string(bounds.height) + "}";
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::SetWindowBounds: {
      if (!call.encoded_args || call.encoded_args->GetSize() != 4) {
        RejectPluginCall(call, "Invalid window bounds");
        return;
      }
      for (auto index = size_t{0}; index < 4; ++index) {
        if (call.encoded_args->GetType(index) != VTYPE_INT) {
          RejectPluginCall(call, "Invalid window bounds");
          return;
        }
      }
      const auto x = call.encoded_args->GetInt(0);
      const auto y = call.encoded_args->GetInt(1);
      const auto width = call.encoded_args->GetInt(2);
      const auto height = call.encoded_args->GetInt(3);
      if (width <= 0 || height <= 0) {
        RejectPluginCall(call, "Invalid window bounds");
        return;
      }
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      window->SetBounds(CefRect(x, y, width, height));
      break;
    }
    case MuonBuiltinBrowserFunctionKind::SetContextMenuItems: {
      if (!SetContextMenuItemsForBrowser(call, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::ClearContextMenuItems: {
      if (!ClearContextMenuItemsForBrowser(call, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::CreateTray: {
      std::string tray_id;
      if (!CreateTrayForBrowser(call, &tray_id, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
      result.value.string_value = tray_id;
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::SetTrayMenu: {
      if (!SetTrayMenuForBrowser(call, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::SetTrayIcon: {
      if (!SetTrayIconForBrowser(call, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::SetTrayTooltip: {
      if (!SetTrayTooltipForBrowser(call, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::RemoveTray: {
      if (!RemoveTrayForBrowser(call, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Close: {
      CefRefPtr<CefWindow> window;
      if (!GetBrowserViewAndWindow(call.browser, nullptr, &window,
                                   &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      const auto browser_id = call.browser->GetIdentifier();
      {
        std::ostringstream log;
        log << "MuonClient BuiltinClose begin browser_id=" << browser_id
            << " window=" << FormatMuonCloseDebugPointer(window.get())
            << " tracked=" << browsers_by_id_.size()
            << " pending_fs=" << pending_fs_dialog_calls_;
        AppendMuonCloseDebugLog(log.str());
      }
      const auto pending_iterator =
          pending_fs_dialog_calls_by_browser_.find(browser_id);
      if (pending_iterator != pending_fs_dialog_calls_by_browser_.end() &&
          pending_iterator->second > 0) {
        quit_message_loop_after_pending_fs_dialogs_ = true;
        quit_message_loop_after_pending_fs_dialogs_browser_id_ = browser_id;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      {
        std::ostringstream log;
        log << "MuonClient BuiltinClose post CloseWindowTask browser_id="
            << browser_id
            << " quit_after_pending="
            << FormatMuonCloseDebugBool(
                   quit_message_loop_after_pending_fs_dialogs_)
            << " quit_after_pending_browser_id="
            << quit_message_loop_after_pending_fs_dialogs_browser_id_;
        AppendMuonCloseDebugLog(log.str());
      }
      CefPostTask(TID_UI, new CloseMuonWindowTask(window));
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Shutdown: {
      if (!call.encoded_args || call.encoded_args->GetSize() != 1 ||
          call.encoded_args->GetType(0) != VTYPE_INT) {
        RejectPluginCall(call, "Invalid shutdown exit code");
        return;
      }
      const auto exit_code = call.encoded_args->GetInt(0);
      if (exit_code == kMuonRecycleExitCode) {
        RejectPluginCall(call, "Invalid shutdown exit code");
        return;
      }
      std::vector<CefRefPtr<CefBrowser>> browsers;
      auto should_start_shutdown = false;
      if (!PrepareShutdown(exit_code, &browsers, &should_start_shutdown,
                           &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      if (should_start_shutdown) {
        std::ostringstream log;
        log << "MuonClient BuiltinShutdown post ShutdownCloseTask browsers="
            << browsers.size() << " exit_code=" << exit_code;
        AppendMuonCloseDebugLog(log.str());
        auto self = CefRefPtr<MuonClient>(this);
        CefPostTask(TID_UI,
                    new CloseMuonBrowsersForShutdownTask(
                        std::move(browsers), [self]() {
                          self->RequestMessageLoopQuit(false);
                        }));
      }
      break;
    }
    case MuonBuiltinBrowserFunctionKind::Recycle: {
      if (!call.encoded_args || call.encoded_args->GetSize() != 0) {
        RejectPluginCall(call, "Invalid recycle request");
        return;
      }
      std::vector<CefRefPtr<CefBrowser>> browsers;
      auto should_start_shutdown = false;
      if (!PrepareShutdown(kMuonRecycleExitCode, &browsers,
                           &should_start_shutdown, &error_message)) {
        RejectPluginCall(call, error_message);
        return;
      }
      SendPluginResult(call.context, call.frame, call.call_id, result);
      if (should_start_shutdown) {
        std::ostringstream log;
        log << "MuonClient BuiltinRecycle post ShutdownCloseTask browsers="
            << browsers.size();
        AppendMuonCloseDebugLog(log.str());
        auto self = CefRefPtr<MuonClient>(this);
        CefPostTask(TID_UI,
                    new CloseMuonBrowsersForShutdownTask(
                        std::move(browsers), [self]() {
                          self->RequestMessageLoopQuit(false);
                        }));
      }
      break;
    }
    case MuonBuiltinBrowserFunctionKind::None:
      RejectPluginCall(call, "Unknown muon browser function");
      return;
  }
}

void MuonClient::RejectPluginCall(const PendingPluginCall& call,
                                   const std::string& error_message) {
  MuonRpcCallResult result;
  result.owner = call.context;
  result.call_id = call.call_id > 0
                       ? static_cast<uint32_t>(call.call_id)
                       : 0;
  result.success = false;
  result.error_message = error_message;
  SendPluginResult(call.context, call.frame, call.call_id, result);
}

CefRefPtr<CefFrame> MuonClient::ResolveRpcFrame(
    const MuonRpcOwner& owner) const {
  CEF_REQUIRE_UI_THREAD();
  if (!IsValidMuonRpcOwner(owner)) {
    return nullptr;
  }
  const auto browser_iterator = browsers_by_id_.find(owner.browser_id);
  if (browser_iterator == browsers_by_id_.end() ||
      !browser_iterator->second || !browser_iterator->second->IsValid()) {
    std::ostringstream log;
    log << "MuonClient ResolveRpcFrame skip reason=browser_unavailable"
        << " browser_id=" << owner.browser_id;
    AppendMuonCloseDebugLog(log.str());
    return nullptr;
  }
  auto frame = owner.frame_id.empty()
                   ? browser_iterator->second->GetMainFrame()
                   : browser_iterator->second->GetFrameByIdentifier(
                         owner.frame_id);
  if (!frame || !frame->IsValid()) {
    std::ostringstream log;
    log << "MuonClient ResolveRpcFrame skip reason=frame_unavailable"
        << " browser_id=" << owner.browser_id
        << " frame_id=" << owner.frame_id;
    AppendMuonCloseDebugLog(log.str());
    return nullptr;
  }
  const auto frame_browser = frame->GetBrowser();
  if (!frame_browser || !frame_browser->IsValid() ||
      frame_browser->GetIdentifier() != owner.browser_id) {
    std::ostringstream log;
    log << "MuonClient ResolveRpcFrame skip reason=detached_frame"
        << " browser_id=" << owner.browser_id;
    AppendMuonCloseDebugLog(log.str());
    return nullptr;
  }
  return frame;
}

void MuonClient::SendPluginResult(const MuonRpcOwner& context,
                                   CefRefPtr<CefFrame> frame,
                                   int call_id,
                                   const MuonRpcCallResult& result) {
  CEF_REQUIRE_UI_THREAD();
  (void)frame;
  auto normalized_result = result;
  normalized_result.owner = context;
  normalized_result.call_id =
      call_id > 0 ? static_cast<uint32_t>(call_id) : 0;
  const auto call_key = CreateMuonRpcCallKey(
      normalized_result.owner, normalized_result.call_id);
  const auto completion_iterator =
      platform_rpc_completions_.find(call_key);
  if (completion_iterator != platform_rpc_completions_.end()) {
    auto completion = std::move(completion_iterator->second);
    platform_rpc_completions_.erase(completion_iterator);
    completion(normalized_result);
    return;
  }
  auto error_message = std::string{};
  if (!rpc_bridge_ ||
      !rpc_bridge_->SendMessage(normalized_result, &error_message)) {
    if (!error_message.empty()) {
      LogMuonMessage(kMuonLogSourceMuon, kMuonLogLevelDebug, error_message);
    }
  }
}
