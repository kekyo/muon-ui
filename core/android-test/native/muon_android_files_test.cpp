/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "muon_android_files.h"
#include <cassert>
#include <cerrno>
#include <cstring>
#include <filesystem>
#include <unistd.h>

// Fail a real copy after the first block without filling the host volume.
static bool disk_full = false;
extern "C" ssize_t __real_write(int fd, const void* data, size_t size);
extern "C" ssize_t __wrap_write(int fd, const void* data, size_t size) {
  if (!disk_full) return __real_write(fd, data, size);
  errno = ENOSPC;
  return -1;
}

int main() {
  char directory[] = "/tmp/muon-android-fs-XXXXXX";
  assert(mkdtemp(directory));
  std::atomic_bool canceled{false};
  const auto call = [&](const char* operation, const char* arguments, std::string bytes = "") {
    muon_internal::MuonJsonDocument doc(yyjson_read(arguments, std::strlen(arguments), 0));
    std::vector<MuonRpcBinary> attachments;
    if (std::string_view(operation) == "writeFile" || std::string_view(operation) == "appendFile") {
      auto storage = CreateMuonRpcOwnedBuffer(bytes.size());
      MuonRpcBinary binary{storage, 0, bytes.size()};
      if (!bytes.empty()) std::memcpy(GetMuonRpcBinaryData(binary), bytes.data(), bytes.size());
      attachments.push_back(binary);
    }
    return RunMuonAndroidFileOperation(operation, directory, yyjson_doc_get_root(doc.get()),
                                       attachments, canceled);
  };
  const auto read = [&](const char* arguments) {
    const auto result = call("readFile", arguments);
    assert(result.type.type == MUON_TYPE_BUFFER_VIEW);
    return result.binary.size ? std::string(static_cast<char*>(GetMuonRpcBinaryData(result.binary)),
                                            result.binary.size) : std::string{};
  };
  call("writeFile", R"(["file",{"type":"binary","attachment":0,"byteLength":5},{}])", "hello");
  call("writeFile", R"(["file",{"type":"binary","attachment":0,"byteLength":2},{"position":1}])", "ab");
  assert(read(R"(["file",{}])") == "hablo");
  assert(read(R"(["file",{"position":1,"length":2}])") == "ab");
  assert(read(R"(["file",{"position":10}])").empty());
  assert(read(R"(["file",{"length":0}])").empty());
  call("writeFile", R"(["file",{"type":"binary","attachment":0,"byteLength":1},{}])", "x");
  assert(read(R"(["file",{}])") == "x");
  for (const auto args : {R"(["file",{"length":67108865}])", R"(["CoNtEnT://abc",{}])",
                          R"(["f\u0000ile",{}])", R"(["file",{"position":-1}])"}) {
    try { read(args); assert(false); } catch (const std::exception&) {}
  }
  canceled = true;
  try {
    call("writeFile", R"(["file",{"type":"binary","attachment":0,"byteLength":0},{}])");
    assert(false);
  } catch (const std::exception&) {}
  canceled = false;
  assert(read(R"(["file",{}])") == "x");
  call("writeTextFile", R"(["file","世界","utf8"])");
  call("appendTextFile", R"(["file","😀","utf-8"])");
  assert(call("readTextFile", R"(["file","utf8"])").string_value == "世界😀");
  call("truncate", R"(["file",{"length":6}])");
  call("appendFile", R"(["file",{"type":"binary","attachment":0,"byteLength":1}])", "!");
  assert(call("readTextFile", R"(["file","utf8"])").string_value == "世界!");
  for (const auto& text : {std::string(1, '\0'), std::string(1, static_cast<char>(0xff))}) {
    call("writeFile", R"(["file",{"type":"binary","attachment":0,"byteLength":1},{}])", text);
    try { call("readTextFile", R"(["file","utf8"])"); assert(false); } catch (const std::exception&) {}
  }
  call("truncate", R"(["file",{"length":67108865}])");
  try { call("readTextFile", R"(["file","utf8"])"); assert(false); } catch (const std::exception&) {}
  assert(call("exists", R"(["file"])").bool_value);
  assert(!call("access", R"(["missing",{"mode":["read"]}])").bool_value);
  assert(call("access", R"(["file",{"mode":["read","write"]}])").bool_value);
  assert(symlink("file", (std::string(directory) + "/link").c_str()) == 0);
  assert(call("stat", R"(["link"])").string_value.find("\"type\":\"file\"") != std::string::npos);
  assert(call("lstat", R"(["link"])").string_value.find("\"type\":\"symlink\"") != std::string::npos);
  call("writeTextFile", R"(["😀","abc","utf8"])");
  call("writeTextFile", R"(["\uE000","abc","utf8"])");
  assert(call("readdir", R"([".",{}])").string_value == "[\"file\",\"link\",\"😀\",\"\uE000\"]");
  const auto entries = call("readdir", R"([".",{"withFileTypes":true}])").string_value;
  assert(entries.find("\"name\":\"link\"") != std::string::npos);
  call("mkdir", R"(["tree/child",{"recursive":true}])");
  call("symlink", R"(["../../file","tree/child/target","file"])");
  assert(call("readlink", R"(["tree/child/target"])").string_value == "../../file");
  assert(call("realpath", R"(["tree/child/target"])").string_value == std::string(directory) + "/file");
  try { call("rmdir", R"(["tree"])"); assert(false); } catch (const std::exception&) {}
  try { call("rm", R"(["tree",{}])"); assert(false); } catch (const std::exception&) {}
  call("rm", R"(["tree",{"recursive":true}])");
  assert(!call("exists", R"(["tree"])").bool_value && call("exists", R"(["file"])").bool_value);
  call("rm", R"(["missing",{"force":true}])");
  call("writeTextFile", R"(["file","コピー","utf8"])");
  const auto space = call("getSpace", R"(["."])").string_value;
  assert(space.find("\"available\":\"") != std::string::npos);
  assert(space.find("\"total\":\"") != std::string::npos);
  try { call("copyFile", R"(["file","link",{}])"); assert(false); } catch (const std::exception&) {}
  call("copyFile", R"(["file","copy",{"overwrite":false}])");
  call("truncate", R"(["file",{"length":1000000}])");
  const char copy_args[] = R"(["file","copy",{}])";
  muon_internal::MuonJsonDocument copy_doc(yyjson_read(copy_args, sizeof(copy_args) - 1, 0));
  try {
    RunMuonAndroidFileOperation("copyFile", directory, yyjson_doc_get_root(copy_doc.get()), {}, canceled,
      [&](uint64_t current, uint64_t total) {
        assert(current > 0 && current < total && total == 1000000);
        canceled = true;
      });
    assert(false);
  } catch (const std::exception&) { assert(canceled); }
  canceled = false;
  assert(call("readTextFile", R"(["copy","utf8"])").string_value == "コピー");
  try {
    RunMuonAndroidFileOperation("copyFile", directory, yyjson_doc_get_root(copy_doc.get()), {}, canceled,
      [](uint64_t, uint64_t) { disk_full = true; });
    assert(false);
  } catch (const std::system_error& e) {
    disk_full = false;
    assert(e.code().value() == ENOSPC);
  }
  assert(call("readTextFile", R"(["copy","utf8"])").string_value == "コピー");
  for (const auto& item : std::filesystem::directory_iterator(directory)) {
    assert(!item.path().filename().string().starts_with(".muon-copy-"));
  }
  call("truncate", R"(["file",{"length":0}])");
  RunMuonAndroidFileOperation("copyFile", directory, yyjson_doc_get_root(copy_doc.get()), {}, canceled,
    [](uint64_t current, uint64_t total) { assert(current == 0 && total == 0); });
  assert(read(R"(["copy",{}])").empty());
  call("writeTextFile", R"(["copy","コピー","utf8"])");
  try { call("copyFile", R"(["file","copy",{"overwrite":false}])"); assert(false); } catch (const std::exception&) {}
  call("rename", R"(["copy","renamed"])");
  assert(call("readTextFile", R"(["renamed","utf8"])").string_value == "コピー");
  call("unlink", R"(["renamed"])");
  const auto root = std::filesystem::path(directory);
  const std::string invalid_name = "target-\xff";
  std::filesystem::create_hard_link(root / "file", root / invalid_name);
  std::filesystem::create_symlink(invalid_name, root / "invalid-link");
  const char input[] = R"({"arguments":["invalid-link"]})";
  for (const auto* operation : {"readlink", "realpath"}) {
    MuonAndroidWireMessage message;
    message.document.reset(yyjson_read(input, sizeof(input) - 1, 0));
    const auto result = MuonAndroidFileRequest(directory, operation, std::move(message)).Run();
    assert(!result.success && result.error_message.find("UTF-8") != std::string::npos);
  }
  MuonAndroidWireMessage queued;
  queued.attachments.push_back({CreateMuonRpcOwnedBuffer(1024 * 1024), 0, 1024 * 1024});
  std::weak_ptr<MuonRpcBufferStorage> retained = queued.attachments[0].storage;
  MuonAndroidFileRequest pending(directory, "writeFile", std::move(queued));
  assert(!retained.expired());
  pending.Cancel();
  assert(retained.expired());
  assert(!pending.Run().success);
  std::filesystem::remove_all(directory);
}
