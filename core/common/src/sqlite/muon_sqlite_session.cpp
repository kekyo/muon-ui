/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "sqlite/muon_sqlite_session.h"
#include <yyjson.h>
#include <algorithm>

struct MuonSqliteSession::Job {
  std::string key;
  MuonServiceIoRequest request;
  std::shared_ptr<MuonSqliteSignal> signal = std::make_shared<MuonSqliteSignal>();
  MuonServiceIoReply reply;
  std::function<void(MuonServiceIoReply)> done;
};

MuonSqliteSession::MuonSqliteSession(std::shared_ptr<MuonSqliteOwner> owner, MuonServiceIoSubmit submit)
    : owner_(std::move(owner)), submit_(std::move(submit)) {}

static MuonServiceIoReply cancelled() {
  return {"null", {}, "cancelled", "SQLite operation cancelled"};
}

std::function<void()> MuonSqliteSession::Run(MuonServiceIoRequest request,
    std::function<void(MuonServiceIoReply)> done) {
  const bool cleanup = request.operation == "sqlite.close" || request.operation == "sqlite.release";
  if (closing_ || (pending_ >= 64 && !cleanup)) {
    done(closing_ ? cancelled() : MuonServiceIoReply{"null", {}, "resource-exhausted", "Too many SQLite operations"});
    return [] {};
  }
  auto job = std::make_shared<Job>();
  if (request.parameters.size() > 1024 * 1024) {
    done({"null", {}, "size-limit", "SQLite request too large"});
    return [] {};
  }
  if (request.operation == "sqlite.open") {
    static std::atomic_uint64_t sequence{0};
    job->key = "open-" + std::to_string(++sequence);
  } else {
    auto doc = yyjson_read(request.parameters.data(), request.parameters.size(), 0);
    auto key = yyjson_obj_get(yyjson_doc_get_root(doc), "db");
    if (yyjson_is_str(key)) job->key.assign(yyjson_get_str(key), yyjson_get_len(key));
    yyjson_doc_free(doc);
  }
  bool close = request.operation == "sqlite.close";
  job->request = std::move(request);
  job->done = std::move(done);
  auto& queue = queues_[job->key];
  if (close) for (auto& pending : queue) pending->signal->Cancel();
  ++pending_;
  queue.push_back(job);
  if (queue.size() == 1) Start(job);
  return [weak = weak_from_this(), ref = std::weak_ptr(job), cleanup] {
    auto self = weak.lock();
    auto job = ref.lock();
    if (!job || !self || cleanup) return;
    job->signal->Cancel();
    auto queue = self->queues_.find(job->key);
    if (queue == self->queues_.end()) return;
    auto& jobs = queue->second;
    auto it = std::find(jobs.begin(), jobs.end(), job);
    if (it != jobs.end() && it != jobs.begin()) {
      jobs.erase(it);
      --self->pending_;
      job->done(cancelled());
    }
  };
}

void MuonSqliteSession::Start(const std::shared_ptr<Job>& job) {
  auto finish = [self = shared_from_this(), job](std::string error) {
    auto& queue = self->queues_.at(job->key);
    queue.pop_front();
    --self->pending_;
    auto next = queue.empty() ? nullptr : queue.front();
    if (!next) self->queues_.erase(job->key);
    if (!error.empty()) job->reply = {"null", {}, "io-error", "SQLite executor failed"};
    job->done(std::move(job->reply));
    if (next) self->Start(next);
    self->Drain();
  };
  try {
    submit_([owner = owner_, job] { job->reply = owner->Run(std::move(job->request), job->signal); }, finish);
  } catch (const std::exception&) { finish("submit"); }
}

void MuonSqliteSession::Close(std::function<void()> done) {
  closing_ = true;
  drained_ = std::move(done);
  for (auto& [key, queue] : queues_) for (auto& job : queue) job->signal->Cancel();
  Drain();
}

void MuonSqliteSession::Drain() {
  if (!closing_ || pending_ || !owner_) return;
  auto done = std::move(drained_);
  try {
    submit_([owner = std::move(owner_)]() mutable { owner.reset(); }, [done](std::string) { done(); });
  } catch (const std::exception&) { done(); }
}

struct MuonSqlitePages::Page {
  std::shared_ptr<MuonSqliteSession> session;
  std::map<std::string, std::function<void()>> operations;
};

