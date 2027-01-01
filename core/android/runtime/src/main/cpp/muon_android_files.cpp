/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "muon_android_files.h"
#include "muon_android_utf.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <dirent.h>
#include <cmath>
#include <cstring>
#include <fcntl.h>
#include <filesystem>
#include <stdexcept>
#include <strings.h>
#include <system_error>
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <unistd.h>
#include <utility>

static constexpr int64_t maximum_read_bytes = 64 * 1024 * 1024;
static constexpr size_t chunk_bytes = 64 * 1024;

static void CheckCanceled(const std::atomic_bool& canceled) {
  if (canceled.load()) throw std::runtime_error("Filesystem operation was canceled");
}

static void CheckSystem(int64_t result, const char* operation) {
  if (result < 0) throw std::system_error(errno, std::generic_category(), operation);
}

class FileDescriptor {
 public:
  const int fd;
  explicit FileDescriptor(int descriptor) : fd(descriptor) { CheckSystem(fd, "create"); }
  FileDescriptor(const std::string& path, int flags) : fd(open(path.c_str(), flags | O_CLOEXEC, 0666)) {
    CheckSystem(fd, "open");
  }
  FileDescriptor(const FileDescriptor&) = delete;
  FileDescriptor& operator=(const FileDescriptor&) = delete;
  ~FileDescriptor() { close(fd); }
};

std::string ResolveMuonAndroidFilePath(const std::string& directory, yyjson_val* value) {
  if (!yyjson_is_str(value) || !yyjson_get_len(value)) throw std::invalid_argument("path must be a non-empty string");
  std::string path(yyjson_get_str(value), yyjson_get_len(value));
  if (path.find('\0') != std::string::npos) throw std::invalid_argument("path must not contain NUL");
  if (strncasecmp(path.c_str(), "content://", 10) == 0) throw std::invalid_argument("content:// is unavailable to Android muon.fs");
  return path.front() == '/' ? path : directory + "/" + path;
}

static std::optional<int64_t> UnsignedOption(yyjson_val* options, const char* key) {
  auto* value = yyjson_obj_get(options, key);
  if (!value) return {};
  const auto number = yyjson_get_num(value);
  if (!yyjson_is_num(value) || !std::isfinite(number) || std::floor(number) != number ||
      number < 0 || number > 9007199254740991.0) {
    throw std::invalid_argument(std::string(key) + " must be a non-negative safe integer");
  }
  return static_cast<int64_t>(number);
}

static MuonRpcBinary ReadBytes(const std::string& path, int64_t position, std::optional<int64_t> length,
                               const std::atomic_bool& canceled) {
  if (length && *length > maximum_read_bytes) throw std::invalid_argument("readFile length exceeds 67108864 bytes");
  FileDescriptor file(path, O_RDONLY);
  struct stat status{};
  CheckSystem(fstat(file.fd, &status), "fstat");
  const auto remaining = std::max<int64_t>(0, status.st_size - position);
  const auto size = std::min(remaining, length.value_or(remaining));
  if (size > maximum_read_bytes) throw std::invalid_argument("Filesystem read exceeds 67108864 bytes");
  MuonRpcBinary binary{CreateMuonRpcOwnedBuffer(size), 0, static_cast<size_t>(size)};
  auto* output = static_cast<uint8_t*>(GetMuonRpcBinaryData(binary));
  size_t offset = 0;
  while (offset < binary.size) {
    CheckCanceled(canceled);
    const auto count = pread(file.fd, output + offset, std::min(chunk_bytes, binary.size - offset), position + offset);
    if (count < 0 && errno == EINTR) continue;
    CheckSystem(count, "pread");
    if (!count) break;
    offset += count;
  }
  binary.size = offset;
  return binary;
}

static void WriteDescriptor(int fd, const void* bytes, size_t size, std::optional<int64_t> position,
                            const std::atomic_bool& canceled) {
  const auto* data = static_cast<const uint8_t*>(bytes);
  size_t offset = 0;
  while (offset < size) {
    CheckCanceled(canceled);
    const auto length = std::min(chunk_bytes, size - offset);
    const auto count = position ? pwrite(fd, data + offset, length, *position + offset)
                                : write(fd, data + offset, length);
    if (count < 0 && errno == EINTR) continue;
    CheckSystem(count, "write");
    if (!count) throw std::runtime_error("Filesystem write made no progress");
    offset += count;
  }
}

