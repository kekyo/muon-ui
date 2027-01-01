/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#pragma once
#include <atomic>
#include <chrono>
#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <vector>

/** Runs file work on a platform pool, completing on the owner dispatcher. */
using MuonServiceIoSubmit = std::function<void(std::function<void()>, std::function<void(std::string)>)>;

class MuonServiceHttpApprovals;
struct MuonServiceHttpHop;
struct MuonServiceHttpResult;
class MuonServiceIoCancellation;
/** Performs one bounded HTTP transfer in the platform I/O pool. */
using MuonServiceHttpTransport = std::function<MuonServiceHttpResult(const MuonServiceHttpHop&, MuonServiceIoCancellation&)>;
/** Schedules a dispatcher deadline and returns its cancellation callback. */
using MuonServiceIoDelay = std::function<std::function<void()>(std::chrono::milliseconds, std::function<void()>)>;

struct MuonServiceIoRequest;
struct MuonServiceIoReply;
/** Stateful I/O backend owned by one service generation and its dispatcher. */
struct MuonServiceIoBackend {
  /** Runs a command and returns its operation-scoped interrupter. */
  std::function<std::function<void()>(MuonServiceIoRequest, std::function<void(MuonServiceIoReply)>)> run;
  /** Stops admission and completes after all resources and pending requests drain. */
  std::function<void(std::function<void()>)> close;
};

/** Local listener implementation of stateful I/O. */
using MuonServiceServer = MuonServiceIoBackend;

/** Immutable policy and platform adapter shared across a service's generations. */
struct MuonServiceIoSettings {
  std::string policy = "{}"; /**< Normalized per-service permissions from the application registry. */
  MuonServiceIoSubmit submit{}; /**< Platform asynchronous file executor. */
  std::function<std::shared_ptr<MuonServiceServer>(const std::string&)> server{}; /**< Opens a generation backend only when granted. */
  std::function<std::shared_ptr<MuonServiceIoBackend>()> sqlite{}; /**< Opens the generation's independent SQLite connection table. */
  MuonServiceHttpTransport http{}; /**< OS HTTP/TLS transport. */
  std::shared_ptr<MuonServiceHttpApprovals> http_approvals{}; /**< Independent service approval set. */
  std::function<MuonServiceIoReply(const std::string&)> set_foreground_types{}; /**< Android generation callback, run on the owner dispatcher. */
  std::string service_id{}; /**< Trusted service ID used to isolate notification identities. */
  /** Cancel by qualified ID, or post validated JSON. Completes on the owner dispatcher. */
  std::function<void(bool, std::string, std::function<void(MuonServiceIoReply)>)> notification{};
};

/** Owned buffers for one portable I/O request. */
struct MuonServiceIoRequest {
  std::string operation; /**< SDK operation name. */
  std::string parameters; /**< JSON object containing operation metadata. */
  std::vector<uint8_t> body; /**< Optional binary input. */
};

/** Owned completion, delivered once on the generation's dispatcher. */
struct MuonServiceIoReply {
  std::string metadata = "null"; /**< JSON metadata on success. */
  std::vector<uint8_t> body{}; /**< Successful binary output. */
  std::string code{}, message{}; /**< Empty on success, otherwise stable code and diagnostic. */
};

struct MuonServiceIoState;
/** Outstanding I/O and cancellation owned by one exact service generation. */
class MuonServiceIo final {
 public:
  /** @param directory Private data root. @param settings Grants and executor. @param post Queue on the owner dispatcher. */
  MuonServiceIo(std::string directory, MuonServiceIoSettings settings, std::function<void(std::function<void()>)> post, MuonServiceIoDelay delay = {});
  /** @param request Owned parameters and bytes. @param complete Deferred result. @return Idempotent cancellation callback. */
  std::function<void()> Run(MuonServiceIoRequest request, std::function<void(MuonServiceIoReply)> complete);
  /** Cancels all pending work and closes admission. @param drained Called after the last completion returns. */
  void Close(std::function<void()> drained);
 private:
  std::shared_ptr<MuonServiceIoState> state_;
};
