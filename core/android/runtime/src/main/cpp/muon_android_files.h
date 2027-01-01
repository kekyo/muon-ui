/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once

#include "muon_android_wire.h"
#include <atomic>
#include <functional>
#include <mutex>

/** Native copy byte counts, reported from the file executor. */
using MuonAndroidCopyProgress = std::function<void(uint64_t, uint64_t)>;

/** Resolves an Android page's absolute or app-relative filesystem path.
 * @param directory Application files directory.
 * @param value Length-delimited JSON string from the wire.
 * @return Resolved real filesystem pathname.
 * @throws std::invalid_argument For empty paths, NUL or document URIs.
 */
std::string ResolveMuonAndroidFilePath(const std::string& directory, yyjson_val* value);

/** Executes an authorized page filesystem request on the file executor.
 * @param operation Name within the muon.fs namespace.
 * @param directory Application files directory.
 * @param arguments Decoded argument array owned by the caller.
 * @param attachments Native RPC storage for the duration of the operation.
 * @param canceled Set when the call or its document is released.
 * @param progress Optional copy observer.
 * @return The RPC value for the requesting page.
 * @throws std::exception For invalid input, filesystem errors or cancellation.
 */
MuonRpcValue RunMuonAndroidFileOperation(std::string_view operation, const std::string& directory,
    yyjson_val* arguments, const std::vector<MuonRpcBinary>& attachments, const std::atomic_bool& canceled,
    const MuonAndroidCopyProgress& progress = {});

/** Owns a page request from admission until the worker or cancellation takes its payload. */
class MuonAndroidFileRequest {
 public:
  /** Retains the decoded envelope and its attachments for one authorized operation.
   * @param directory App files directory.
   * @param operation Name within muon.fs.
   * @param message Exclusive ownership of the request envelope.
   */
  MuonAndroidFileRequest(std::string directory, std::string operation, MuonAndroidWireMessage message);
  /** Drops queued attachments immediately and signals a running worker to stop. */
  void Cancel();
  /** Takes the queued envelope exactly once.
   * @param progress Optional copy observer.
   * @return Worker result awaiting owner-side routing. */
  MuonRpcCallResult Run(const MuonAndroidCopyProgress& progress = {});

 private:
  const std::string directory_;
  const std::string operation_;
  std::atomic_bool canceled_{false};
  std::mutex mutex_;
  std::optional<MuonAndroidWireMessage> message_;
};