static void WriteBytes(const std::string& path, const void* bytes, size_t size,
                       std::optional<int64_t> position, int flags, const std::atomic_bool& canceled) {
  FileDescriptor file(path, O_WRONLY | O_CREAT | flags);
  WriteDescriptor(file.fd, bytes, size, position, canceled);
}

static const MuonRpcBinary& BinaryArgument(yyjson_val* descriptor, const std::vector<MuonRpcBinary>& attachments) {
  auto* index = yyjson_obj_get(descriptor, "attachment");
  auto* length = yyjson_obj_get(descriptor, "byteLength");
  if (!yyjson_equals_str(yyjson_obj_get(descriptor, "type"), "binary") ||
      !yyjson_is_uint(index) || yyjson_get_uint(index) != 0 || attachments.size() != 1 ||
      !yyjson_is_uint(length) || yyjson_get_uint(length) != attachments[0].size ||
      !IsValidMuonRpcBinary(attachments[0])) throw std::invalid_argument("Filesystem binary attachment is invalid");
  return attachments[0];
}

static MuonRpcValue StringValue(std::string text) {
  MuonRpcValue result;
  result.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
  result.string_value = std::move(text);
  return result;
}

static void RequireEncoding(yyjson_val* value) {
  if (!yyjson_equals_str(value, "utf8") && !yyjson_equals_str(value, "utf-8"))
    throw std::invalid_argument("encoding must be utf8 or utf-8");
}

static void RequireText(std::string_view text) {
  if (text.find('\0') != std::string_view::npos) throw std::invalid_argument("Text must not contain NUL bytes");
  try { MuonAndroidValidateUtf8(text); }
  catch (const std::invalid_argument&) { throw std::invalid_argument("Text must contain valid UTF-8"); }
}

static void RequireArguments(yyjson_val* arguments, size_t count, const std::vector<MuonRpcBinary>& attachments,
                             size_t binaries = 0) {
  if (yyjson_arr_size(arguments) != count || attachments.size() != binaries)
    throw std::invalid_argument("Invalid filesystem arguments");
}

static yyjson_val* Options(yyjson_val* arguments) {
  auto* options = yyjson_arr_get_last(arguments);
  if (!yyjson_is_obj(options)) throw std::invalid_argument("options must be an object");
  return options;
}

static bool BooleanOption(yyjson_val* options, const char* key, bool fallback = false) {
  auto* value = yyjson_obj_get(options, key);
  if (!value) return fallback;
  if (!yyjson_is_bool(value)) throw std::invalid_argument(std::string(key) + " must be a boolean");
  return yyjson_get_bool(value);
}

static MuonRpcValue BooleanValue(bool value) {
  MuonRpcValue result;
  result.type = CreateMuonPrimitiveType(MUON_TYPE_BOOL);
  result.bool_value = value;
  return result;
}

static const char* FileType(mode_t mode) {
  if (S_ISREG(mode)) return "file";
  if (S_ISDIR(mode)) return "directory";
  if (S_ISLNK(mode)) return "symlink";
  if (S_ISCHR(mode)) return "characterDevice";
  if (S_ISBLK(mode)) return "blockDevice";
  if (S_ISFIFO(mode)) return "fifo";
  if (S_ISSOCK(mode)) return "socket";
  return "other";
}

static std::string StatJson(const std::string& path, bool follow, const std::string* name = nullptr) {
  struct stat status{};
  CheckSystem(follow ? stat(path.c_str(), &status) : lstat(path.c_str(), &status), follow ? "stat" : "lstat");
  std::string json = "{\"type\":\"";
  json += FileType(status.st_mode);
  json += "\",\"size\":" + std::to_string(S_ISREG(status.st_mode) ? status.st_size : 0);
  json += ",\"mtimeMs\":" + std::to_string(static_cast<int64_t>(status.st_mtime) * 1000);
  json += (status.st_mode & 0222) ? ",\"readonly\":false" : ",\"readonly\":true";
  if (name) {
    json += ",\"name\":";
    muon_internal::AppendJsonString(&json, *name);
  }
  return json + "}";
}

