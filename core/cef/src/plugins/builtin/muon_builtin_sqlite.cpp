/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "plugins/builtin/muon_builtin_sqlite.h"
#include "plugins/builtin/muon_builtin_completion.h"
#include "config/muon_config.h"
#include "muon_service_policy.h"
#include "muon_service_renderer_generated.h"
#include "sqlite/muon_sqlite_session.h"

static std::shared_ptr<MuonSqlitePages> pages;

static cardio::promise<void> RunWork(std::function<void()> work, std::function<void(std::string)> complete) {
  std::string error;
  try { co_await RunMuonServiceFileWork(std::move(work)); }
  catch (const std::exception& failure) { error = failure.what(); }
  complete(std::move(error));
}

void InitializeMuonBuiltinSqlite(const MuonConfig& config) {
  pages = std::make_shared<MuonSqlitePages>(config.browser.profile / "muon-sqlite", "", config.sqlite_page_grants,
      [](std::function<void()> work, std::function<void(std::string)> complete) {
        cardio::fire_and_forget(RunWork(std::move(work), std::move(complete)));
      });
}

static void Dispatch(muon_completion_func completion, const char* json, const char* owner) {
  if (!pages) return muon_internal::CompleteMuonError(completion, "SQLite is unavailable");
  pages->Run(owner ? owner : "", json ? json : "", [completion](std::string result) {
    muon_internal::CompleteMuonString(completion, result);
  });
}

static void ReleaseOwner(const char* owner) {
  if (pages && owner) pages->Release(owner);
}

static void Stop(muon_plugin_stop_completion completion, void* data) {
  if (pages) pages->Stop([completion, data] { completion(data); });
  else completion(data);
}

const muon_plugin_metadata* GetMuonBuiltinSqliteMetadata() {
  static const muon_type_descriptor text{MUON_TYPE_STRING, nullptr};
  static const muon_type_descriptor arguments[] = {text, text};
  static const muon_plugin_function_metadata dispatch{
      "__open", reinterpret_cast<muon_native_function>(&Dispatch), {2, arguments, &text}, "open"};
  static const muon_plugin_function_metadata* const functions[] = {&dispatch, nullptr};
  static const muon_plugin_namespace space{"muon.sqlite", kMuonSqliteSetupScript, functions};
  static const muon_plugin_namespace* const namespaces[] = {&space, nullptr};
  static const muon_plugin_metadata metadata{namespaces, &Stop, &ReleaseOwner};
  return &metadata;
}
