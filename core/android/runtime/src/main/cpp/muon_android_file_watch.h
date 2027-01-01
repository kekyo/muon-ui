/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once
#include <cardio.h>
#include <memory>
#include <optional>
#include <string>
#include <vector>

/** Owns one inotify FD and the last known state of a watched pathname. */
struct MuonAndroidFileWatch;

/** Filesystem change delivered to a page. */
struct MuonAndroidFileWatchEvent {
  std::string event_type; /**< "rename" for namespace changes, "change" for data or attributes. */
  std::optional<std::string> filename; /**< Child basename, or empty for the target itself. */
};

/** Registers kernel watches before collecting the initial state, on the file executor.
 * @param path Resolved path of an existing file, symlink or directory.
 * @param cancel Cancellation checked while enumerating the initial directory.
 * @return A watch that remains bound to this name across deletion and replacement.
 * @throws std::system_error If the initial path cannot be watched. */
std::shared_ptr<MuonAndroidFileWatch> OpenMuonAndroidFileWatch(const std::string& path, const cardio::cancellation& cancel = {});

/** Waits on the owning cardio dispatcher while keeping the kernel descriptor alive.
 * @param watch Registered watch.
 * @param token Cancellation for the pending RPC or destroyed document.
 * @return Completion on readability. Cancellation raises cardio::canceled_exception. */
cardio::promise<void> WaitMuonAndroidFileWatch(std::shared_ptr<MuonAndroidFileWatch> watch,
                                               cardio::cancellation token);

/** Consumes a batch of kernel events and reconciles lost events on the file executor.
 * @param watch Registered watch with no other concurrent reader.
 * @param cancel Cancellation checked while rescanning a directory after a change.
 * @return Page events, possibly empty for unrelated changes in the parent.
 * @throws std::system_error If the watch can no longer track its pathname. */
std::vector<MuonAndroidFileWatchEvent> ReadMuonAndroidFileWatch(const std::shared_ptr<MuonAndroidFileWatch>& watch,
                                                              const cardio::cancellation& cancel = {});
