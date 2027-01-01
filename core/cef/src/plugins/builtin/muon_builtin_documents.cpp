/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "plugins/builtin/muon_builtin_fs.h"
#include "plugins/builtin/muon_builtin_fs_dialogs_plugin.h"
#include "plugins/builtin/muon_builtin_fs_helpers.h"
#include "plugins/builtin/muon_builtin_completion.h"
#include "muon_json_helpers.h"
#include "muon_service_policy.h"
#include "muon_service_renderer_generated.h"

#include "config/muon_config.h"
#include <algorithm>
#include <mutex>
#if defined(__linux__)
#include <glib.h>
#endif
#include <array>
#include <cstring>
#include <filesystem>
#include <map>
#include <memory>
#include <stdexcept>
#include <vector>
#if defined(__linux__)
#include <unistd.h>
#endif

namespace muon_internal {

struct Document {
  std::string path;
  bool directory = false;
  bool readable = false;
  bool writable = false;
  bool export_target = false;
  std::string metadata;
};

// The plugin dispatcher owns the map. Worker tasks only receive a copy of
// the selected path. A picker result must never recreate a released page.
using DocumentPage = std::map<std::string, Document>;
static std::map<std::string, std::shared_ptr<DocumentPage>> document_pages;
static uint64_t next_document = 0;

static Document InspectDocument(const std::filesystem::path& path, bool output, bool read_only = false) {
  namespace fs = std::filesystem;
  Document item;
  const auto status = fs::symlink_status(path);
  item.directory = fs::is_directory(status);
  if (fs::is_symlink(status) || (output ? item.directory :
      (!item.directory && !fs::is_regular_file(status)))) {
    throw std::runtime_error("Unsupported document type");
  }
  item.path = PathToPublicUtf8String(path, false);
  item.export_target = output;
  item.readable = !output;
  item.writable = output || (!item.directory &&
      (status.permissions() & (fs::perms::owner_write | fs::perms::group_write |
                               fs::perms::others_write)) != fs::perms::none);
#if defined(__linux__)
  item.readable = item.readable && access(path.c_str(), R_OK) == 0;
  item.writable = item.writable && (output || access(path.c_str(), W_OK) == 0);
#endif
  if (read_only) item.writable = false;
  auto& json = item.metadata;
  json = ",\"name\":";
  AppendJsonString(&json, PathToUtf8String(path.filename()));
  json += ",\"mimeType\":null,\"size\":";
  auto error = std::error_code{};
  const auto size = fs::is_regular_file(status) ? fs::file_size(path, error) : 0;
  json += error || !fs::is_regular_file(status) ? "null" : "\"" + std::to_string(size) + "\"";
  json += item.directory ? ",\"directory\":true" : ",\"directory\":false";
  json += item.readable ? ",\"readable\":true" : ",\"readable\":false";
  json += item.writable ? ",\"writable\":true}" : ",\"writable\":false}";
  return item;
}

static cardio::promise<void> IssueGrants(
    muon_completion_func completion, std::weak_ptr<DocumentPage> owner,
    std::vector<std::string> paths, bool output, bool enumerate) {
  try {
    auto records = std::vector<Document>{};
    const auto inspect = [&] {
      for (const auto& value : paths) {
        const auto path = CreateLocalFilesystemIoPath(value, LocalFilesystemIoUsage::Tree);
        if (!enumerate) {
          records.push_back(InspectDocument(path, output));
          continue;
        }
        if (!std::filesystem::is_directory(std::filesystem::symlink_status(path)))
          throw std::runtime_error("Document directory is unavailable");
        for (const auto& child : std::filesystem::directory_iterator(path)) {
          const auto status = child.symlink_status();
          if (std::filesystem::is_directory(status) || std::filesystem::is_regular_file(status))
            records.push_back(InspectDocument(child.path(), false));
        }
      }
    };
    co_await RunMuonServiceFileWork(inspect);
    const auto page = owner.lock();
    if (!page) throw std::runtime_error("Document page was released");
    auto result = std::string{"["};
    for (auto& item : records) {
      const auto id = std::to_string(++next_document);
      if (result.size() > 1) result += ",";
      result += "{\"id\":\"" + id + "\"" + item.metadata;
      page->emplace(id, std::move(item));
    }
    CompleteMuonString(completion, result + "]");
  } catch (const std::exception&) {
    CompleteMuonError(completion, "Document is unavailable or permission was revoked");
  }
}

static void Capabilities(muon_completion_func completion) {
  CompleteMuonString(completion, R"({"open":"supported","multiple":"supported","write":"supported","directory":"supported","list":"supported","importFile":"supported","exportFile":"supported"})");
}

template<muon_ui_fs_dialog_kind Kind>
static void Pick(muon_completion_func completion, const char* owner,
                 const char* options, muon_native_function abort) {
  auto& page = document_pages[owner];
  if (!page) page = std::make_shared<DocumentPage>();
  RunMuonFsDialogsOperation(completion, Kind, options, abort,
      [completion, weak = std::weak_ptr(page)](const char* result) {
        MuonJsonDocument json(yyjson_read(result, std::strlen(result), 0));
        const auto array = yyjson_doc_get_root(json.get());
        auto paths = std::vector<std::string>{};
        for (size_t index = 0; index < yyjson_arr_size(array); ++index)
          paths.push_back(ReadJsonString(yyjson_arr_get(array, index)));
        cardio::fire_and_forget(IssueGrants(completion, weak, std::move(paths),
            Kind == MUON_UI_FS_DIALOG_SELECT_SAVE_FILE, false));
      });
}

static const Document* Lookup(muon_completion_func completion, const char* owner, const char* id,
                              bool directory, bool write, bool output = false) {
  const auto page = document_pages.find(owner);
  if (page != document_pages.end() && id) {
    const auto it = page->second->find(id);
    if (it != page->second->end()) {
      const auto& item = it->second;
      if (item.directory == directory && item.export_target == output &&
          (write ? item.writable : item.readable)) return &item;
    }
  }
  CompleteMuonError(completion, "Document access denied or expired");
  return nullptr;
}

static void ReadDocument(muon_completion_func completion, const char* owner,
                         const char* id, muon_native_function abort) {
  if (const auto* file = Lookup(completion, owner, id, false, false))
    muon_builtin_fs_read_file(completion, file->path.c_str(), "{}", abort);
}

static void WriteDocument(muon_completion_func completion, const char* owner,
                          const char* id, muon_buffer_view data, muon_native_function abort) {
  if (const auto* file = Lookup(completion, owner, id, false, true))
    muon_builtin_fs_write_file(completion, file->path.c_str(), data, "{}", abort);
}

template<bool Export>
static void CopyDocument(muon_completion_func completion, const char* owner, const char* id,
                         const char* path, const char* options, muon_native_function progress,
                         muon_native_function abort) {
  if (const auto* file = Lookup(completion, owner, id, false, Export, Export))
    muon_builtin_fs_copy_file(completion, Export ? path : file->path.c_str(),
        Export ? file->path.c_str() : path, options, progress, abort);
}

static void ListChildren(muon_completion_func completion, const char* owner, const char* id) {
  if (const auto* item = Lookup(completion, owner, id, true, false))
    cardio::fire_and_forget(IssueGrants(completion, document_pages.at(owner),
        {item->path}, false, true));
}

static void ReleaseDocument(muon_completion_func completion, const char* owner, const char* id) {
  const auto it = document_pages.find(owner);
  if (it != document_pages.end() && id) it->second->erase(id);
  CompleteMuonVoid(completion);
}

static void ReleaseDocuments(const char* owner) {
  if (owner) document_pages.erase(owner);
}

struct Activation {
  std::string id;
  std::string url;
  std::vector<std::string> paths;
};

static std::mutex activation_mutex;
static uint64_t next_activation = 0;
static std::vector<Activation> activations;
static bool handles_files = false;
static bool handles_urls = false;

static void ActivationCapabilities(muon_completion_func completion) {
  // A packaged handler can process a launch argument even if the user has
  // changed or removed the desktop association since installing the app.
  std::string result = R"({"launch":"unknown","files":)";
  result += handles_files ? "true" : "false";
  result += handles_urls ? R"(,"urls":true})" : R"(,"urls":false})";
  CompleteMuonString(completion, result);
}

static void Acknowledge(muon_completion_func completion, const char* id) {
  {
    std::lock_guard lock(activation_mutex);
    std::erase_if(activations, [id](const auto& item) { return item.id == id; });
  }
  CompleteMuonVoid(completion);
}

static cardio::promise<void> ReadActivations(muon_completion_func completion,
                                             std::weak_ptr<DocumentPage> owner) {
  try {
    std::vector<Activation> events;
    {
      std::lock_guard lock(activation_mutex);
      events = activations;
    }
    std::map<std::string, std::vector<Document>> files;
    const auto inspect = [&] {
      for (const auto& event : events) {
        for (const auto& path : event.paths) {
          try {
            auto item = InspectDocument(CreateLocalFilesystemIoPath(
                path, LocalFilesystemIoUsage::Tree), false, true);
            if (item.directory || !item.readable) continue;
            files[event.id].push_back(std::move(item));
          } catch (const std::exception&) {
            // An expired item does not prevent delivery of other operations.
          }
        }
      }
    };
    co_await RunMuonServiceFileWork(inspect);
    const auto page = owner.lock();
    if (!page) throw std::runtime_error("Page released");
    std::string json = "[";
    for (const auto& event : events) {
      if (json.size() > 1) json += ",";
      json += "{\"eventId\":\"" + event.id + "\",\"type\":";
      if (!event.url.empty()) {
        json += "\"open-url\",\"url\":";
        AppendJsonString(&json, event.url);
      } else json += "\"open-files\"";
      if (files[event.id].size() != event.paths.size()) json += ",\"unavailable\":true";
      json += ",\"documents\":[";
      for (auto& item : files[event.id]) {
        if (json.back() != '[') json += ",";
        const auto id = std::to_string(++next_document);
        json += "{\"id\":\"" + id + "\"" + item.metadata;
        page->emplace(id, std::move(item));
      }
      json += "]}";
    }
    CompleteMuonString(completion, json + "]");
  } catch (const std::exception&) {
    CompleteMuonError(completion, "Activation is unavailable");
  }
}

static void Pending(muon_completion_func completion, const char* owner) {
  auto& page = document_pages[owner];
  if (!page) page = std::make_shared<DocumentPage>();
  cardio::fire_and_forget(ReadActivations(completion, page));
}

static const muon_type_descriptor str{MUON_TYPE_STRING, nullptr};
static const muon_type_descriptor bytes{MUON_TYPE_BUFFER_VIEW, nullptr};
static const muon_type_descriptor empty{MUON_TYPE_VOID, nullptr};
static const muon_function_signature cancel_signature{0, nullptr, &empty};
static const muon_type_descriptor cancel{MUON_TYPE_FUNCTION, &cancel_signature};
static const muon_function_signature watch_signature{1, &cancel, &empty};
static const muon_type_descriptor watch{MUON_TYPE_FUNCTION, &watch_signature};
static const muon_function_signature progress_signature{1, &str, &empty};
static const muon_type_descriptor pair_args[] = {str, watch};
static const muon_type_descriptor write_args[] = {str, bytes, watch};
static const muon_type_descriptor copy_args[] = {
    str, str, str, {MUON_TYPE_FUNCTION, &progress_signature}, watch};

static const muon_plugin_function_metadata functions[] = {
    {"__getCapabilities", reinterpret_cast<muon_native_function>(&Capabilities), {0, nullptr, &str}, "getCapabilities"},
    {"__open", reinterpret_cast<muon_native_function>(&Pick<MUON_UI_FS_DIALOG_SELECT_FILE>), {MUON_RENDERER_SCOPED_ARGS(2), pair_args, &str}, "open"},
    {"__openMultiple", reinterpret_cast<muon_native_function>(&Pick<MUON_UI_FS_DIALOG_SELECT_FILES>), {MUON_RENDERER_SCOPED_ARGS(2), pair_args, &str}, "openMultiple"},
    {"__openDirectory", reinterpret_cast<muon_native_function>(&Pick<MUON_UI_FS_DIALOG_SELECT_DIRECTORY>), {MUON_RENDERER_SCOPED_ARGS(2), pair_args, &str}, "openDirectory"},
    {"__importFile", reinterpret_cast<muon_native_function>(&Pick<MUON_UI_FS_DIALOG_SELECT_FILE>), {MUON_RENDERER_SCOPED_ARGS(2), pair_args, &str}, "importFile"},
    {"__exportFile", reinterpret_cast<muon_native_function>(&Pick<MUON_UI_FS_DIALOG_SELECT_SAVE_FILE>), {MUON_RENDERER_SCOPED_ARGS(2), pair_args, &str}, "exportFile"},
    {"__read", reinterpret_cast<muon_native_function>(&ReadDocument), {MUON_RENDERER_SCOPED_ARGS(2), pair_args, &bytes}, "read"},
    {"__write", reinterpret_cast<muon_native_function>(&WriteDocument), {MUON_RENDERER_SCOPED_ARGS(3), write_args, &empty}, "write"},
    {"__copyTo", reinterpret_cast<muon_native_function>(&CopyDocument<false>), {MUON_RENDERER_SCOPED_ARGS(5), copy_args, &str}, "copyTo"},
    {"__copyFrom", reinterpret_cast<muon_native_function>(&CopyDocument<true>), {MUON_RENDERER_SCOPED_ARGS(5), copy_args, &str}, "copyFrom"},
    {"__release", reinterpret_cast<muon_native_function>(&ReleaseDocument), {MUON_RENDERER_SCOPED_ARGS(1), &str, &empty}, "release"},
    {"__list", reinterpret_cast<muon_native_function>(&ListChildren), {MUON_RENDERER_SCOPED_ARGS(1), &str, &str}, "list"},
};

static void ShareCapabilities(muon_completion_func completion) {
  CompleteMuonString(completion, R"({"send":{"state":"unsupported","reason":"Use document export"},"receive":{"state":"unsupported","reason":"Use file associations"}})");
}
static void SendShare(muon_completion_func completion) {
  CompleteMuonError(completion, "System sharing is unavailable on this desktop");
}
static const muon_plugin_function_metadata share_query{
    "__getCapabilities", reinterpret_cast<muon_native_function>(&ShareCapabilities),
    {0, nullptr, &str}, "getCapabilities"};
static const muon_plugin_function_metadata share_send{
    "__send", reinterpret_cast<muon_native_function>(&SendShare),
    {0, nullptr, &empty}, "send"};
static const muon_plugin_function_metadata* const share_functions[] = {&share_query, &share_send, nullptr};

static const muon_plugin_function_metadata activation_functions[] = {
    {"__getCapabilities", reinterpret_cast<muon_native_function>(&ActivationCapabilities), {0, nullptr, &str}, "getCapabilities"},
    {"__getPendingEvents", reinterpret_cast<muon_native_function>(&Pending), {MUON_RENDERER_SCOPED_ARGS(0), nullptr, &str}, "getPendingEvents"},
    {"__watchEvents", reinterpret_cast<muon_native_function>(&Pending), {MUON_RENDERER_SCOPED_ARGS(0), nullptr, &str}, "watchEvents"},
    {"__acknowledgeEvent", reinterpret_cast<muon_native_function>(&Acknowledge), {1, &str, &empty}, "acknowledgeEvent"},
    {"__read", reinterpret_cast<muon_native_function>(&ReadDocument), {MUON_RENDERER_SCOPED_ARGS(2), pair_args, &bytes}, "read"},
    {"__copyTo", reinterpret_cast<muon_native_function>(&CopyDocument<false>), {MUON_RENDERER_SCOPED_ARGS(5), copy_args, &str}, "copyTo"},
    {"__release", reinterpret_cast<muon_native_function>(&ReleaseDocument), {MUON_RENDERER_SCOPED_ARGS(1), &str, &empty}, "release"},
};
static constexpr auto activation_pointers = MuonFileFunctionPointers(activation_functions);
static constexpr auto pointers = MuonFileFunctionPointers(functions);
}  // namespace muon_internal

