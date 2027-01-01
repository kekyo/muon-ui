/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

// Included in muon_internal after the common plugin buffer and I/O types.
// The worker owns all data, including the path, until the operation completes.
// cardio delivers its result to the dispatcher that owns the plugin runtime.
template <typename Task>
static auto RunMacFileTask(std::string path, cardio::cancellation cancel, Task task) {
  return cardio::promises::start_new(
      [path = std::move(path), cancel, task = std::move(task)] {
        cancel.throw_if_cancellation_requested();
        return task(CreateLocalFilesystemPath(path));
      });
}

static auto ReadBytesAsync(MuonFsIoContext&, std::string path,
                           const muon_plugin_helpers* helpers,
                           MuonFsReadOptions options, uint64_t limit,
                           cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [=](const auto& target) {
    if (options.has_length && !options.length) return AllocateResultBuffer(helpers, 0);
    auto file = OpenPosixInput(target);
    MuonFsReadRange range;
    std::string error;
    if (!ResolveMuonFsReadFileRange(options, std::filesystem::file_size(target),
                                     limit, &range, &error)) {
      throw std::runtime_error(error);
    }
    auto result = AllocateResultBuffer(helpers, range.length);
    result.Resize(ReadPosixFile(file, range.position, result.Bytes().data(), range.length));
    cancel.throw_if_cancellation_requested();
    return result;
  });
}

static auto ReadTextAsync(MuonFsIoContext&, std::string path,
                          uint64_t limit, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [=](const auto& target) {
    auto file = OpenPosixInput(target);
    const auto size = std::filesystem::file_size(target);
    if (size > limit) throw std::runtime_error(kMuonFsReadTextFileLimitError);
    std::string text(size, '\0');
    text.resize(ReadPosixFile(file, 0, text.data(), text.size()));
    cancel.throw_if_cancellation_requested();
    if (!IsValidUtf8WithoutNul(reinterpret_cast<const uint8_t*>(text.data()), text.size())) {
      throw std::runtime_error("File is not valid UTF-8 text");
    }
    return text;
  });
}

template <typename Contents>
static auto WriteMacFile(std::string path, Contents data, MuonFsWriteOptions options,
                         bool append, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel,
      [data = std::move(data), options, append](const auto& target) {
        WritePosixFile(target, data.data(), data.size(), options, append);
      });
}

static auto WriteOwnedBytesAsync(MuonFsIoContext&, std::string path,
                                 std::vector<std::byte> data, MuonFsWriteOptions options,
                                 cardio::cancellation cancel) {
  return WriteMacFile(std::move(path), std::move(data), options, false, cancel);
}

static auto WriteTextAsync(MuonFsIoContext&, std::string path, std::string text,
                           cardio::cancellation cancel) {
  return WriteMacFile(std::move(path), std::move(text), {}, false, cancel);
}

static auto AppendOwnedBytesAsync(MuonFsIoContext&, std::string path,
                                  std::vector<std::byte> data, cardio::cancellation cancel) {
  return WriteMacFile(std::move(path), std::move(data), {}, true, cancel);
}

static auto AppendTextAsync(MuonFsIoContext&, std::string path, std::string text,
                            cardio::cancellation cancel) {
  return WriteMacFile(std::move(path), std::move(text), {}, true, cancel);
}

static auto StatAsync(MuonFsIoContext&, std::string path, bool follow,
                      cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [follow](const auto& target) {
    return CreateStatusJson(target, follow);
  });
}

static auto ExistsAsync(MuonFsIoContext&, std::string path, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [](const auto& target) {
    std::error_code error;
    return std::filesystem::exists(target, error);
  });
}

static auto AccessAsync(MuonFsIoContext&, std::string path, MuonFsAccessOptions options,
                        cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [options](const auto& target) {
    const auto mode = (options.read ? R_OK : 0) | (options.write ? W_OK : 0) |
                      (options.execute ? X_OK : 0);
    return access(target.c_str(), mode) == 0;
  });
}