static MuonRpcValue ReadDirectory(const std::string& path, bool with_types, const std::atomic_bool& canceled) {
  // JavaScript names sort by their UTF-16 code units, including supplementary characters.
  std::vector<std::pair<std::u16string, std::string>> names;
  for (const auto& entry : std::filesystem::directory_iterator(path)) {
    CheckCanceled(canceled);
    auto name = entry.path().filename().native();
    names.emplace_back(MuonAndroidDecodeUtf8(name), name);
  }
  std::sort(names.begin(), names.end());
  std::string json = "[";
  for (const auto& entry : names) {
    CheckCanceled(canceled);
    if (json.size() > 1) json += ',';
    if (with_types) json += StatJson(path + "/" + entry.second, false, &entry.second);
    else muon_internal::AppendJsonString(&json, entry.second);
  }
  return StringValue(json + "]");
}

// Descend through directory descriptors. A concurrent replacement of a child
// with a symlink cannot redirect recursive removal into its target.
static void RemoveEntry(int parent, const char* name, bool recursive, bool force, const std::atomic_bool& canceled) {
  CheckCanceled(canceled);
  struct stat status{};
  if (fstatat(parent, name, &status, AT_SYMLINK_NOFOLLOW) < 0) {
    if (force && errno == ENOENT) return;
    CheckSystem(-1, "lstat");
  }
  if (!S_ISDIR(status.st_mode)) {
    CheckSystem(unlinkat(parent, name, 0), "unlink");
    return;
  }
  if (!recursive) throw std::invalid_argument("rm requires recursive=true for directories");
  const auto child = openat(parent, name, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  CheckSystem(child, "open directory");
  DIR* stream = fdopendir(child);
  if (!stream) {
    const auto error = errno;
    close(child);
    throw std::system_error(error, std::generic_category(), "fdopendir");
  }
  const std::unique_ptr<DIR, int(*)(DIR*)> contents(stream, closedir);
  while (true) {
    errno = 0;
    auto* entry = readdir(stream);
    if (!entry) {
      if (errno) CheckSystem(-1, "readdir");
      break;
    }
    const std::string_view child_name(entry->d_name);
    if (child_name != "." && child_name != "..") RemoveEntry(child, entry->d_name, true, force, canceled);
  }
  CheckSystem(unlinkat(parent, name, AT_REMOVEDIR), "rmdir");
}

static void CopyFile(const std::string& source, const std::string& destination, bool overwrite,
                     const std::atomic_bool& canceled, const MuonAndroidCopyProgress& progress) {
  FileDescriptor input(source, O_RDONLY);
  struct stat from{}, to{};
  CheckSystem(fstat(input.fd, &from), "fstat");
  if (!S_ISREG(from.st_mode)) throw std::invalid_argument("copyFile source is not a regular file");
  if (stat(destination.c_str(), &to) == 0) {
    if (from.st_dev == to.st_dev && from.st_ino == to.st_ino)
      throw std::invalid_argument("copyFile source and destination refer to the same file");
    if (!S_ISREG(to.st_mode)) throw std::invalid_argument("Invalid copy destination");
  } else if (errno != ENOENT) CheckSystem(-1, "stat");
  // A new, exclusive destination never overwrites another writer. Only an
  // overwrite needs a sibling to protect the previous file until commit.
  auto temporary = overwrite
      ? (std::filesystem::path(destination).parent_path() / ".muon-copy-XXXXXX").string()
      : destination;
  FileDescriptor output(overwrite ? mkstemp(temporary.data())
                                   : open(temporary.c_str(), O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0666));
  uint64_t transferred = 0;
  try {
    std::array<uint8_t, chunk_bytes> buffer;
    auto next = std::chrono::steady_clock::time_point{};
    while (true) {
      CheckCanceled(canceled);
      const auto count = read(input.fd, buffer.data(), buffer.size());
      if (count < 0 && errno == EINTR) continue;
      CheckSystem(count, "read");
      if (!count) break;
      WriteDescriptor(output.fd, buffer.data(), count, {}, canceled);
      transferred += count;
      if (progress && transferred < static_cast<uint64_t>(from.st_size) &&
          std::chrono::steady_clock::now() >= next) {
        progress(transferred, from.st_size);
        next = std::chrono::steady_clock::now() + std::chrono::milliseconds(50);
      }
    }
    CheckCanceled(canceled);
    if (overwrite) CheckSystem(rename(temporary.c_str(), destination.c_str()), "rename");
  } catch (...) {
    unlink(temporary.c_str());
    throw;
  }
  if (progress) progress(transferred, transferred);
}

MuonRpcValue RunMuonAndroidFileOperation(std::string_view operation, const std::string& directory,
    yyjson_val* arguments, const std::vector<MuonRpcBinary>& attachments, const std::atomic_bool& canceled,
    const MuonAndroidCopyProgress& progress) {
  CheckCanceled(canceled);
  if (operation == "getCapabilities") {
    RequireArguments(arguments, 0, attachments);
    return StringValue(R"({"copyProgress":{"state":"supported","reason":null},"copyCancellation":{"state":"supported","reason":null},"space":{"state":"supported","reason":null}})");
  }
  if (operation == "symlink") {
    RequireArguments(arguments, 3, attachments);
    auto* target = yyjson_arr_get_first(arguments);
    auto* type = yyjson_arr_get_last(arguments);
    if (yyjson_equals_str(type, "junction")) throw std::invalid_argument("junction symbolic links are unavailable on Android");
    if (!yyjson_equals_str(type, "file") && !yyjson_equals_str(type, "dir"))
      throw std::invalid_argument("type must be file or dir on Android");
    if (!yyjson_is_str(target) || !yyjson_get_len(target) || std::memchr(yyjson_get_str(target), 0, yyjson_get_len(target)))
      throw std::invalid_argument("target must be a non-empty path without NUL");
    const auto link = ResolveMuonAndroidFilePath(directory, yyjson_arr_get(arguments, 1));
    CheckSystem(symlink(yyjson_get_str(target), link.c_str()), "symlink");
    return {};
  }
  const auto path = ResolveMuonAndroidFilePath(directory, yyjson_arr_get_first(arguments));
  if (operation == "getSpace") {
    RequireArguments(arguments, 1, attachments);
    struct statvfs capacity{};
    CheckSystem(statvfs(path.c_str(), &capacity), "statvfs");
    const uint64_t block = capacity.f_frsize;
    return StringValue("{\"total\":\"" + std::to_string(block * capacity.f_blocks) +
                       "\",\"available\":\"" + std::to_string(block * capacity.f_bavail) + "\"}");
  }
  if (operation == "readFile") {
    RequireArguments(arguments, 2, attachments);
    auto* options = Options(arguments);
    MuonRpcValue result;
    result.type = CreateMuonPrimitiveType(MUON_TYPE_BUFFER_VIEW);
    result.binary = ReadBytes(path, UnsignedOption(options, "position").value_or(0),
                              UnsignedOption(options, "length"), canceled);
    return result;
  }
  if (operation == "writeFile" || operation == "appendFile") {
    const auto append = operation == "appendFile";
    RequireArguments(arguments, append ? 2 : 3, attachments, 1);
    const auto& data = BinaryArgument(yyjson_arr_get(arguments, 1), attachments);
    const auto position = append ? std::nullopt : UnsignedOption(Options(arguments), "position");
    WriteBytes(path, GetMuonRpcBinaryData(data), data.size, position, append ? O_APPEND : position ? 0 : O_TRUNC, canceled);
    return {};
  }
  if (operation == "truncate") {
    RequireArguments(arguments, 2, attachments);
    const auto length = UnsignedOption(Options(arguments), "length");
    if (!length) throw std::invalid_argument("length is required");
    CheckSystem(truncate(path.c_str(), *length), "truncate");
    return {};
  }
  if (operation == "readTextFile") {
    RequireArguments(arguments, 2, attachments);
    RequireEncoding(yyjson_arr_get_last(arguments));
    const auto data = ReadBytes(path, 0, {}, canceled);
    auto text = data.size ? std::string(static_cast<const char*>(GetMuonRpcBinaryData(data)), data.size) : std::string{};
    RequireText(text);
    return StringValue(std::move(text));
  }
  if (operation == "writeTextFile" || operation == "appendTextFile") {
    RequireArguments(arguments, 3, attachments);
    RequireEncoding(yyjson_arr_get_last(arguments));
    auto* value = yyjson_arr_get(arguments, 1);
    if (!yyjson_is_str(value) || !yyjson_get_len(value)) throw std::invalid_argument("data must be a non-empty string");
    std::string_view text(yyjson_get_str(value), yyjson_get_len(value));
    RequireText(text);
    WriteBytes(path, text.data(), text.size(), {}, operation == "appendTextFile" ? O_APPEND : O_TRUNC, canceled);
    return {};
  }
  if (operation == "stat" || operation == "lstat" || operation == "exists") {
    RequireArguments(arguments, 1, attachments);
    if (operation == "exists") {
      struct stat status{};
      return BooleanValue(stat(path.c_str(), &status) == 0);
    }
    return StringValue(StatJson(path, operation == "stat"));
  }
  if (operation == "access") {
    RequireArguments(arguments, 2, attachments);
    auto* modes = yyjson_obj_get(Options(arguments), "mode");
    if (modes && !yyjson_is_arr(modes)) throw std::invalid_argument("mode must be an array");
    int flags = F_OK;
    size_t index, count;
    yyjson_val* mode;
    yyjson_arr_foreach(modes, index, count, mode) {
      if (yyjson_equals_str(mode, "read")) flags |= R_OK;
      else if (yyjson_equals_str(mode, "write")) flags |= W_OK;
      else if (yyjson_equals_str(mode, "execute")) flags |= X_OK;
      else throw std::invalid_argument("mode entries must be read, write, or execute");
    }
    return BooleanValue(access(path.c_str(), flags) == 0);
  }
  if (operation == "readdir") {
    RequireArguments(arguments, 2, attachments);
    return ReadDirectory(path, BooleanOption(Options(arguments), "withFileTypes"), canceled);
  }
  if (operation == "mkdir" || operation == "rm") {
    RequireArguments(arguments, 2, attachments);
    auto* options = Options(arguments);
    const auto recursive = BooleanOption(options, "recursive");
    if (operation == "rm") {
      auto leaf = path;
      while (leaf.size() > 1 && leaf.back() == '/') leaf.pop_back();
      const auto name = std::filesystem::path(leaf).filename();
      if (name.empty() || name == "." || name == "..") throw std::invalid_argument("rm requires a named entry");
      RemoveEntry(AT_FDCWD, leaf.c_str(), recursive, BooleanOption(options, "force"), canceled);
    }
    else if (recursive) std::filesystem::create_directories(path);
    else CheckSystem(mkdir(path.c_str(), 0777), "mkdir");
    return {};
  }
  if (operation == "unlink" || operation == "rmdir") {
    RequireArguments(arguments, 1, attachments);
    CheckSystem(operation == "unlink" ? unlink(path.c_str()) : rmdir(path.c_str()), operation.data());
    return {};
  }
  if (operation == "rename" || operation == "copyFile") {
    const auto copy = operation == "copyFile";
    RequireArguments(arguments, copy ? 3 : 2, attachments);
    const auto destination = ResolveMuonAndroidFilePath(directory, yyjson_arr_get(arguments, 1));
    if (copy) CopyFile(path, destination, BooleanOption(Options(arguments), "overwrite", true), canceled, progress);
    else CheckSystem(rename(path.c_str(), destination.c_str()), "rename");
    return {};
  }
  if (operation == "realpath" || operation == "readlink") {
    RequireArguments(arguments, 1, attachments);
    const auto resolved = operation == "realpath" ? std::filesystem::canonical(path) : std::filesystem::read_symlink(path);
    MuonAndroidValidateUtf8(resolved.native());
    return StringValue(resolved.native());
  }
  throw std::invalid_argument("Unknown Android filesystem operation");
}

MuonAndroidFileRequest::MuonAndroidFileRequest(std::string directory, std::string operation, MuonAndroidWireMessage message)
    : directory_(std::move(directory)), operation_(std::move(operation)), message_(std::move(message)) {}

void MuonAndroidFileRequest::Cancel() {
  canceled_ = true;
  std::lock_guard lock(mutex_);
  message_.reset();
}

MuonRpcCallResult MuonAndroidFileRequest::Run(const MuonAndroidCopyProgress& progress) {
  MuonRpcCallResult result;
  auto input = [&] {
    std::lock_guard lock(mutex_);
    return std::exchange(message_, {});
  }();
  if (!input) return result;
  try {
    auto* arguments = yyjson_obj_get(yyjson_doc_get_root(input->document.get()), "arguments");
    result.value = RunMuonAndroidFileOperation(operation_, directory_, arguments, input->attachments, canceled_, progress);
    result.success = true;
  } catch (const std::exception& error) {
    result.error_message = "muon.fs." + operation_ + ": " + error.what();
  }
  return result;
}
