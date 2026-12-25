/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#pragma once

#include "services/muon_service_io.h"
#include <filesystem>
#include <map>
#include <mutex>

struct MuonSqliteConnection;
class MuonSqliteSignal;

/** Independent connection table belonging to exactly one document or service generation. */
class MuonSqliteOwner final {
 public:
  /** @param directory Private absolute database directory. @param prefix Platform filename prefix.
   * @param grants JSON map of logical names to host-validated access modes. */
  MuonSqliteOwner(std::filesystem::path directory, std::string prefix, const std::string& grants);
  /** Runs on the platform I/O executor.
   * @param request Owned sqlite.* command. @param signal Operation cancellation.
   * @return Reply containing only public values and redacted diagnostics. */
  MuonServiceIoReply Run(MuonServiceIoRequest request, std::shared_ptr<MuonSqliteSignal> signal = {});
 private:
  std::filesystem::path directory_;
  std::string prefix_;
  std::map<std::string, bool> grants_;
  std::mutex mutex_;
  std::map<std::string, std::shared_ptr<MuonSqliteConnection>> handles_;
};
