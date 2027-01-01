/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "muon_android_file_watch.h"
#include <array>
#include <cerrno>
#include <dirent.h>
#include <fcntl.h>
#include <filesystem>
#include <map>
#include <set>
#include <sys/inotify.h>
#include <sys/stat.h>
#include <system_error>
#include <unistd.h>

static constexpr uint32_t renamed = IN_CREATE | IN_DELETE | IN_MOVED_FROM | IN_MOVED_TO;
static constexpr uint32_t changed = IN_MODIFY | IN_ATTRIB;
static constexpr uint32_t detached = IN_DELETE_SELF | IN_MOVE_SELF | IN_IGNORED | IN_UNMOUNT;

struct FileState {
  dev_t device;
  ino_t inode;
  mode_t mode;
  off_t size;
  time_t modified_seconds;
  long modified_nanos;
  time_t changed_seconds;
  long changed_nanos;
  bool operator==(const FileState&) const = default;
};

struct FileSnapshot {
  std::optional<FileState> root;
  std::map<std::string, FileState> children;
};

struct MuonAndroidFileWatch {
  int fd = -1;
  std::filesystem::path path;
  std::string basename;
  int parent = -1;
  int target = -1;
  FileSnapshot snapshot;
  ~MuonAndroidFileWatch() { if (fd >= 0) close(fd); }
};

static void Fail(const char* operation) {
  throw std::system_error(errno, std::generic_category(), operation);
}

static std::optional<FileState> Inspect(int fd, const char* name) {
  struct stat info{};
  if (fstatat(fd, name, &info, AT_SYMLINK_NOFOLLOW) < 0) {
    if (errno == ENOENT || errno == ENOTDIR) return {};
    Fail("Inspect filesystem watch target");
  }
  return FileState{info.st_dev, info.st_ino, info.st_mode, info.st_size,
      info.st_mtim.tv_sec, info.st_mtim.tv_nsec, info.st_ctim.tv_sec, info.st_ctim.tv_nsec};
}

static FileSnapshot Snapshot(const std::filesystem::path& path, const cardio::cancellation& cancel) {
  FileSnapshot state{Inspect(AT_FDCWD, path.c_str()), {}};
  if (!state.root || !S_ISDIR(state.root->mode)) return state;
  const auto close_dir = [](DIR* directory) { closedir(directory); };
  const std::unique_ptr<DIR, decltype(close_dir)> directory(opendir(path.c_str()), close_dir);
  if (!directory) {
    // The parent watch already covers a replacement that races enumeration.
    if (errno == ENOENT || errno == ENOTDIR) return {Inspect(AT_FDCWD, path.c_str()), {}};
    Fail("Open watched directory");
  }
  for (;;) {
    cancel.throw_if_cancellation_requested();
    errno = 0;
    const auto* entry = readdir(directory.get());
    if (!entry) {
      if (errno) Fail("Enumerate watched directory");
      break;
    }
    const std::string name = entry->d_name;
    if (name == "." || name == "..") continue;
    if (auto value = Inspect(dirfd(directory.get()), entry->d_name)) state.children.emplace(name, *value);
  }
  return state;
}

static void ReplaceDescriptor(int fd, int& current, int replacement) {
  if (current >= 0 && replacement != current) {
    // A deleted inode may have already removed its kernel watch.
    if (inotify_rm_watch(fd, current) < 0 && errno != EINVAL) Fail("Release replaced watch");
  }
  current = replacement;
}

static void BindParent(MuonAndroidFileWatch& watch) {
  if (watch.basename.empty()) return;  // The filesystem root has no parent to monitor.
  const auto descriptor = inotify_add_watch(watch.fd, watch.path.parent_path().c_str(),
      renamed | changed | IN_DELETE_SELF | IN_MOVE_SELF | IN_ONLYDIR);
  if (descriptor < 0) Fail("Watch parent directory");
  ReplaceDescriptor(watch.fd, watch.parent, descriptor);
}

static void BindTarget(MuonAndroidFileWatch& watch, bool require_existing) {
  const auto descriptor = inotify_add_watch(watch.fd, watch.path.c_str(), renamed | changed |
      IN_DELETE_SELF | IN_MOVE_SELF | IN_DONT_FOLLOW);
  if (descriptor < 0 && (require_existing || (errno != ENOENT && errno != ENOTDIR))) Fail("Watch target");
  ReplaceDescriptor(watch.fd, watch.target, descriptor);
}

