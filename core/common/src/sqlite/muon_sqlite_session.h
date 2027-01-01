/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#pragma once
#include "sqlite/muon_sqlite.h"
#include <deque>

/** Runs on the owner dispatcher. SQL is submitted to the platform file pool. */
class MuonSqliteSession final : public std::enable_shared_from_this<MuonSqliteSession> {
 public:
  /** @param owner Connections of this document or service generation. @param submit Platform executor. */
  MuonSqliteSession(std::shared_ptr<MuonSqliteOwner> owner, MuonServiceIoSubmit submit);
  /** @param request Command. @param done Completion. @return Request-specific interruption. */
  std::function<void()> Run(MuonServiceIoRequest request, std::function<void(MuonServiceIoReply)> done);
  /** @param done Runs after all workers have returned and the connection table has closed. */
  void Close(std::function<void()> done);
 private:
  struct Job;
  void Start(const std::shared_ptr<Job>& job);
  void Drain();
  std::shared_ptr<MuonSqliteOwner> owner_;
  MuonServiceIoSubmit submit_;
  std::map<std::string, std::deque<std::shared_ptr<Job>>> queues_;
  std::function<void()> drained_;
  size_t pending_ = 0;
  bool closing_ = false;
};

/** Translates page JSON envelopes using authenticated document identifiers. */
class MuonSqlitePages final {
 public:
  /** @param directory Database root. @param prefix Platform file prefix. @param grants Page permissions.
   * @param submit Platform I/O executor and dispatcher. */
  MuonSqlitePages(std::filesystem::path directory, std::string prefix, std::string grants, MuonServiceIoSubmit submit);
  /** @param owner Trusted document identifier. @param json Command. @param done Encoded completion. */
  void Run(const std::string& owner, const std::string& json, std::function<void(std::string)> done);
  /** @param owner Document that just navigated or closed. */
  void Release(const std::string& owner);
  /** @param done Invoked when every document, including previously released documents, has drained. */
  void Stop(std::function<void()> done);
 private:
  struct Page;
  struct State;
  std::shared_ptr<State> state_;
};

/** Installs a new connection table factory when sqlite permissions are present.
 * @param settings Generation-independent grants and file pool adapter.
 * @param directory Absolute application database directory. @param prefix Platform file prefix. */
void ConfigureMuonServiceSqlite(MuonServiceIoSettings& settings, std::filesystem::path directory, std::string prefix);