static auto ReadMacDirectory(const std::filesystem::path& target, bool details,
                             cardio::cancellation cancel) -> std::string {
  auto result = std::string("[");
  for (const auto& entry : std::filesystem::directory_iterator(target)) {
    cancel.throw_if_cancellation_requested();
    if (result.size() > 1) result += ",";
    if (details) result += CreateDirentJson(entry.path());
    else AppendJsonString(&result, PathToUtf8String(entry.path().filename()));
  }
  return result + "]";
}

static auto ReaddirAsync(MuonFsIoContext&, std::string path, MuonFsReaddirOptions options,
                         cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [options, cancel](const auto& target) {
    return ReadMacDirectory(target, options.with_file_types, cancel);
  });
}

static auto MkdirAsync(MuonFsIoContext&, std::string path, MuonFsMkdirOptions options,
                       cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [options](const auto& target) {
    if (options.recursive) std::filesystem::create_directories(target);
    else if (!std::filesystem::create_directory(target)) {
      throw std::runtime_error("Directory already exists");
    }
  });
}

static auto RmAsync(MuonFsIoContext&, std::string path, MuonFsRmOptions options,
                    cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [options](const auto& target) {
    if (!options.recursive && std::filesystem::is_directory(
                                  std::filesystem::symlink_status(target))) {
      throw std::runtime_error("Cannot remove a directory without recursive");
    }
    const auto count = options.recursive ? std::filesystem::remove_all(target)
                                         : std::filesystem::remove(target);
    if (!count && !options.force) throw std::runtime_error("Path does not exist");
  });
}

static auto UnlinkAsync(MuonFsIoContext&, std::string path, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [](const auto& target) {
    if (unlink(target.c_str())) throw std::system_error(errno, std::generic_category(), "unlink");
  });
}

static auto RmdirAsync(MuonFsIoContext&, std::string path, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [](const auto& target) {
    if (rmdir(target.c_str())) throw std::system_error(errno, std::generic_category(), "rmdir");
  });
}

static auto RenameAsync(MuonFsIoContext&, std::string path, std::string destination,
                        cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel,
      [destination = std::move(destination)](const auto& target) {
        std::filesystem::rename(target, CreateLocalFilesystemPath(destination));
      });
}

static auto CopyFileAsync(MuonFsIoContext&, std::string path, std::string destination,
                          MuonFsCopyOptions options, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel,
      [destination = std::move(destination), options](const auto& target) {
        ThrowIfNotRegularFile(target, "Source is not a regular file");
        std::filesystem::copy_file(target, CreateLocalFilesystemPath(destination),
            options.overwrite ? std::filesystem::copy_options::overwrite_existing
                              : std::filesystem::copy_options::none);
      });
}

static auto TruncateAsync(MuonFsIoContext&, std::string path, uint64_t length,
                          cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [length](const auto& target) {
    std::filesystem::resize_file(target, length);
  });
}

static auto RealpathAsync(MuonFsIoContext&, std::string path, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [](const auto& target) {
    return PathToUtf8String(std::filesystem::canonical(target));
  });
}

static auto ReadlinkAsync(MuonFsIoContext&, std::string path, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [](const auto& target) {
    return PathToUtf8String(std::filesystem::read_symlink(target));
  });
}

static auto SymlinkAsync(MuonFsIoContext&, std::string target, std::string path,
                         std::string type, cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel,
      [target = std::move(target), type = std::move(type)](const auto& link) {
        if (!type.empty() && type != "file" && type != "dir" && type != "junction") {
          throw std::runtime_error("Symlink type must be file, dir, or junction");
        }
        std::filesystem::create_symlink(target, link);
      });
}

static auto WatchSnapshotAsync(MuonFsIoContext&, std::string path,
                               cardio::cancellation cancel) {
  return RunMacFileTask(std::move(path), cancel, [cancel](const auto& target) {
    const auto directory = std::filesystem::is_directory(std::filesystem::symlink_status(target));
    return "{\"root\":" + CreateStatusJson(target, false) + ",\"entries\":" +
           (directory ? ReadMacDirectory(target, true, cancel) : "[]") + "}";
  });
}