std::shared_ptr<MuonAndroidFileWatch> OpenMuonAndroidFileWatch(const std::string& path, const cardio::cancellation& cancel) {
  auto watch = std::make_shared<MuonAndroidFileWatch>();
  watch->path = path;
  while (watch->path.has_relative_path() && !watch->path.has_filename()) watch->path = watch->path.parent_path();
  if (watch->path.filename() == "." || watch->path.filename() == "..")
    watch->path = std::filesystem::canonical(watch->path);
  watch->basename = watch->path.filename();
  watch->fd = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
  if (watch->fd < 0) Fail("Create filesystem watch");
  BindParent(*watch);
  BindTarget(*watch, true);
  watch->snapshot = Snapshot(watch->path, cancel);
  return watch;
}

cardio::promise<void> WaitMuonAndroidFileWatch(std::shared_ptr<MuonAndroidFileWatch> watch, cardio::cancellation token) {
  const auto ready = co_await cardio::from_fd(watch->fd, cardio::fd_event::read, std::move(token));
  if ((ready & cardio::fd_event::read) == cardio::fd_event::none)
    throw std::runtime_error("Filesystem watch descriptor became unavailable");
}

static void Diff(std::vector<MuonAndroidFileWatchEvent>& events, const std::optional<std::string>& name,
                 const std::optional<FileState>& before, const std::optional<FileState>& after) {
  if (before == after) return;
  const bool replaced = !before || !after || before->device != after->device || before->inode != after->inode;
  events.push_back({replaced ? "rename" : "change", name});
}

static void Reconcile(MuonAndroidFileWatch& watch, std::vector<MuonAndroidFileWatchEvent>& events,
                      const cardio::cancellation& cancel) {
  BindParent(watch);
  BindTarget(watch, false);
  auto next = Snapshot(watch.path, cancel);
  Diff(events, {}, watch.snapshot.root, next.root);
  for (const auto& [name, before] : watch.snapshot.children) {
    const auto found = next.children.find(name);
    if (found == next.children.end()) events.push_back({"rename", name});
    else Diff(events, name, before, found->second);
  }
  for (const auto& [name, after] : next.children) {
    if (!watch.snapshot.children.contains(name)) events.push_back({"rename", name});
  }
  watch.snapshot = std::move(next);
}

std::vector<MuonAndroidFileWatchEvent> ReadMuonAndroidFileWatch(const std::shared_ptr<MuonAndroidFileWatch>& watch,
                                                              const cardio::cancellation& cancel) {
  alignas(inotify_event) std::array<char, 64 * 1024> buffer;
  ssize_t count;
  do { count = read(watch->fd, buffer.data(), buffer.size()); } while (count < 0 && errno == EINTR);
  if (count < 0 && errno == EAGAIN) return {};
  if (count < 0) Fail("Read filesystem watch");
  if (!count) throw std::runtime_error("Filesystem watch descriptor closed");
  std::vector<MuonAndroidFileWatchEvent> events;
  std::set<std::string> dirty;
  bool reconcile = false;
  for (size_t offset = 0; offset < static_cast<size_t>(count);) {
    const auto* event = reinterpret_cast<const inotify_event*>(buffer.data() + offset);
    offset += sizeof(inotify_event) + event->len;
    if (event->mask & IN_Q_OVERFLOW) {
      reconcile = true;
    } else if (event->wd == watch->parent) {
      if (event->mask & detached) reconcile = true;
      if (event->len && watch->basename == event->name) {
        if (event->mask & renamed) {
          events.push_back({"rename", {}});
          reconcile = true;
        } else if (reconcile || watch->target < 0) {
          // Writes to a newly installed name can precede rebinding its inode.
          events.push_back({"change", {}});
        }
      }
    } else if (event->wd == watch->target) {
      if (event->mask & detached) {
        reconcile = true;
      } else {
        std::optional<std::string> name;
        if (event->len) { name = event->name; dirty.insert(*name); }
        events.push_back({event->mask & renamed ? "rename" : "change", std::move(name)});
      }
    }
  }
  if (reconcile) {
    Reconcile(*watch, events, cancel);
  } else if (!events.empty()) {
    watch->snapshot.root = Inspect(AT_FDCWD, watch->path.c_str());
    for (const auto& name : dirty) {
      if (const auto value = Inspect(AT_FDCWD, (watch->path / name).c_str())) watch->snapshot.children[name] = *value;
      else watch->snapshot.children.erase(name);
    }
  }
  return events;
}
