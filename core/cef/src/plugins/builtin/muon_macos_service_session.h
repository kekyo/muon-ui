/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "services/muon_service_session.h"

#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <type_traits>
#include <utility>

/**
 * Run the bootstrap and control sockets on a dedicated POSIX dispatcher.
 * Its group must drain independently of the UI: the last plugin completion
 * can quit CEF before the UI runs its remaining fire-and-forget cleanup.
 */
class MuonMacServiceSession final {
 public:
  /** @param session Browser-owned service connections. */
  explicit MuonMacServiceSession(std::shared_ptr<MuonServiceSession> session)
      : queue_(std::make_shared<Queue>()),
        worker_(cardio::promises::start_new([queue = queue_, session = std::move(session)] {
          return Run(queue, session);
        })) {}

  ~MuonMacServiceSession() { Close(false); }

  /** @return Completion of the initial service monitor connection. */
  cardio::promise<void> Start() {
    return Dispatch<void>([](MuonServiceSession& session) { return session.Start(); });
  }

  /**
   * @param owner Browser-authenticated page identity.
   * @param operation Requested service operation.
   * @param json Serialized operation parameters.
   * @return Serialized result from the host.
   */
  cardio::promise<std::string> Call(std::string owner, std::string operation, std::string json) {
    return Dispatch<std::string>([owner = std::move(owner), operation = std::move(operation),
                                  json = std::move(json)](MuonServiceSession& session) mutable {
      return session.Call(std::move(owner), std::move(operation), std::move(json));
    });
  }

  /** @param owner Page whose service connections should be released. */
  void ReleaseOwner(std::string owner) {
    Post([owner = std::move(owner)](MuonServiceSession& session) { session.ReleaseOwner(owner); });
  }

  /** @param shutdown Whether to shut down the host along with the UI session. */
  cardio::promise<void> Stop(bool shutdown) {
    Close(shutdown);
    co_await worker_;
  }

 private:
  using Job = std::function<void(MuonServiceSession&)>;
  struct Queue {
    std::mutex mutex;
    std::deque<Job> pending;
    cardio::primitives::conditional changed;
    bool closed = false;
    bool shutdown = false;
  };

  static cardio::promise<void> Run(std::shared_ptr<Queue> queue,
                                   std::shared_ptr<MuonServiceSession> session) {
    for (;;) {
      std::unique_lock lock(queue->mutex);
      if (!queue->pending.empty()) {
        auto job = std::move(queue->pending.front());
        queue->pending.pop_front();
        lock.unlock();
        job(*session);
      } else if (queue->closed) {
        break;
      } else {
        // Register under the lock so an arriving job cannot miss the waiter.
        auto changed = queue->changed.wait();
        lock.unlock();
        co_await changed;
      }
    }
    co_await session->Stop(queue->shutdown);
  }

  bool Post(Job job) {
    {
      std::lock_guard lock(queue_->mutex);
      if (queue_->closed) return false;
      queue_->pending.push_back(std::move(job));
    }
    queue_->changed.trigger();
    return true;
  }

  void Close(bool shutdown) {
    {
      std::lock_guard lock(queue_->mutex);
      if (queue_->closed) return;
      queue_->closed = true;
      queue_->shutdown = shutdown;
    }
    queue_->changed.trigger();
  }

  template<class T, class Operation>
  static cardio::promise<void> Execute(std::shared_ptr<cardio::promise_source<T>> result,
                                        Operation operation, MuonServiceSession& session) {
    try {
      if constexpr (std::is_void_v<T>) {
        co_await operation(session);
        result->resolve();
      } else {
        result->resolve(co_await operation(session));
      }
    } catch (...) {
      result->reject(std::current_exception());
    }
  }

  template<class T, class Operation>
  cardio::promise<T> Dispatch(Operation operation) {
    auto result = std::make_shared<cardio::promise_source<T>>();
    auto pending = result->get_promise();
    if (!Post([result, operation = std::move(operation)](MuonServiceSession& session) mutable {
      cardio::fire_and_forget(Execute(result, std::move(operation), session));
    })) {
      throw std::runtime_error("Service UI session is stopping");
    }
    return pending;
  }

  std::shared_ptr<Queue> queue_;
  cardio::promise<void> worker_;
};
