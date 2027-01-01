/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "muon_android_file_watch.h"
#include <algorithm>
#include <cassert>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>

static bool Has(const std::vector<MuonAndroidFileWatchEvent>& events, const char* type,
                std::optional<std::string> filename) {
  return std::any_of(events.begin(), events.end(), [&](const auto& event) {
    return event.event_type == type && event.filename == filename;
  });
}

static void Write(const std::filesystem::path& path, const char* text) {
  std::ofstream output(path);
  output << text;
  assert(output.good());
}

static cardio::promise<void> ObserveCancellation(std::shared_ptr<MuonAndroidFileWatch> watch,
    cardio::cancellation token, bool& canceled) {
  try { co_await WaitMuonAndroidFileWatch(std::move(watch), token); }
  catch (const cardio::canceled_exception&) { canceled = true; }
}

static void Test(const std::filesystem::path& directory) {
  cardio::dispatcher_host dispatcher;
  auto watched = OpenMuonAndroidFileWatch(directory);
  auto waiting = WaitMuonAndroidFileWatch(watched, {});
  assert(!waiting.is_ready());
  const auto file = directory / "value";
  Write(file, "hello");
  dispatcher.park();
  assert(waiting.is_ready());
  assert(Has(ReadMuonAndroidFileWatch(watched), "rename", "value"));
  auto single = OpenMuonAndroidFileWatch(file);
  Write(file, "value");
  assert(Has(ReadMuonAndroidFileWatch(single), "change", {}));
  assert(Has(ReadMuonAndroidFileWatch(watched), "change", "value"));
  std::filesystem::permissions(file, std::filesystem::perms::owner_read);
  assert(Has(ReadMuonAndroidFileWatch(single), "change", {}));
  const auto replacement = directory / "replacement";
  Write(replacement, "replacement");
  std::filesystem::rename(replacement, file);
  assert(Has(ReadMuonAndroidFileWatch(single), "rename", {}));
  Write(file, "after replacement");
  assert(Has(ReadMuonAndroidFileWatch(single), "change", {}));
  std::filesystem::remove(file);
  assert(Has(ReadMuonAndroidFileWatch(single), "rename", {}));
  Write(file, "recreated");
  assert(Has(ReadMuonAndroidFileWatch(single), "rename", {}));
  Write(file, "after recreation");
  assert(Has(ReadMuonAndroidFileWatch(single), "change", {}));
  assert(Has(ReadMuonAndroidFileWatch(watched), "rename", "value"));

  // Fill the actual kernel queue and then create a child whose event is lost.
  // Recovery must diff the last observed directory contents against disk.
  size_t queueLimit = 0;
  std::ifstream("/proc/sys/fs/inotify/max_queued_events") >> queueLimit;
  assert(queueLimit > 0);
  for (size_t index = 0; index < queueLimit / 2 + 4; ++index) {
    Write(replacement, "");
    std::filesystem::remove(replacement);
  }
  Write(directory / "after-overflow", "lost");
  bool recovered = false;
  while (!recovered) {
    const auto events = ReadMuonAndroidFileWatch(watched);
    assert(!events.empty());
    recovered = Has(events, "rename", "after-overflow");
  }
  watched.reset();
  single.reset();

  auto idle = OpenMuonAndroidFileWatch(file);
  std::weak_ptr<MuonAndroidFileWatch> lifetime = idle;
  bool canceled = false;
  cardio::cancellation_source cancellation;
  auto done = ObserveCancellation(std::move(idle), cancellation.get_cancellation(), canceled);
  cancellation.cancel();
  dispatcher.park();
  assert(done.is_ready() && canceled && lifetime.expired());
}

int main() {
  char temp[] = "/tmp/muon-android-file-watch-XXXXXX";
  const std::filesystem::path path(mkdtemp(temp));
  Test(path);
  std::filesystem::remove_all(path);
  std::cout << "inotify reports changes, follows replacements and recovers lost events\n";
}
