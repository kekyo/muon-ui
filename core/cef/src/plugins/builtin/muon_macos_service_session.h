/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "services/muon_service_session.h"
#include <memory>
#include <string>
#include <thread>
#include <utility>

/** Owns the browser's POSIX socket dispatcher until CEF has shut down. */
class MuonMacServiceWorker final {
 public:
  /** @param group Manually stopped group shared with the UI dispatcher. */
  explicit MuonMacServiceWorker(cardio::dispatcher_group& group)
      : group_(group), io_(group), worker_([this] {
          cardio::set_current_dispatcher(&io_);
          io_.park();
          cardio::set_current_dispatcher(nullptr);
        }) {}

  ~MuonMacServiceWorker() {
    group_.shutdown();
    worker_.join();
  }

  /** @return Dispatcher that watches the bootstrap channel and control sockets. */
  cardio::dispatcher& dispatcher() { return io_; }

 private:
  cardio::dispatcher_group& group_;
  cardio::dispatcher_host io_;
  std::thread worker_;
};

/**
 * Keep every access to the session on the same worker. The awaiting plugin
 * resumes on the UI dispatcher, where CEF can safely receive its completion.
 */
class MuonMacServiceSession final {
 public:
  /**
   * @param session Browser-owned service connections.
   * @param io Service dispatcher in the same group as the UI dispatcher.
   */
  MuonMacServiceSession(std::shared_ptr<MuonServiceSession> session, cardio::dispatcher& io)
      : session_(std::move(session)), io_(io) {}

  /** @return Completion of the initial service monitor connection. */
  cardio::promise<void> Start() {
    co_await cardio::switch_to(io_);
    co_await session_->Start();
  }

  /**
   * @param owner Browser-authenticated page identity.
   * @param operation Requested service operation.
   * @param json Serialized operation parameters.
   * @return Serialized result from the host.
   */
  cardio::promise<std::string> Call(std::string owner, std::string operation, std::string json) {
    co_await cardio::switch_to(io_);
    co_return co_await session_->Call(std::move(owner), std::move(operation), std::move(json));
  }

  /** @param owner Page whose service connections should be released. */
  void ReleaseOwner(std::string owner) {
    cardio::fire_and_forget(Release(io_, session_, std::move(owner)));
  }

  /** @param shutdown Whether to shut down the host along with the UI session. */
  cardio::promise<void> Stop(bool shutdown) {
    co_await cardio::switch_to(io_);
    co_await session_->Stop(shutdown);
  }

 private:
  static cardio::promise<void> Release(cardio::dispatcher& io,
                                       std::shared_ptr<MuonServiceSession> session,
                                       std::string owner) {
    co_await cardio::switch_to(io);
    session->ReleaseOwner(owner);
  }

  std::shared_ptr<MuonServiceSession> session_;
  cardio::dispatcher& io_;
};
