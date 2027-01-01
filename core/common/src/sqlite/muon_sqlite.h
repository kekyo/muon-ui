/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#pragma once

#include "services/muon_service_io.h"
#include <filesystem>
#include <condition_variable>
#include <map>
#include <mutex>

struct MuonSqliteConnection;
struct sqlite3;

/** One operation. Synchronizes interrupts with connection reuse and COMMIT. */
class MuonSqliteSignal final {
 public:
  /** Interrupt the current request only. Safe to call from another thread. */
  void Cancel();
  /** Throws when cancelled before work starts. */
  void Check() const;
#ifdef MUON_SQLITE_TEST
  std::function<void(std::string_view)> observe; /**< Driver barriers at otherwise unobservable boundaries. */
#endif
 private:
  friend struct MuonSqliteConnection;
  std::atomic_bool cancelled_{false};
  std::mutex mutex_;
  std::condition_variable wake_;
  sqlite3* active_ = nullptr;
};

/** Independent connection table belonging to exactly one document or service generation. */
class MuonSqliteOwner final {
 public:
  /** @param directory Private absolute database directory. @param prefix Platform filename prefix.
   * @param grants JSON map of logical names to host-validated access modes. @param binary Use the service binary body for blobs. */
  MuonSqliteOwner(std::filesystem::path directory, std::string prefix, const std::string& grants, bool binary = false);
  /** Runs on the platform I/O executor.
   * @param request Owned sqlite.* command. @param signal Operation cancellation.
   * @return Reply containing only public values and redacted diagnostics. */
  MuonServiceIoReply Run(MuonServiceIoRequest request, std::shared_ptr<MuonSqliteSignal> signal = {});
 private:
  std::filesystem::path directory_;
  std::string prefix_;
  bool binary_;
  std::map<std::string, bool> grants_;
  std::mutex mutex_;
  std::map<std::string, std::shared_ptr<MuonSqliteConnection>> handles_;
};