void InitializeMuonBuiltinActivation(const MuonConfig& config) {
  muon_internal::handles_files = !config.activation_extensions.empty();
  muon_internal::handles_urls = !config.activation_schemes.empty();
}

bool QueueMuonActivation(const MuonConfig& config, const std::vector<std::string>& args) {
  using namespace muon_internal;
  const auto lower = [](std::string value) {
    for (char& c : value) if (c >= 'A' && c <= 'Z') c += 'a' - 'A';
    return value;
  };
  std::vector<Activation> accepted;
  Activation files;
  for (auto arg : args) {
    if (arg.empty() || arg.size() > 8192 || arg.find_first_of("\r\n") != std::string::npos)
      continue;
    const auto colon = arg.find(':');
    if (colon != std::string::npos && colon > 1) {
      const auto scheme = lower(arg.substr(0, colon));
      if (std::find(config.activation_schemes.begin(), config.activation_schemes.end(), scheme)
            != config.activation_schemes.end() && arg.find_first_of(" \t") == std::string::npos) {
        accepted.push_back(Activation{"", arg, {}});
        if (accepted.size() >= 64) break;
        continue;
      }
#if defined(__linux__)
      if (!arg.starts_with("file:///")) continue;
      char* path = g_filename_from_uri(arg.c_str(), nullptr, nullptr);
      if (!path) continue;
      arg = path;
      g_free(path);
#else
      continue;
#endif
    }
    const auto dot = arg.rfind('.');
    if (dot == std::string::npos || files.paths.size() >= 32) continue;
#if defined(_WIN32)
    if (arg.size() < 4 || arg[1] != ':' || (arg[2] != '\\' && arg[2] != '/') ||
        arg.find(':', 2) != std::string::npos) continue;
#else
    if (arg.front() != '/') continue;
#endif
    const auto extension = lower(arg.substr(dot + 1));
    if (std::find(config.activation_extensions.begin(), config.activation_extensions.end(),
                  extension) != config.activation_extensions.end()) files.paths.push_back(arg);
  }
  if (!files.paths.empty()) accepted.push_back(std::move(files));
  std::lock_guard lock(activation_mutex);
  bool changed = false;
  for (auto& event : accepted) {
    if (activations.size() == 64) break;
    event.id = std::to_string(++next_activation);
    activations.push_back(std::move(event));
    changed = true;
  }
  return changed;
}

const muon_plugin_metadata* GetMuonBuiltinDocumentsMetadata() {
  static const muon_plugin_namespace space{"muon.documents", kMuonDocumentsSetupScript,
      muon_internal::pointers.data()};
  static const muon_plugin_namespace activation{"muon.activation", kMuonActivationSetupScript,
      muon_internal::activation_pointers.data()};
  static const muon_plugin_namespace share{"muon.share", R"JS(
    if (isAllowed("getCapabilities")) Object.defineProperty(namespace,"getCapabilities",{
      enumerable:true,value:async()=>JSON.parse(await namespace.__getCapabilities())});
    if (isAllowed("send")) Object.defineProperty(namespace,"send",{
      enumerable:true,value:async()=>await namespace.__send()});
  )JS", muon_internal::share_functions};
  static const muon_plugin_namespace* const namespaces[] = {&space, &activation, &share, nullptr};
  static const muon_plugin_metadata metadata{namespaces, nullptr, &muon_internal::ReleaseDocuments};
  return &metadata;
}
