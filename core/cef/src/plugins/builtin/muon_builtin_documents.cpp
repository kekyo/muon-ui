/* muon - Multi-platform GUI application framework that uses CEF as its backend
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

static Document InspectDocument(const std::filesystem::path& path, bool output) {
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

static const auto pointers = [] {
  std::array<const muon_plugin_function_metadata*, std::size(functions) + 1> result{};
  for (size_t i = 0; i < std::size(functions); ++i) result[i] = &functions[i];
  return result;
}();
}  // namespace muon_internal

const muon_plugin_metadata* GetMuonBuiltinDocumentsMetadata() {
  static const muon_plugin_namespace space{"muon.documents", kMuonDocumentsSetupScript,
      muon_internal::pointers.data()};
  static const muon_plugin_namespace* const namespaces[] = {&space, nullptr};
  static const muon_plugin_metadata metadata{namespaces, nullptr, &muon_internal::ReleaseDocuments};
  return &metadata;
}