struct MuonSqlitePages::State {
  std::filesystem::path directory;
  std::string prefix, grants;
  MuonServiceIoSubmit submit;
  std::map<std::string, std::shared_ptr<Page>> pages;
  size_t draining = 0;
  std::function<void()> stop;
};

MuonSqlitePages::MuonSqlitePages(std::filesystem::path directory, std::string prefix, std::string grants,
    MuonServiceIoSubmit submit) : state_(std::make_shared<State>()) {
  state_->directory = std::move(directory);
  state_->prefix = std::move(prefix);
  state_->grants = std::move(grants);
  state_->submit = std::move(submit);
}

void MuonSqlitePages::Run(const std::string& owner, const std::string& json,
    std::function<void(std::string)> done) {
  auto state = state_;
  if (state->stop || owner.empty()) return done(R"({"code":"permission-denied"})");
  if (json.size() > 1024 * 1024 + 1024) return done(R"({"code":"size-limit"})");
  std::unique_ptr<yyjson_doc, decltype(&yyjson_doc_free)> doc(
      yyjson_read(json.data(), json.size(), 0), yyjson_doc_free);
  auto root = yyjson_doc_get_root(doc.get());
  auto op = yyjson_get_str(yyjson_obj_get(root, "operation"));
  auto id = yyjson_get_str(yyjson_obj_get(root, "id"));
  if (!op || !id) return done(R"({"code":"invalid-input"})");
  auto& page = state->pages[owner];
  if (!page) {
    page = std::make_shared<Page>();
    page->session = std::make_shared<MuonSqliteSession>(
        std::make_shared<MuonSqliteOwner>(state->directory, state->prefix, state->grants), state->submit);
  }
  if (std::string_view(op) == "cancel") {
    auto it = page->operations.find(id);
    if (it != page->operations.end()) {
      auto cancel = it->second;
      cancel();
    }
    return done("{}");
  }
  auto params = yyjson_obj_get(root, "parameters");
  if (!yyjson_is_obj(params) || page->operations.contains(id)) return done(R"({"code":"invalid-input"})");
  std::unique_ptr<char, decltype(&free)> data(yyjson_val_write(params, 0, nullptr), free);
  if (!data) return done(R"({"code":"resource-exhausted"})");
  page->operations[id] = [] {};
  auto cancel = page->session->Run({std::string("sqlite.") + op, data.get(), {}},
      [page, key = std::string(id), done = std::move(done)](MuonServiceIoReply reply) {
        page->operations.erase(key);
        if (reply.code.empty()) done(R"({"value":)" + reply.metadata + "}");
        else done(R"({"code":")" + reply.code + R"("})");
      });
  if (auto it = page->operations.find(id); it != page->operations.end()) it->second = std::move(cancel);
}

void MuonSqlitePages::Release(const std::string& owner) {
  auto state = state_;
  auto page = state->pages.extract(owner);
  if (page.empty()) return;
  ++state->draining;
  page.mapped()->session->Close([state] {
    if (!--state->draining && state->stop && state->pages.empty()) state->stop();
  });
}

void MuonSqlitePages::Stop(std::function<void()> done) {
  auto state = state_;
  while (!state->pages.empty()) Release(state->pages.begin()->first);
  state->stop = std::move(done);
  if (!state->draining) state->stop();
}

void ConfigureMuonServiceSqlite(MuonServiceIoSettings& settings, std::filesystem::path directory, std::string prefix) {
  std::unique_ptr<yyjson_doc, decltype(&yyjson_doc_free)> doc(
      yyjson_read(settings.policy.data(), settings.policy.size(), 0), yyjson_doc_free);
  auto value = yyjson_obj_get(yyjson_doc_get_root(doc.get()), "sqlite");
  if (!yyjson_is_obj(value)) return;
  std::unique_ptr<char, decltype(&free)> grants(yyjson_val_write(value, 0, nullptr), free);
  if (!grants) throw std::bad_alloc();
  settings.sqlite = [directory = std::move(directory), prefix = std::move(prefix),
                     permissions = std::string(grants.get()), submit = settings.submit] {
    auto session = std::make_shared<MuonSqliteSession>(
        std::make_shared<MuonSqliteOwner>(directory, prefix, permissions, true), submit);
    auto backend = std::make_shared<MuonServiceIoBackend>();
    backend->run = [session](MuonServiceIoRequest request, std::function<void(MuonServiceIoReply)> complete) {
      return session->Run(std::move(request), std::move(complete));
    };
    backend->close = [session](std::function<void()> complete) { session->Close(std::move(complete)); };
    return backend;
  };
}
