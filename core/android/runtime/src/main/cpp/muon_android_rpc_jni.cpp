/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include <jni.h>
#include "sqlite/muon_sqlite_session.h"
#include "muon_android_jni_utf.h"
#include "muon_android_environment.h"

#include "muon_android_process_runtime.h"
#include "muon_android_wire.h"
#include "muon_android_files.h"
#include "muon_android_page_watches.h"
#include "muon_android_dispatcher.h"
#include "muon_cardio_post.h"
#include "plugins/muon_plugin_policy.h"
#include "rpc/muon_rpc_host.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <cstdlib>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <iterator>
#include <limits>
#include <map>
#include <memory>
#include <set>
#include <string>
#include <utility>
#include <vector>

struct MuonAndroidResolvedRoute {
  uint32_t function_id = 0;
  MuonRpcRouteKind kind = MuonRpcRouteKind::Plugin;
};

// The worker owns only the envelope and the completion source. The UI keeps
// the routing table and the generation-checked RPC completion on its Looper.
struct AndroidPageFileWork {
  MuonAndroidFileRequest request;
  std::atomic_bool progress_pending{false};
  cardio::promise_source<MuonRpcCallResult> finished;
  AndroidPageFileWork(std::string directory, std::string operation, MuonAndroidWireMessage message)
      : request(std::move(directory), std::move(operation), std::move(message)) {}
};

using AndroidFileCalls = std::map<uint32_t, std::shared_ptr<AndroidPageFileWork>>;
using AndroidDispatcherLease = std::shared_ptr<cardio::dispatcher_host_android_auto>;

struct MuonAndroidRpcHost {
  std::string files_directory;
  std::shared_ptr<MuonSqlitePages> sqlite;
  std::shared_ptr<MuonAndroidPageWatches> watches;
#if defined(MUON_ANDROID_TEST_HOST)
  uint32_t watch_request_count = 0;
#endif
  jmethodID submit_file_work = nullptr;
  std::shared_ptr<AndroidFileCalls> file_calls = std::make_shared<AndroidFileCalls>();
  JavaVM* virtual_machine = nullptr;
  jobject bridge = nullptr;
  jmethodID send_text_result = nullptr;
  jmethodID send_binary_result = nullptr;
  jmethodID schedule_delay = nullptr;
  jmethodID cancel_delay = nullptr;
  jmethodID cancel_all_delays = nullptr;
  jmethodID invoke_platform_function = nullptr;
  jmethodID cancel_platform_call = nullptr;
  jmethodID cancel_all_platform_calls = nullptr;
  jmethodID deliver_runtime_probe = nullptr;
  jmethodID settle_runtime_probe = nullptr;
  jmethodID native_host_ready = nullptr;
  jmethodID native_host_startup_failed = nullptr;
  MuonAndroidWireInbox inbox;
  MuonRpcOwner owner;
  std::shared_ptr<MuonRpcHost> host;
  std::shared_ptr<MuonPluginPolicy> internal_policy;
  bool validate_mode = false;
  bool notifications_enabled = false;
  std::vector<std::string> platform_function_paths;
  std::vector<std::string> permission_function_paths;
  std::map<std::string, std::shared_ptr<MuonPluginPolicy>> capability_policies;
  std::map<std::string, MuonAndroidResolvedRoute> routes_by_path;
  std::string renderer_metadata_json;
  std::string config_values_json;
  bool startup_failed = false;
  std::map<uint32_t, MuonRpcHostCompletion> delayed_completions;
  std::map<uint32_t, MuonRpcHostCompletion> platform_completions;
};

// The controller contains no live Android resources after the last session
// stops. Android may unload the library from a non-Looper thread, so its small
// process-lifetime allocation is intentionally reclaimed by process teardown.
static MuonAndroidProcessRuntimeController* process_runtime = nullptr;
static JavaVM* process_virtual_machine = nullptr;
static jclass process_bridge_class = nullptr;
static jmethodID defer_dispatcher_release = nullptr;
static jmethodID schedule_runtime_stop_completion = nullptr;
#if defined(MUON_TEST_BUILD)
static std::string pending_runtime_startup_fault;
#endif

static constexpr jint kPlatformResultVoid = 0;
static constexpr jint kPlatformResultString = 1;
static constexpr jint kPlatformResultBoolean = 3;
static constexpr uint8_t kBinaryFrameResult = 2;
static constexpr uint8_t kBinaryFrameRendererArgument = 3;

static const std::vector<std::string> kFilesystemFunctionPaths = {
    "muon.fs.readFile",       "muon.fs.writeFile",
    "muon.fs.readTextFile",   "muon.fs.writeTextFile",
    "muon.fs.stat",           "muon.fs.lstat",
    "muon.fs.exists",         "muon.fs.access",
    "muon.fs.readdir",        "muon.fs.mkdir",
    "muon.fs.rm",             "muon.fs.unlink",
    "muon.fs.rmdir",          "muon.fs.rename",
    "muon.fs.getCapabilities", "muon.fs.getSpace",
    "muon.fs.copyFile",       "muon.fs.appendFile",
    "muon.fs.appendTextFile", "muon.fs.truncate",
    "muon.fs.realpath",       "muon.fs.readlink",
    "muon.fs.symlink",        "muon.fs.watch",
};

static const std::vector<std::string> kDocumentFunctionPaths = {
    "muon.documents.getCapabilities",
    "muon.documents.open",
    "muon.documents.openMultiple",
    "muon.documents.openDirectory",
    "muon.documents.importFile",
    "muon.documents.exportFile",
    "muon.documents.read",
    "muon.documents.write",
    "muon.documents.copyTo",
    "muon.documents.copyFrom",
    "muon.documents.list",
    "muon.documents.release",
};

static const std::vector<std::string> kPlatformFunctionPaths = {
    "muon.sqlite.open",
    "muon.services.acquire",
    "muon.services.release",
    "muon.services.getState",
    "muon.services.setAutostart",
    "muon.services.requestHttpOrigin",
    "muon.services.getApprovedHttpOrigins",
    "muon.services.revokeHttpOrigin",
    "muon.services.watchState",
    "muon.services.rpc",
    "muon.environments.getConfigValues",
#if defined(MUON_ANDROID_TEST_HOST)
    "prototype.fail",
    "prototype.delay",
    "prototype.echoBinary",
#endif
    "muon.environments.getVariables",
    "muon.environments.getProcessId",
    "muon.environments.getRuntimeInfo",
    "muon.share.getCapabilities", "muon.share.send",
    "muon.activation.getCapabilities", "muon.activation.getPendingEvents",
    "muon.activation.watchEvents",
    "muon.activation.acknowledgeEvent",
    "muon.activation.read",
    "muon.activation.copyTo",
    "muon.activation.release",
    "muon.app.getCapabilities", "muon.app.getState", "muon.app.watchState",
    "muon.browser.reload",
    "muon.browser.toggleFullscreen",
    "muon.browser.enterFullscreen",
    "muon.browser.exitFullscreen",
    "muon.browser.zoomIn",
    "muon.browser.zoomOut",
    "muon.browser.resetZoom",
    "muon.browser.close",
    "muon.browser.getFileDragCapabilities",
    "muon.android.systemBars.configure",
    "muon.android.systemBars.getState",
    "muon.android.systemBars.getInsets",
    "muon.android.systemBars.watchInsets",
    "muon.android.settings.isAvailable",
    "muon.android.settings.open",
};

static const std::vector<std::string> kAndroidNotificationFunctionPaths = {
    "muon.android.notifications.getCapabilities",
    "muon.android.notifications.ensureChannel",
    "muon.android.notifications.getChannel",
};

static const std::vector<std::string> kNotificationFunctionPaths = {
    "muon.notifications.post",
    "muon.notifications.cancel",
    "muon.notifications.getStatus",
    "muon.notifications.getCapabilities",
    "muon.notifications.getPendingEvents",
    "muon.notifications.watchEvents",
    "muon.notifications.acknowledgeEvent",
};

static MuonAndroidRpcHost* GetAndroidRpcHost(jlong handle) {
  return reinterpret_cast<MuonAndroidRpcHost*>(
      static_cast<intptr_t>(handle));
}

static jlong GetAndroidRpcHandle(MuonAndroidRpcHost* host) {
  return static_cast<jlong>(reinterpret_cast<intptr_t>(host));
}

static JNIEnv* GetAndroidEnvironment(MuonAndroidRpcHost* state) {
  if (state == nullptr || state->virtual_machine == nullptr) {
    return nullptr;
  }
  auto* environment = static_cast<JNIEnv*>(nullptr);
  if (state->virtual_machine->GetEnv(
          reinterpret_cast<void**>(&environment), JNI_VERSION_1_6) != JNI_OK) {
    return nullptr;
  }
  return environment;
}

extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeFileWork(JNIEnv*, jclass, jlong ticket) {
  std::unique_ptr<std::function<void()>> work(reinterpret_cast<std::function<void()>*>(ticket));
  (*work)();
}

static void ScheduleFileWork(MuonAndroidRpcHost* state, std::function<void()> work) {
  auto* env = GetAndroidEnvironment(state);
  auto* ticket = new std::function<void()>(std::move(work));
  env->CallVoidMethod(state->bridge, state->submit_file_work, reinterpret_cast<jlong>(ticket));
  if (env->ExceptionCheck()) {
    env->ExceptionClear();
    delete ticket;
    throw std::runtime_error("Android file executor rejected work");
  }
}

extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeReleaseDispatcher(JNIEnv*, jclass, jlong handle) {
  delete reinterpret_cast<AndroidDispatcherLease*>(handle);
}

// A stopped document can leave one last coroutine running on this dispatcher.
static AndroidDispatcherLease RetainFileDispatcher(JNIEnv* owner_env) {
  auto lease = AcquireMuonAndroidDispatcher();
  auto* host = lease.get();
  return AndroidDispatcherLease(host, [owner_env, lease = std::move(lease)](auto*) mutable {
    if (lease.use_count() == 1) {
      auto* deferred = new AndroidDispatcherLease(std::move(lease));
      owner_env->CallStaticVoidMethod(process_bridge_class, defer_dispatcher_release, reinterpret_cast<jlong>(deferred));
    } else {
      lease.reset();
    }
  });
}

static cardio::promise<void> SubmitSqliteWork(MuonAndroidRpcHost* state, std::function<void()> work,
    std::function<void(std::string)> complete) {
  auto lease = RetainFileDispatcher(GetAndroidEnvironment(state));
  auto finished = std::make_shared<cardio::promise_source<std::string>>();
  auto result = finished->get_promise();
  try {
    ScheduleFileWork(state, [finished, work = std::move(work)] {
      try {
        work();
        finished->resolve(std::string{});
      } catch (const std::exception& error) { finished->resolve(std::string(error.what())); }
    });
  } catch (const std::exception& error) {
    complete(error.what());
    co_return;
  }
  complete(co_await result);
  lease.reset();
}

static cardio::promise<void> FinishFileWork(std::weak_ptr<AndroidFileCalls> pending,
    std::shared_ptr<AndroidPageFileWork> work, AndroidDispatcherLease dispatcher,
    MuonRpcOwner owner, uint32_t id, MuonRpcHostCompletion complete) {
  auto result = co_await work->finished.get_promise();
  if (auto calls = pending.lock()) {
    const auto found = calls->find(id);
    if (found != calls->end() && found->second == work) {
      calls->erase(found);
      result.owner = std::move(owner);
      result.call_id = id;
      complete(result);
    }
  }
  dispatcher.reset();
}

static bool SendJavaTextMessage(MuonAndroidRpcHost*, const std::string&, std::string*);

static void SubmitFileWork(MuonAndroidRpcHost* state, const MuonRpcCallRequest& request,
                           MuonAndroidWireMessage& message, MuonRpcHostCompletion completion) {
  auto* env = GetAndroidEnvironment(state);
  auto* arguments = yyjson_obj_get(yyjson_doc_get_root(message.document.get()), "arguments");
  const auto report = request.capability.function_path == "muon.fs.copyFile" &&
      yyjson_is_true(yyjson_obj_get(yyjson_arr_get_last(arguments), "progress"));
  auto work = std::make_shared<AndroidPageFileWork>(state->files_directory,
      request.capability.function_path.substr(sizeof("muon.fs.") - 1), std::move(message));
  auto& calls = *state->file_calls;
  if (const auto old = calls.find(request.call_id); old != calls.end()) old->second->request.Cancel();
  calls[request.call_id] = work;
  auto lease = RetainFileDispatcher(env);
  MuonAndroidCopyProgress progress;
  if (report) {
    progress = [state, pending = std::weak_ptr(state->file_calls), id = request.call_id,
                work, dispatcher = lease.get()](uint64_t bytes, uint64_t total) {
      // Bound the backlog even when the page dispatcher is busy. The final
      // report must be queued before the matching RPC result.
      if (bytes != total && work->progress_pending.exchange(true)) return;
      muon_internal::FireAndForgetOnDispatcher(dispatcher, [state, pending, id, work, bytes, total] {
        work->progress_pending.store(false);
        const auto current = pending.lock();
        if (!current) return;
        const auto item = current->find(id);
        if (item == current->end() || item->second != work) return;
        SendJavaTextMessage(state, "{\"version\":1,\"type\":\"progress\",\"callId\":" +
            std::to_string(id) + ",\"transferred\":\"" + std::to_string(bytes) +
            "\",\"total\":\"" + std::to_string(total) + "\"}", nullptr);
      });
    };
  }
  muon_internal::MuonCurrentDispatcherScope owner_scope(lease.get());
  cardio::fire_and_forget(FinishFileWork(state->file_calls, work, std::move(lease), request.owner,
                                         request.call_id, std::move(completion)));
  try {
    ScheduleFileWork(state, [work, progress] { work->finished.resolve(work->request.Run(progress)); });
  } catch (const std::exception& error) {
    MuonRpcCallResult failure;
    failure.error_message = error.what();
    work->finished.resolve(std::move(failure));
  }
}

static bool ScheduleRuntimeStopCompletion() {
  if (process_virtual_machine == nullptr || process_bridge_class == nullptr ||
      schedule_runtime_stop_completion == nullptr) {
    return false;
  }
  auto* environment = static_cast<JNIEnv*>(nullptr);
  if (process_virtual_machine->GetEnv(
          reinterpret_cast<void**>(&environment), JNI_VERSION_1_6) != JNI_OK) {
    return false;
  }
  environment->CallStaticVoidMethod(process_bridge_class,
                                    schedule_runtime_stop_completion);
  if (environment->ExceptionCheck()) {
    environment->ExceptionClear();
    return false;
  }
  return true;
}

static std::string GetJavaString(JNIEnv* environment, jstring value) {
  return MuonAndroidReadJavaString(environment, value);
}

static void ThrowIllegalState(JNIEnv* environment,
                              const std::string& diagnostic) {
  const auto exception_class =
      environment->FindClass("java/lang/IllegalStateException");
  if (exception_class != nullptr) {
    environment->ThrowNew(exception_class, diagnostic.c_str());
    environment->DeleteLocalRef(exception_class);
  }
}

static void AppendJsonString(const std::string& value, std::string* output) {
  output->push_back('"');
  for (const auto character : value) {
    const auto byte = static_cast<unsigned char>(character);
    switch (character) {
      case '"':
        output->append("\\\"");
        break;
      case '\\':
        output->append("\\\\");
        break;
      case '\b':
        output->append("\\b");
        break;
      case '\f':
        output->append("\\f");
        break;
      case '\n':
        output->append("\\n");
        break;
      case '\r':
        output->append("\\r");
        break;
      case '\t':
        output->append("\\t");
        break;
      default:
        if (byte < 0x20) {
          static constexpr char kHexDigits[] = "0123456789abcdef";
          output->append("\\u00");
          output->push_back(kHexDigits[(byte >> 4) & 0x0f]);
          output->push_back(kHexDigits[byte & 0x0f]);
        } else {
          output->push_back(character);
        }
        break;
    }
  }
  output->push_back('"');
}

static std::string CreateProcessDiagnosticsJson(
    const MuonAndroidProcessRuntimeDiagnostics& diagnostics) {
  auto json = std::string{"{\"runtimeState\":"};
  AppendJsonString(diagnostics.runtime_state, &json);
  json.append(",\"generation\":");
  json.append(std::to_string(diagnostics.generation));
  json.append(",\"createdDispatcherHosts\":");
  json.append(std::to_string(diagnostics.created_dispatcher_hosts));
  json.append(",\"destroyedDispatcherHosts\":");
  json.append(std::to_string(diagnostics.destroyed_dispatcher_hosts));
  json.append(",\"liveDispatcherHosts\":");
  json.append(std::to_string(diagnostics.live_dispatcher_hosts));
  json.append(",\"activeSessions\":");
  json.append(std::to_string(diagnostics.active_sessions));
  json.append(",\"runtimeFileDescriptors\":");
  json.append(std::to_string(diagnostics.runtime_file_descriptors));
  json.append(",\"leakedDispatcherFileDescriptors\":");
  json.append(
      std::to_string(diagnostics.leaked_dispatcher_file_descriptors));
  json.append(",\"outstandingProbes\":");
  json.append(std::to_string(diagnostics.outstanding_probes));
  json.append(",\"suppressedProbeResults\":");
  json.append(std::to_string(diagnostics.suppressed_probe_results));
  json.append(",\"openedLibraryHandles\":");
  json.append(std::to_string(diagnostics.opened_library_handles));
  json.append(",\"closedLibraryHandles\":");
  json.append(std::to_string(diagnostics.closed_library_handles));
  json.append(",\"liveLibraryHandles\":");
  json.append(std::to_string(diagnostics.live_library_handles));
  json.append(",\"deferredLibraryHandles\":");
  json.append(std::to_string(diagnostics.deferred_library_handles));
  json.append(",\"lastClosedLibraries\":[");
  for (auto index = size_t{0};
       index < diagnostics.last_closed_libraries.size(); ++index) {
    if (index != 0) {
      json.push_back(',');
    }
    AppendJsonString(diagnostics.last_closed_libraries[index], &json);
  }
  json.append("],\"functionOwnerSources\":");
  json.append(std::to_string(diagnostics.function_owner_sources));
  json.append(",\"functionGlobalSources\":");
  json.append(std::to_string(diagnostics.function_global_sources));
  json.append(",\"functionGlobalBorrows\":");
  json.append(std::to_string(diagnostics.function_global_borrows));
  json.append(",\"functionGlobalProxies\":");
  json.append(std::to_string(diagnostics.function_global_proxies));
  json.append(",\"functionGlobalProxyLeases\":");
  json.append(std::to_string(diagnostics.function_global_proxy_leases));
  json.append(",\"pendingRendererFunctionCalls\":");
  json.append(std::to_string(diagnostics.pending_renderer_function_calls));
  json.append(",\"trafficTasksPending\":");
  json.append(diagnostics.traffic_tasks_pending ? "true" : "false");
  json.append(",\"ffiClosuresEnabled\":");
  json.append(diagnostics.ffi_closures_enabled ? "true" : "false");
  json.append(",\"ffiClosureAlloc\":");
  json.append(std::to_string(diagnostics.ffi_closure_alloc));
  json.append(",\"ffiClosureFree\":");
  json.append(std::to_string(diagnostics.ffi_closure_free));
  json.append(",\"ffiClosureLive\":");
  json.append(std::to_string(diagnostics.ffi_closure_live));
  json.append(",\"ffiClosureHighWater\":");
  json.append(std::to_string(diagnostics.ffi_closure_high_water));
  json.append(",\"closureExecutable\":");
  json.append(diagnostics.closure_executable ? "true" : "false");
  json.append(",\"closureWritable\":");
  json.append(diagnostics.closure_writable ? "true" : "false");
  json.append(",\"closureMappingPermissions\":");
  AppendJsonString(diagnostics.closure_mapping_permissions, &json);
  json.append(",\"ownerThread\":");
  json.append(diagnostics.owner_thread ? "true" : "false");
  json.push_back('}');
  return json;
}

template <typename Number>
static void AppendJsonFloatingPoint(Number value, std::string* output) {
  auto buffer = std::array<char, 64>{};
  const auto encoded = std::to_chars(
      buffer.data(), buffer.data() + buffer.size(), value,
      std::chars_format::general, std::numeric_limits<Number>::max_digits10);
  if (encoded.ec == std::errc()) {
    output->append(buffer.data(), encoded.ptr);
  } else {
    output->append("0");
  }
}

static void AppendTypeMetadataJson(const MuonTypeMetadata& type,
                                   std::string* output) {
  output->append("{\"type\":");
  AppendJsonString(GetMuonValueTypeName(type.type), output);
  if (type.type == MUON_TYPE_FUNCTION) {
    output->append(",\"args\":[");
    for (auto index = size_t{0}; index < type.function_arg_types.size();
         ++index) {
      if (index != 0) {
        output->push_back(',');
      }
      AppendTypeMetadataJson(type.function_arg_types[index], output);
    }
    output->append("],\"returnType\":");
    if (type.function_return_type.size() == 1) {
      AppendTypeMetadataJson(type.function_return_type[0], output);
    } else {
      output->append("null");
    }
  }
  output->push_back('}');
}

static bool AppendFunctionReferenceJson(
    const MuonRpcFunctionReference& function,
    const MuonRpcOwner& owner,
    std::string* output) {
  if (output == nullptr || function.type.type != MUON_TYPE_FUNCTION) {
    return false;
  }
  output->append("{\"type\":\"function\",\"kind\":");
  if (function.kind == MuonRpcFunctionKind::RendererSource) {
    if (function.renderer_context_id != owner.context_id ||
        function.function_id <= 0) {
      return false;
    }
    output->append("\"renderer-source\",\"rendererContextId\":");
    output->append(std::to_string(owner.browser_id));
    output->append(",\"functionId\":");
    output->append(std::to_string(function.function_id));
  } else {
    if (function.proxy_id == 0 || function.lease_token.empty()) {
      return false;
    }
    output->append("\"plugin-proxy\",\"proxyId\":");
    output->append(std::to_string(function.proxy_id));
    output->append(",\"leaseToken\":");
    AppendJsonString(function.lease_token, output);
  }
  output->push_back('}');
  return true;
}

static std::string CreateRendererMetadataJson(
    const MuonAndroidPluginCatalog& catalog,
    int webview_id,
    const std::shared_ptr<MuonPluginPolicy>& internal_policy,
    bool validate_mode,
    const std::vector<std::string>& platform_function_paths) {
  auto output = std::string{"{\"version\":1,\"contextId\":"};
  output.append(std::to_string(webview_id));
  output.append(",\"mode\":");
  AppendJsonString(validate_mode ? "validate" : "simple", &output);
  output.append(",\"builtinFunctions\":[");
  auto builtin_paths = platform_function_paths;
  builtin_paths.insert(builtin_paths.end(), kFilesystemFunctionPaths.begin(),
                       kFilesystemFunctionPaths.end());
  auto first = true;
  for (const auto& path : builtin_paths) {
    if (!internal_policy->IsAllowedFunctionPath(path)) {
      continue;
    }
    if (!first) {
      output.push_back(',');
    }
    first = false;
    AppendJsonString(path, &output);
  }
  output.append("],\"namespaces\":[");
  for (auto namespace_index = size_t{0};
       namespace_index < catalog.namespaces.size(); ++namespace_index) {
    if (namespace_index != 0) {
      output.push_back(',');
    }
    const auto& plugin_namespace = catalog.namespaces[namespace_index];
    output.append("{\"namespace\":");
    AppendJsonString(plugin_namespace.plugin_namespace, &output);
    output.append(",\"setupScript\":");
    AppendJsonString(plugin_namespace.setup_script, &output);
    output.append(",\"allowedFunctions\":[");
    for (auto function_index = size_t{0};
         function_index < plugin_namespace.allowed_function_names.size();
         ++function_index) {
      if (function_index != 0) {
        output.push_back(',');
      }
      AppendJsonString(
          plugin_namespace.allowed_function_names[function_index], &output);
    }
    output.append("]}");
  }
  output.append("],\"functions\":[");
  for (auto function_index = size_t{0};
       function_index < catalog.functions.size(); ++function_index) {
    if (function_index != 0) {
      output.push_back(',');
    }
    const auto& function = catalog.functions[function_index];
    const auto path = CreateMuonFunctionPublicPath(function);
    output.append("{\"id\":");
    output.append(std::to_string(function.id));
    output.append(",\"namespace\":");
    AppendJsonString(function.plugin_namespace, &output);
    output.append(",\"name\":");
    AppendJsonString(function.js_name, &output);
    output.append(",\"publicName\":");
    AppendJsonString(function.public_name.empty() ? function.js_name
                                                   : function.public_name,
                     &output);
    output.append(",\"capabilityId\":");
    const auto capability =
        catalog.capability_ids_by_function_path.find(path);
    AppendJsonString(
        capability == catalog.capability_ids_by_function_path.end()
            ? std::string{}
            : capability->second,
        &output);
    output.append(",\"args\":[");
    for (auto argument_index = size_t{0};
         argument_index < function.arg_types.size(); ++argument_index) {
      if (argument_index != 0) {
        output.push_back(',');
      }
      AppendTypeMetadataJson(function.arg_types[argument_index], &output);
    }
    output.append("],\"returnType\":");
    AppendTypeMetadataJson(function.return_type, &output);
    output.push_back('}');
  }
  output.append("]}");
  return output;
}

static void SendTextResult(MuonAndroidRpcHost* state,
                           const MuonRpcCallResult& result) {
  auto* environment = GetAndroidEnvironment(state);
  if (environment == nullptr || state->bridge == nullptr) {
    return;
  }
  auto message = std::string{"{\"version\":1,\"type\":\"result\",\"callId\":"};
  message.append(std::to_string(result.call_id));
  auto success = result.success;
  auto error_message = result.error_message;
  if (success &&
      ((result.value.type.type == MUON_TYPE_F32 &&
        !std::isfinite(result.value.f32_value)) ||
       (result.value.type.type == MUON_TYPE_F64 &&
        !std::isfinite(result.value.f64_value)))) {
    success = false;
    error_message = "Cannot encode a non-finite plugin result";
  }
  if (success &&
      result.value.type.type == MUON_TYPE_BUFFER_VIEW) {
    success = false;
    error_message = "Unsupported Android plugin result type";
  }
  if (success && result.value.type.type == MUON_TYPE_FUNCTION &&
      !result.value.is_null &&
      (result.value.function.kind == MuonRpcFunctionKind::RendererSource
           ? result.value.function.renderer_context_id != result.owner.context_id ||
                 result.value.function.function_id <= 0
           : result.value.function.proxy_id == 0 ||
                 result.value.function.lease_token.empty())) {
    success = false;
    error_message = "Invalid Android plugin function result";
  }
  if (!success) {
    message.append(",\"success\":false,\"error\":");
    AppendJsonString(error_message, &message);
    message.push_back('}');
  } else {
    message.append(",\"success\":true,\"valueType\":");
    AppendJsonString(GetMuonValueTypeName(result.value.type.type), &message);
    message.append(",\"value\":");
    switch (result.value.type.type) {
      case MUON_TYPE_VOID:
        message.append("null");
        break;
      case MUON_TYPE_BOOL:
        message.append(result.value.bool_value ? "true" : "false");
        break;
      case MUON_TYPE_I8:
        message.append(std::to_string(result.value.i8_value));
        break;
      case MUON_TYPE_U8:
        message.append(std::to_string(result.value.u8_value));
        break;
      case MUON_TYPE_I16:
        message.append(std::to_string(result.value.i16_value));
        break;
      case MUON_TYPE_U16:
        message.append(std::to_string(result.value.u16_value));
        break;
      case MUON_TYPE_I32:
        message.append(std::to_string(result.value.i32_value));
        break;
      case MUON_TYPE_U32:
        message.append(std::to_string(result.value.u32_value));
        break;
      case MUON_TYPE_I64:
        AppendJsonString(std::to_string(result.value.i64_value), &message);
        break;
      case MUON_TYPE_U64:
        AppendJsonString(std::to_string(result.value.u64_value), &message);
        break;
      case MUON_TYPE_F32:
        AppendJsonFloatingPoint(result.value.f32_value, &message);
        break;
      case MUON_TYPE_F64:
        AppendJsonFloatingPoint(result.value.f64_value, &message);
        break;
      case MUON_TYPE_POINTER:
        message.append(std::to_string(result.value.pointer_value));
        break;
      case MUON_TYPE_STRING:
        if (result.value.is_null) {
          message.append("null");
        } else {
          AppendJsonString(result.value.string_value, &message);
        }
        break;
      case MUON_TYPE_FUNCTION:
        if (result.value.is_null) {
          message.append("null");
        } else if (!AppendFunctionReferenceJson(
                       result.value.function, result.owner, &message)) {
          message.append("null");
        }
        break;
      default:
        message.append("null");
        break;
    }
    message.push_back('}');
  }

  const auto java_message = MuonAndroidNewJavaString(environment, message.c_str());
  if (java_message == nullptr) {
    return;
  }
  environment->CallVoidMethod(state->bridge, state->send_text_result,
                              java_message);
  environment->DeleteLocalRef(java_message);
}

static void WriteBigEndianUint32(uint32_t value,
                                 size_t offset,
                                 std::vector<uint8_t>* bytes) {
  (*bytes)[offset] = static_cast<uint8_t>((value >> 24) & 0xff);
  (*bytes)[offset + 1] = static_cast<uint8_t>((value >> 16) & 0xff);
  (*bytes)[offset + 2] = static_cast<uint8_t>((value >> 8) & 0xff);
  (*bytes)[offset + 3] = static_cast<uint8_t>(value & 0xff);
}

static bool SendJavaTextMessage(MuonAndroidRpcHost* state,
                                const std::string& message,
                                std::string* error_message) {
  auto* environment = GetAndroidEnvironment(state);
  if (environment == nullptr || state == nullptr || state->bridge == nullptr ||
      state->send_text_result == nullptr) {
    if (error_message != nullptr) {
      *error_message = "Android WebView text transport is unavailable";
    }
    return false;
  }
  const auto java_message = MuonAndroidNewJavaString(environment, message.c_str());
  if (java_message == nullptr) {
    if (environment->ExceptionCheck()) {
      environment->ExceptionClear();
    }
    if (error_message != nullptr) {
      *error_message = "Could not encode an Android WebView message";
    }
    return false;
  }
  environment->CallVoidMethod(state->bridge, state->send_text_result,
                              java_message);
  environment->DeleteLocalRef(java_message);
  if (environment->ExceptionCheck()) {
    environment->ExceptionClear();
    if (error_message != nullptr) {
      *error_message = "Could not send an Android WebView message";
    }
    return false;
  }
  return true;
}

static bool SendJavaBinaryMessage(MuonAndroidRpcHost* state,
                                  uint8_t frame_kind,
                                  uint32_t call_id,
                                  uint32_t attachment,
                                  const MuonRpcBinary& binary,
                                  std::string* error_message) {
  auto* environment = GetAndroidEnvironment(state);
  if (environment == nullptr || state == nullptr || state->bridge == nullptr ||
      state->send_binary_result == nullptr || !IsValidMuonRpcBinary(binary) ||
      binary.size >
          static_cast<size_t>(std::numeric_limits<jsize>::max()) -
              kMuonAndroidWireHeaderSize) {
    if (error_message != nullptr) {
      *error_message = "Android WebView binary transport is unavailable";
    }
    return false;
  }
  auto frame = std::vector<uint8_t>(kMuonAndroidWireHeaderSize + binary.size);
  frame[0] = 'M';
  frame[1] = 'R';
  frame[2] = 'P';
  frame[3] = 'C';
  frame[4] = 1;
  frame[5] = frame_kind;
  WriteBigEndianUint32(call_id, 8, &frame);
  WriteBigEndianUint32(attachment, 12, &frame);
  if (binary.size != 0) {
    std::memcpy(frame.data() + kMuonAndroidWireHeaderSize,
                GetMuonRpcBinaryData(binary), binary.size);
  }
  const auto java_frame =
      environment->NewByteArray(static_cast<jsize>(frame.size()));
  if (java_frame == nullptr) {
    if (environment->ExceptionCheck()) {
      environment->ExceptionClear();
    }
    if (error_message != nullptr) {
      *error_message = "Could not encode an Android WebView binary message";
    }
    return false;
  }
  environment->SetByteArrayRegion(
      java_frame, 0, static_cast<jsize>(frame.size()),
      reinterpret_cast<const jbyte*>(frame.data()));
  environment->CallVoidMethod(state->bridge, state->send_binary_result,
                              java_frame);
  environment->DeleteLocalRef(java_frame);
  if (environment->ExceptionCheck()) {
    environment->ExceptionClear();
    if (error_message != nullptr) {
      *error_message = "Could not send an Android WebView binary message";
    }
    return false;
  }
  return true;
}

static void SendBinaryResult(MuonAndroidRpcHost* state,
                             const MuonRpcCallResult& result) {
  auto error_message = std::string{};
  (void)SendJavaBinaryMessage(
      state, kBinaryFrameResult, result.call_id, 0, result.value.binary,
      &error_message);
}

static void SendResult(MuonAndroidRpcHost* state,
                       const MuonRpcCallResult& result) {
  if (result.success && result.value.type.type == MUON_TYPE_BUFFER_VIEW) {
    SendBinaryResult(state, result);
  } else {
    SendTextResult(state, result);
  }
}

static bool AppendRpcValueJson(
    const MuonRpcValue& value,
    const MuonRpcOwner& owner,
    std::vector<MuonRpcBinary>* binary_attachments,
    std::string* output,
    std::string* error_message) {
  if (binary_attachments == nullptr || output == nullptr ||
      error_message == nullptr) {
    return false;
  }
  switch (value.type.type) {
    case MUON_TYPE_VOID:
      output->append("null");
      return true;
    case MUON_TYPE_BOOL:
      output->append(value.bool_value ? "true" : "false");
      return true;
    case MUON_TYPE_I8:
      output->append(std::to_string(value.i8_value));
      return true;
    case MUON_TYPE_U8:
      output->append(std::to_string(value.u8_value));
      return true;
    case MUON_TYPE_I16:
      output->append(std::to_string(value.i16_value));
      return true;
    case MUON_TYPE_U16:
      output->append(std::to_string(value.u16_value));
      return true;
    case MUON_TYPE_I32:
      output->append(std::to_string(value.i32_value));
      return true;
    case MUON_TYPE_U32:
      output->append(std::to_string(value.u32_value));
      return true;
    case MUON_TYPE_I64:
      AppendJsonString(std::to_string(value.i64_value), output);
      return true;
    case MUON_TYPE_U64:
      AppendJsonString(std::to_string(value.u64_value), output);
      return true;
    case MUON_TYPE_F32:
      if (!std::isfinite(value.f32_value)) {
        *error_message = "Cannot encode a non-finite renderer f32 argument";
        return false;
      }
      AppendJsonFloatingPoint(value.f32_value, output);
      return true;
    case MUON_TYPE_F64:
      if (!std::isfinite(value.f64_value)) {
        *error_message = "Cannot encode a non-finite renderer f64 argument";
        return false;
      }
      AppendJsonFloatingPoint(value.f64_value, output);
      return true;
    case MUON_TYPE_POINTER:
      output->append(std::to_string(value.pointer_value));
      return true;
    case MUON_TYPE_STRING:
      if (value.is_null) {
        output->append("null");
      } else {
        AppendJsonString(value.string_value, output);
      }
      return true;
    case MUON_TYPE_FUNCTION:
      if (value.is_null) {
        output->append("null");
        return true;
      }
      if (!AppendFunctionReferenceJson(value.function, owner, output)) {
        *error_message = "Cannot encode an invalid renderer function argument";
        return false;
      }
      return true;
    case MUON_TYPE_BUFFER_VIEW: {
      if (!IsValidMuonRpcBinary(value.binary) ||
          binary_attachments->size() >
              static_cast<size_t>(std::numeric_limits<uint32_t>::max())) {
        *error_message = "Cannot encode an invalid renderer buffer argument";
        return false;
      }
      output->append("{\"type\":\"binary\",\"attachment\":");
      output->append(std::to_string(binary_attachments->size()));
      output->append(",\"byteLength\":");
      output->append(std::to_string(value.binary.size));
      output->push_back('}');
      binary_attachments->push_back(value.binary);
      return true;
    }
    default:
      *error_message = "Unsupported renderer function argument type";
      return false;
  }
}

static bool SendRuntimeMessage(MuonAndroidRpcHost* state,
                               const MuonRpcMessage& message,
                               std::string* error_message) {
  if (state == nullptr || error_message == nullptr) {
    return false;
  }
  error_message->clear();
  if (const auto* call =
          std::get_if<MuonRpcRendererFunctionCall>(&message)) {
    auto output = std::string{
        "{\"version\":1,\"type\":\"renderer-function-call\",\"callId\":"};
    output.append(std::to_string(call->call_id));
    output.append(",\"functionId\":");
    output.append(std::to_string(call->function_id));
    output.append(",\"expectsResult\":");
    output.append(call->expects_result ? "true" : "false");
    output.append(",\"functionType\":");
    AppendTypeMetadataJson(call->function_type, &output);
    output.append(",\"arguments\":[");
    auto binary_attachments = std::vector<MuonRpcBinary>{};
    for (auto index = size_t{0}; index < call->arguments.size(); ++index) {
      if (index != 0) {
        output.push_back(',');
      }
      if (!AppendRpcValueJson(call->arguments[index], call->owner,
                              &binary_attachments, &output, error_message)) {
        return false;
      }
    }
    output.append("]}");
    if (!SendJavaTextMessage(state, output, error_message)) {
      return false;
    }
    for (auto index = size_t{0}; index < binary_attachments.size(); ++index) {
      if (!SendJavaBinaryMessage(
              state, kBinaryFrameRendererArgument, call->call_id,
              static_cast<uint32_t>(index), binary_attachments[index],
              error_message)) {
        return false;
      }
    }
    return true;
  }
  if (const auto* lease =
          std::get_if<MuonRpcRendererFunctionLease>(&message)) {
    auto output = std::string{
        "{\"version\":1,\"type\":\"renderer-function-lease\",\"functionId\":"};
    output.append(std::to_string(lease->function_id));
    output.append(",\"leaseToken\":");
    AppendJsonString(lease->lease_token, &output);
    output.append(",\"acquire\":");
    output.append(lease->acquire ? "true" : "false");
    output.push_back('}');
    return SendJavaTextMessage(state, output, error_message);
  }
  if (const auto* consumed =
          std::get_if<MuonRpcRendererFunctionResultConsumed>(&message)) {
    auto output = std::string{
        "{\"version\":1,\"type\":\"renderer-function-result-consumed\",\"callId\":"};
    output.append(std::to_string(consumed->call_id));
    output.push_back('}');
    return SendJavaTextMessage(state, output, error_message);
  }
  *error_message = "Unsupported Android runtime message";
  return false;
}

static void DeliverRuntimeProbe(MuonAndroidRpcHost* state, uint32_t mask) {
  auto* environment = GetAndroidEnvironment(state);
  if (environment == nullptr || state->bridge == nullptr ||
      state->deliver_runtime_probe == nullptr) {
    return;
  }
  environment->CallVoidMethod(state->bridge, state->deliver_runtime_probe,
                              static_cast<jint>(mask));
  if (environment->ExceptionCheck()) {
    environment->ExceptionClear();
  }
}

static void SettleRuntimeProbe(MuonAndroidRpcHost* state, bool delivered) {
  auto* environment = GetAndroidEnvironment(state);
  if (environment == nullptr || state->bridge == nullptr ||
      state->settle_runtime_probe == nullptr) {
    return;
  }
  environment->CallVoidMethod(
      state->bridge, state->settle_runtime_probe,
      delivered ? static_cast<jboolean>(JNI_TRUE)
                : static_cast<jboolean>(JNI_FALSE));
  if (environment->ExceptionCheck()) {
    environment->ExceptionClear();
  }
}

static void CompleteWithFailure(const MuonRpcCallRequest& request,
                                const std::string& diagnostic,
                                MuonRpcHostCompletion completion) {
  MuonRpcCallResult result;
  result.owner = request.owner;
  result.call_id = request.call_id;
  result.success = false;
  result.error_message = diagnostic;
  completion(result);
}

static void CompleteRetainedPlatformFailure(
    MuonAndroidRpcHost* state,
    const MuonRpcCallRequest& request,
    const std::string& diagnostic) {
  const auto iterator = state->platform_completions.find(request.call_id);
  if (iterator == state->platform_completions.end()) {
    return;
  }
  auto completion = std::move(iterator->second);
  state->platform_completions.erase(iterator);
  CompleteWithFailure(request, diagnostic, std::move(completion));
}

static void InvokePlatformFunction(MuonAndroidRpcHost* state,
                                   const MuonRpcCallRequest& request,
                                   MuonRpcHostCompletion completion) {
  if (TryCompleteMuonAndroidEnvironmentCall(request, state->config_values_json, completion)) return;
  auto* environment = GetAndroidEnvironment(state);
#if defined(MUON_ANDROID_TEST_HOST)
  if (request.capability.function_path == "prototype.fail") {
    CompleteWithFailure(request, "prototype failure", std::move(completion));
    return;
  }
  if (request.capability.function_path == "prototype.delay") {
    state->delayed_completions.emplace(request.call_id,
                                       std::move(completion));
    if (environment != nullptr) {
      environment->CallVoidMethod(
          state->bridge, state->schedule_delay,
          static_cast<jint>(request.call_id));
    }
    return;
  }
  if (request.capability.function_path == "prototype.echoBinary") {
    if (request.arguments.size() != 2 ||
        request.arguments[1].type.type != MUON_TYPE_BUFFER_VIEW ||
        !IsValidMuonRpcBinary(request.arguments[1].binary)) {
      CompleteWithFailure(request, "prototype binary argument is invalid",
                          std::move(completion));
      return;
    }
    MuonRpcCallResult result;
    result.owner = request.owner;
    result.call_id = request.call_id;
    result.success = true;
    result.value = request.arguments[1];
    completion(result);
    return;
  }

#endif
  if (environment == nullptr || state->bridge == nullptr ||
      request.arguments.empty() ||
      request.arguments[0].type.type != MUON_TYPE_STRING ||
      state->invoke_platform_function == nullptr) {
    CompleteWithFailure(request, "Android platform service is unavailable",
                        std::move(completion));
    return;
  }
  if (request.arguments.size() != 1) {
    CompleteWithFailure(request, "Android platform function does not accept binary arguments", std::move(completion));
    return;
  }
  if (state->platform_completions.find(request.call_id) !=
      state->platform_completions.end()) {
    CompleteWithFailure(request, "Duplicate Android platform call",
                        std::move(completion));
    return;
  }
  state->platform_completions.emplace(request.call_id,
                                      std::move(completion));

  const auto function_path =
      MuonAndroidNewJavaString(environment, request.capability.function_path.c_str());
  const auto arguments_json = MuonAndroidNewJavaString(environment,
      request.arguments[0].string_value.c_str());
  if (function_path == nullptr || arguments_json == nullptr) {
    if (function_path != nullptr) {
      environment->DeleteLocalRef(function_path);
    }
    if (arguments_json != nullptr) {
      environment->DeleteLocalRef(arguments_json);
    }
    if (environment->ExceptionCheck()) {
      environment->ExceptionClear();
    }
    CompleteRetainedPlatformFailure(
        state, request, "Could not create Android platform arguments");
    return;
  }

  environment->CallVoidMethod(
      state->bridge, state->invoke_platform_function,
      static_cast<jint>(request.call_id), function_path, arguments_json);
  environment->DeleteLocalRef(function_path);
  environment->DeleteLocalRef(arguments_json);
  if (environment->ExceptionCheck()) {
    environment->ExceptionClear();
    CompleteRetainedPlatformFailure(
        state, request, "Android platform function invocation failed");
  }
}

static void CancelPlatformCall(MuonAndroidRpcHost* state,
                               const MuonRpcCallCancel& cancel) {
  auto* environment = GetAndroidEnvironment(state);
  CancelMuonAndroidPageWatch(state->watches, cancel.call_id);
  auto file = state->file_calls->extract(cancel.call_id);
  if (file) file.mapped()->request.Cancel();
  const auto delayed = state->delayed_completions.erase(cancel.call_id) != 0;
  const auto platform = state->platform_completions.erase(cancel.call_id) != 0;
  if (environment != nullptr && delayed) {
    environment->CallVoidMethod(state->bridge, state->cancel_delay,
                                static_cast<jint>(cancel.call_id));
  }
  if (environment != nullptr && platform) {
    environment->CallVoidMethod(
        state->bridge, state->cancel_platform_call,
        static_cast<jint>(cancel.call_id));
  }
}

static void ReleasePlatformContext(MuonAndroidRpcHost* state) {
  auto* environment = GetAndroidEnvironment(state);
  CloseMuonAndroidPageWatches(std::exchange(state->watches, {}));
  for (const auto& entry : *state->file_calls) entry.second->request.Cancel();
  state->file_calls->clear();
  state->delayed_completions.clear();
  state->platform_completions.clear();
  if (environment != nullptr) {
    environment->CallVoidMethod(state->bridge, state->cancel_all_delays);
    environment->CallVoidMethod(state->bridge,
                                state->cancel_all_platform_calls);
  }
}

static bool ResolveFunctionRoute(const MuonAndroidRpcHost* state,
                                 const std::string& function_path,
                                 MuonAndroidResolvedRoute* route) {
  if (state == nullptr || route == nullptr) {
    return false;
  }
  const auto iterator = state->routes_by_path.find(function_path);
  if (iterator == state->routes_by_path.end()) {
    return false;
  }
  *route = iterator->second;
  return true;
}

static bool CreateBuiltinPolicy(
    const MuonAndroidRpcHost* state,
    const std::vector<std::string>& paths,
    std::shared_ptr<MuonPluginPolicy>* policy,
    std::string* error_message) {
  auto allowed = std::vector<std::string>{};
  for (const auto& path : paths) {
    if (state->internal_policy->IsAllowedFunctionPath(path)) {
      allowed.push_back(path);
    }
  }
  return CreateMuonPluginPolicy(allowed, policy, error_message);
}

static bool InitializeHost(MuonAndroidRpcHost* state,
                           std::string* error_message) {
  if (state == nullptr || error_message == nullptr ||
      process_runtime == nullptr) {
    return false;
  }
  auto plugin_catalog = MuonAndroidPluginCatalog{};
  if (!process_runtime->GetPluginCatalog(&plugin_catalog, error_message)) {
    return false;
  }
  auto environment_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(
          state,
          {"muon.environments.getVariables",
           "muon.environments.getConfigValues",
           "muon.environments.getProcessId",
           "muon.environments.getRuntimeInfo"},
          &environment_policy, error_message)) {
    return false;
  }
  auto filesystem_policy = std::shared_ptr<MuonPluginPolicy>{};
  auto document_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(state, kDocumentFunctionPaths, &document_policy, error_message)) return false;
  if (!CreateBuiltinPolicy(state, kFilesystemFunctionPaths, &filesystem_policy,
                           error_message)) {
    return false;
  }
  auto sqlite_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(state, {"muon.sqlite.open"}, &sqlite_policy, error_message)) return false;
  auto service_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(state,
      {"muon.services.acquire", "muon.services.release", "muon.services.getState",
       "muon.services.setAutostart", "muon.services.requestHttpOrigin", "muon.services.getApprovedHttpOrigins",
       "muon.services.revokeHttpOrigin", "muon.services.watchState", "muon.services.rpc"},
      &service_policy, error_message)) {
    return false;
  }
  auto share_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(state, {"muon.share.getCapabilities", "muon.share.send"},
      &share_policy, error_message)) return false;
  auto activation_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(state, {"muon.activation.getCapabilities",
      "muon.activation.getPendingEvents",
      "muon.activation.watchEvents",
      "muon.activation.acknowledgeEvent",
      "muon.activation.read",
      "muon.activation.copyTo",
      "muon.activation.release"},
      &activation_policy, error_message)) return false;
  auto app_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(state, {"muon.app.getCapabilities", "muon.app.getState",
                                   "muon.app.watchState"}, &app_policy, error_message)) return false;
  auto browser_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(
          state,
          {"muon.browser.reload", "muon.browser.toggleFullscreen",
           "muon.browser.enterFullscreen", "muon.browser.exitFullscreen",
           "muon.browser.zoomIn", "muon.browser.zoomOut",
           "muon.browser.resetZoom", "muon.browser.close", "muon.browser.getFileDragCapabilities"},
          &browser_policy, error_message)) {
    return false;
  }
  auto system_bars_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(
          state,
          {"muon.android.systemBars.configure", "muon.android.systemBars.getState",
           "muon.android.systemBars.getInsets", "muon.android.systemBars.watchInsets"},
          &system_bars_policy, error_message)) {
    return false;
  }
  auto settings_policy = std::shared_ptr<MuonPluginPolicy>{};
  auto permissions_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateBuiltinPolicy(state, state->permission_function_paths,
                           &permissions_policy, error_message)) {
    return false;
  }
  if (!CreateBuiltinPolicy(state,
                          {"muon.android.settings.isAvailable", "muon.android.settings.open"},
                          &settings_policy, error_message)) {
    return false;
  }
  auto common_notification_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (state->notifications_enabled &&
      !CreateBuiltinPolicy(state, kNotificationFunctionPaths,
                           &common_notification_policy, error_message)) {
    return false;
  }
  auto notification_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (state->notifications_enabled &&
      !CreateBuiltinPolicy(state, kAndroidNotificationFunctionPaths,
                           &notification_policy, error_message)) {
    return false;
  }
#if defined(MUON_ANDROID_TEST_HOST)
  auto prototype_policy = std::shared_ptr<MuonPluginPolicy>{};
  if (!CreateMuonPluginPolicy({"prototype.*"}, &prototype_policy,
                              error_message)) {
    return false;
  }

#endif
  state->routes_by_path.clear();
  auto routes = std::vector<MuonRpcFunctionRoute>{};
  routes.reserve(plugin_catalog.functions.size() +
                 state->platform_function_paths.size() +
                 kFilesystemFunctionPaths.size());
  auto used_function_ids = std::set<uint32_t>{};
  auto maximum_plugin_function_id = uint32_t{0};
  for (const auto& function : plugin_catalog.functions) {
    const auto path = CreateMuonFunctionPublicPath(function);
    if (path.empty() || !used_function_ids.insert(function.id).second ||
        !state->routes_by_path
             .emplace(path, MuonAndroidResolvedRoute{
                                function.id, MuonRpcRouteKind::Plugin})
             .second) {
      *error_message = "Invalid Android plugin route: " + path;
      return false;
    }
    routes.push_back(
        {function.id, path, MuonRpcRouteKind::Plugin});
    maximum_plugin_function_id =
        std::max(maximum_plugin_function_id, function.id);
  }

  auto platform_paths = state->platform_function_paths;
  platform_paths.insert(platform_paths.end(), kFilesystemFunctionPaths.begin(),
                        kFilesystemFunctionPaths.end());
  auto next_platform_function_id =
      static_cast<uint64_t>(maximum_plugin_function_id) + 1;
  for (const auto& path : platform_paths) {
    // External simple-mode capabilities must not enable denied builtins.
    // Prototype-only routes use their separate test policy below.
    if (path.rfind("muon.", 0) == 0 &&
        !state->internal_policy->IsAllowedFunctionPath(path)) {
      continue;
    }
    if (next_platform_function_id >
        std::numeric_limits<uint32_t>::max()) {
      *error_message = "Android RPC function id space is exhausted";
      return false;
    }
    const auto function_id =
        static_cast<uint32_t>(next_platform_function_id);
    next_platform_function_id += 1;
    if (!used_function_ids.insert(function_id).second ||
        !state->routes_by_path
             .emplace(path, MuonAndroidResolvedRoute{
                                function_id, MuonRpcRouteKind::Platform})
             .second) {
      *error_message = "Duplicate Android RPC function route: " + path;
      return false;
    }
    routes.push_back(
        {function_id, path, MuonRpcRouteKind::Platform});
  }

  auto policies = state->validate_mode ? state->capability_policies
                                       : plugin_catalog.capability_policies;
  const auto add_policy = [&policies, error_message](
                              const std::string& id,
                              std::shared_ptr<MuonPluginPolicy> policy) {
    if (!policies.emplace(id, std::move(policy)).second) {
      *error_message = "Duplicate Android RPC capability id: " + id;
      return false;
    }
    return true;
  };
  if (!state->validate_mode &&
      (!add_policy("environment-capability", environment_policy) ||
      !add_policy("documents-capability", document_policy) ||
      !add_policy("sqlite-capability", sqlite_policy) ||
      !add_policy("services-capability", service_policy) ||
      !add_policy("share-capability", share_policy) ||
      !add_policy("activation-capability", activation_policy) ||
      !add_policy("app-capability", app_policy) ||
      !add_policy("browser-capability", browser_policy) ||
      !add_policy("system-bars-capability", system_bars_policy) ||
      !add_policy("settings-capability", settings_policy) ||
      !add_policy("permissions-capability", permissions_policy) ||
      (state->notifications_enabled &&
       (!add_policy("android-notifications-capability", notification_policy) ||
        !add_policy("notifications-capability", common_notification_policy))) ||
      !add_policy("fs-capability", filesystem_policy))) {
    return false;
  }
#if defined(MUON_ANDROID_TEST_HOST)
  if (!state->validate_mode && !add_policy("prototype-capability", prototype_policy)) {
    return false;
  }
#endif
  MuonRpcHostServices services;
  services.invoke_plugin =
      [](const MuonRpcCallRequest& request, MuonRpcHostCompletion completion) {
        if (process_runtime == nullptr) {
          CompleteWithFailure(request,
                              "Android native plugin runtime is unavailable",
                              std::move(completion));
          return;
        }
        process_runtime->Invoke(request, std::move(completion));
      };
  services.invoke_platform =
      [state](const MuonRpcCallRequest& request,
              MuonRpcHostCompletion completion) {
        InvokePlatformFunction(state, request, std::move(completion));
      };
  services.cancel_call = [state](const MuonRpcCallCancel& cancel) {
    CancelPlatformCall(state, cancel);
  };
  services.release_plugin_proxy = [](const MuonRpcPluginProxyRelease& release) {
    if (process_runtime != nullptr) {
      process_runtime->ReleasePluginFunctionProxy(release);
    }
  };
  services.release_context = [state](const MuonRpcContextReleased& release) {
    state->sqlite->Release(CreateMuonRpcOwnerKey(release.owner));
    ReleasePlatformContext(state);
    if (process_runtime != nullptr) {
      process_runtime->ReleaseSessionContext(release.owner);
    }
  };
  services.send_result = [state](const MuonRpcCallResult& result) {
    SendResult(state, result);
  };
  if (!CreateMuonRpcHost(MuonRpcHostMode::Validate, routes, policies,
                         std::move(services), &state->host, error_message)) {
    return false;
  }
  state->renderer_metadata_json =
      CreateRendererMetadataJson(plugin_catalog, state->owner.browser_id,
                                 state->internal_policy, state->validate_mode,
                                 state->platform_function_paths);
  return true;
}

static void NotifyAndroidRpcHostStartupFailure(
    MuonAndroidRpcHost* state,
    const std::string& diagnostic) {
  if (state == nullptr || state->startup_failed || state->host ||
      state->bridge == nullptr ||
      state->native_host_startup_failed == nullptr) {
    return;
  }
  state->startup_failed = true;
  auto* environment = GetAndroidEnvironment(state);
  if (environment == nullptr) {
    return;
  }
  const auto message = diagnostic.empty()
                           ? "Could not start the Android native runtime"
                           : diagnostic;
  const auto java_message = MuonAndroidNewJavaString(environment, message.c_str());
  if (java_message == nullptr) {
    if (environment->ExceptionCheck()) {
      environment->ExceptionClear();
    }
    return;
  }
  environment->CallVoidMethod(
      state->bridge, state->native_host_startup_failed, java_message);
  environment->DeleteLocalRef(java_message);
  if (environment->ExceptionCheck()) {
    environment->ExceptionClear();
  }
}

static void CompleteWaitingAndroidRpcHostStartup(
    MuonAndroidRpcHost* state) {
  if (state == nullptr || state->startup_failed || state->host) {
    return;
  }
  auto error_message = std::string{};
  if (!InitializeHost(state, &error_message)) {
    NotifyAndroidRpcHostStartupFailure(state, error_message);
    return;
  }
  auto* environment = GetAndroidEnvironment(state);
  if (environment == nullptr || state->bridge == nullptr ||
      state->native_host_ready == nullptr) {
    return;
  }
  const auto metadata =
      MuonAndroidNewJavaString(environment, state->renderer_metadata_json.c_str());
  if (metadata == nullptr) {
    if (environment->ExceptionCheck()) {
      environment->ExceptionClear();
    }
    return;
  }
  environment->CallVoidMethod(state->bridge, state->native_host_ready,
                              metadata);
  environment->DeleteLocalRef(metadata);
  if (environment->ExceptionCheck()) {
    environment->ExceptionClear();
  }
}

static bool ReadPackagedPlugins(
    JNIEnv* environment, jobjectArray inputs,
    std::vector<MuonPluginRuntimeLoadEntry>* plugins, std::string* error) {
  if (inputs == nullptr) {
    *error = "Packaged plugin entries are required";
    return false;
  }
  for (jsize i = 0; i < environment->GetArrayLength(inputs); ++i) {
    const auto input = environment->GetObjectArrayElement(inputs, i);
    const auto type = environment->GetObjectClass(input);
    const auto read_string = [environment, input, type](const char* field) {
      const auto id = environment->GetFieldID(type, field, "Ljava/lang/String;");
      const auto value = static_cast<jstring>(
          environment->GetObjectField(input, id));
      const auto result = GetJavaString(environment, value);
      environment->DeleteLocalRef(value);
      return result;
    };
    const auto read_strings = [environment, input, type](const char* field) {
      const auto id = environment->GetFieldID(type, field, "[Ljava/lang/String;");
      const auto values = static_cast<jobjectArray>(
          environment->GetObjectField(input, id));
      auto result = std::vector<std::string>{};
      for (jsize n = 0; n < environment->GetArrayLength(values); ++n) {
        const auto value = static_cast<jstring>(
            environment->GetObjectArrayElement(values, n));
        result.push_back(GetJavaString(environment, value));
        environment->DeleteLocalRef(value);
      }
      environment->DeleteLocalRef(values);
      return result;
    };
    auto entry = MuonPluginRuntimeLoadEntry{};
    entry.plugin = read_string("name");
    entry.has_library_locator = true;
    entry.library_locator = read_string("soname");
    entry.has_expected_function_paths = environment->GetBooleanField(input,
        environment->GetFieldID(type, "hasExpectedFunctions", "Z")) == JNI_TRUE;
    entry.expected_function_paths = read_strings("expectedFunctions");
    const auto allow = read_strings("allow");
    const auto keys = read_strings("configKeys");
    const auto values = read_strings("configValues");
    environment->DeleteLocalRef(type);
    environment->DeleteLocalRef(input);
    if (keys.size() != values.size() ||
        !CreateMuonPluginPolicy(allow, &entry.plugin_policy, error)) {
      if (error->empty()) {
        *error = "Invalid packaged plugin configuration";
      }
      return false;
    }
    for (size_t n = 0; n < keys.size(); ++n) {
      entry.config.push_back({keys[n], values[n]});
    }
    plugins->push_back(std::move(entry));
  }
  return true;
}

/** Creates the CEF-independent host used by one WebView context. */
extern "C" JNIEXPORT jlong JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeCreateHost(
    JNIEnv* environment,
    jclass bridge_type,
    jobject bridge,
    jobjectArray plugin_inputs,
    jobjectArray internal_allow,
    jboolean validate_mode,
    jobjectArray capability_ids,
    jobjectArray capability_allows,
    jboolean notifications_enabled,
    jobjectArray permission_targets,
    jstring config_values_json, jstring files_directory, jstring database_directory, jstring sqlite_grants) {
  if (bridge == nullptr || internal_allow == nullptr || permission_targets == nullptr || config_values_json == nullptr ||
      capability_ids == nullptr || capability_allows == nullptr ||
      environment->GetArrayLength(capability_ids) != environment->GetArrayLength(capability_allows)) {
    ThrowIllegalState(environment, "The Android RPC bridge is required");
    return 0;
  }
  auto state = std::make_unique<MuonAndroidRpcHost>();
  state->notifications_enabled = notifications_enabled == JNI_TRUE;
  state->files_directory = GetJavaString(environment, files_directory);
  state->config_values_json = GetJavaString(environment, config_values_json);
  state->sqlite = std::make_shared<MuonSqlitePages>(GetJavaString(environment, database_directory),
      "muon-sqlite-", GetJavaString(environment, sqlite_grants),
      [raw = state.get(), lifetime = std::weak_ptr(state->file_calls)](
          std::function<void()> work, std::function<void(std::string)> complete) {
        if (lifetime.expired()) return complete("Document released");
        cardio::fire_and_forget(SubmitSqliteWork(raw, std::move(work), std::move(complete)));
      });
  for (jsize i = 0; i < environment->GetArrayLength(permission_targets); ++i) {
    const auto value = static_cast<jstring>(
        environment->GetObjectArrayElement(permission_targets, i));
    const auto prefix = "muon.permissions." + GetJavaString(environment, value) + ".";
    environment->DeleteLocalRef(value);
    state->permission_function_paths.push_back(prefix + "getState");
    state->permission_function_paths.push_back(prefix + "request");
  }
  state->platform_function_paths = kPlatformFunctionPaths;
  state->platform_function_paths.insert(state->platform_function_paths.end(),
      kDocumentFunctionPaths.begin(), kDocumentFunctionPaths.end());
  state->platform_function_paths.insert(state->platform_function_paths.end(),
      state->permission_function_paths.begin(), state->permission_function_paths.end());
  if (state->notifications_enabled) {
    state->platform_function_paths.insert(state->platform_function_paths.end(),
                                        kAndroidNotificationFunctionPaths.begin(),
                                        kAndroidNotificationFunctionPaths.end());
    state->platform_function_paths.insert(state->platform_function_paths.end(),
                                        kNotificationFunctionPaths.begin(), kNotificationFunctionPaths.end());
  }
  auto allowed = std::vector<std::string>{};
  for (jsize i = 0; i < environment->GetArrayLength(internal_allow); ++i) {
    const auto value = static_cast<jstring>(
        environment->GetObjectArrayElement(internal_allow, i));
    allowed.push_back(GetJavaString(environment, value));
    environment->DeleteLocalRef(value);
  }
  auto policy_error = std::string{};
  if (!CreateMuonPluginPolicy(allowed, &state->internal_policy, &policy_error)) {
    ThrowIllegalState(environment, policy_error);
    return 0;
  }
  state->validate_mode = validate_mode == JNI_TRUE;
  for (jsize i = 0; i < environment->GetArrayLength(capability_ids); ++i) {
    const auto id_value = static_cast<jstring>(
        environment->GetObjectArrayElement(capability_ids, i));
    const auto id = GetJavaString(environment, id_value);
    environment->DeleteLocalRef(id_value);
    const auto paths = static_cast<jobjectArray>(
        environment->GetObjectArrayElement(capability_allows, i));
    if (id.empty() || paths == nullptr || state->capability_policies.count(id) != 0) {
      if (paths != nullptr) environment->DeleteLocalRef(paths);
      ThrowIllegalState(environment, "Invalid Android capability declaration");
      return 0;
    }
    auto capability_paths = std::vector<std::string>{};
    for (jsize j = 0; j < environment->GetArrayLength(paths); ++j) {
      const auto value = static_cast<jstring>(environment->GetObjectArrayElement(paths, j));
      capability_paths.push_back(GetJavaString(environment, value));
      environment->DeleteLocalRef(value);
    }
    environment->DeleteLocalRef(paths);
    auto policy = std::shared_ptr<MuonPluginPolicy>{};
    if (!CreateMuonPluginPolicy(capability_paths, &policy, &policy_error)) {
      ThrowIllegalState(environment, policy_error);
      return 0;
    }
    state->capability_policies.emplace(id, std::move(policy));
  }
  if (environment->GetJavaVM(&state->virtual_machine) != JNI_OK) {
    ThrowIllegalState(environment, "Could not access the Android Java VM");
    return 0;
  }
  state->bridge = environment->NewGlobalRef(bridge);
  const auto bridge_class = environment->GetObjectClass(bridge);
  if (state->bridge == nullptr || bridge_class == nullptr) {
    if (state->bridge != nullptr) {
      environment->DeleteGlobalRef(state->bridge);
    }
    ThrowIllegalState(environment, "Could not retain the Android RPC bridge");
    return 0;
  }
  state->send_text_result = environment->GetMethodID(
      bridge_class, "onNativeTextResult", "(Ljava/lang/String;)V");
  state->send_binary_result = environment->GetMethodID(
      bridge_class, "onNativeBinaryResult", "([B)V");
  state->schedule_delay = environment->GetMethodID(
      bridge_class, "scheduleNativeDelay", "(I)V");
  state->cancel_delay = environment->GetMethodID(
      bridge_class, "cancelNativeDelay", "(I)V");
  state->cancel_all_delays = environment->GetMethodID(
      bridge_class, "cancelAllNativeDelays", "()V");
  state->submit_file_work = environment->GetMethodID(bridge_class, "submitFileWork", "(J)V");
  state->invoke_platform_function = environment->GetMethodID(
      bridge_class, "invokePlatformFunction",
      "(ILjava/lang/String;Ljava/lang/String;)V");
  state->cancel_platform_call = environment->GetMethodID(
      bridge_class, "cancelPlatformCall", "(I)V");
  state->cancel_all_platform_calls = environment->GetMethodID(
      bridge_class, "cancelAllPlatformCalls", "()V");
  state->deliver_runtime_probe = environment->GetMethodID(
      bridge_class, "onNativeRuntimeProbeResult", "(I)V");
  state->settle_runtime_probe = environment->GetMethodID(
      bridge_class, "onNativeRuntimeProbeSettled", "(Z)V");
  state->native_host_ready = environment->GetMethodID(
      bridge_class, "onNativeHostReady", "(Ljava/lang/String;)V");
  state->native_host_startup_failed = environment->GetMethodID(
      bridge_class, "onNativeHostStartupFailed", "(Ljava/lang/String;)V");
  environment->DeleteLocalRef(bridge_class);
  if (state->send_text_result == nullptr ||
      state->send_binary_result == nullptr || state->schedule_delay == nullptr ||
      state->cancel_delay == nullptr || state->cancel_all_delays == nullptr ||
      state->submit_file_work == nullptr || state->invoke_platform_function == nullptr ||
      state->cancel_platform_call == nullptr ||
      state->cancel_all_platform_calls == nullptr ||
      state->deliver_runtime_probe == nullptr ||
      state->settle_runtime_probe == nullptr ||
      state->native_host_ready == nullptr ||
      state->native_host_startup_failed == nullptr) {
    if (environment->ExceptionCheck()) {
      environment->ExceptionClear();
    }
    environment->DeleteGlobalRef(state->bridge);
    return 0;
  }

  auto error_message = std::string{};
  if (process_runtime == nullptr) {
    process_virtual_machine = state->virtual_machine;
    process_bridge_class = static_cast<jclass>(
        environment->NewGlobalRef(bridge_type));
    if (process_bridge_class != nullptr) {
      defer_dispatcher_release = environment->GetStaticMethodID(process_bridge_class, "deferDispatcherRelease", "(J)V");
      schedule_runtime_stop_completion = environment->GetStaticMethodID(
          process_bridge_class, "scheduleNativeRuntimeStopCompletion", "()V");
    }
    if (process_bridge_class == nullptr || defer_dispatcher_release == nullptr ||
        schedule_runtime_stop_completion == nullptr) {
      if (process_bridge_class != nullptr) {
        environment->DeleteGlobalRef(process_bridge_class);
      }
      process_virtual_machine = nullptr;
      process_bridge_class = nullptr;
      schedule_runtime_stop_completion = nullptr;
      environment->DeleteGlobalRef(state->bridge);
      ThrowIllegalState(environment,
                        "Could not initialize the Android process runtime");
      return 0;
    }
    auto plugins = std::vector<MuonPluginRuntimeLoadEntry>{};
    if (!ReadPackagedPlugins(environment, plugin_inputs, &plugins, &error_message)) {
      environment->DeleteGlobalRef(state->bridge);
      ThrowIllegalState(environment, error_message);
      return 0;
    }
    process_runtime = new MuonAndroidProcessRuntimeController(
        ScheduleRuntimeStopCompletion, std::move(plugins));
  }
#if defined(MUON_TEST_BUILD)
  if (!pending_runtime_startup_fault.empty()) {
    const auto fault = std::exchange(pending_runtime_startup_fault, {});
    if (!process_runtime->SetStartupFaultForTest(fault, &error_message)) {
      environment->DeleteGlobalRef(state->bridge);
      ThrowIllegalState(
          environment,
          error_message.empty() ? "Could not set Android startup test fault"
                                : error_message);
      return 0;
    }
  }
#endif
  MuonAndroidProcessSessionCallbacks callbacks;
  callbacks.runtime_ready = [target = state.get()]() {
    CompleteWaitingAndroidRpcHostStartup(target);
  };
  callbacks.runtime_failed = [target = state.get()](
                                 const std::string& diagnostic) {
    NotifyAndroidRpcHostStartupFailure(target, diagnostic);
  };
  callbacks.send_message = [target = state.get()](
                               const MuonRpcMessage& message,
                               std::string* send_error) {
    return SendRuntimeMessage(target, message, send_error);
  };
  callbacks.deliver_runtime_probe = [target = state.get()](uint32_t mask) {
    DeliverRuntimeProbe(target, mask);
  };
  callbacks.settle_runtime_probe = [target = state.get()](bool delivered) {
    SettleRuntimeProbe(target, delivered);
  };
  auto runtime_ready = false;
  if (!process_runtime->RegisterSession(
          std::move(callbacks), &state->owner, &runtime_ready,
          &error_message)) {
    environment->DeleteGlobalRef(state->bridge);
    ThrowIllegalState(
        environment,
        error_message.empty() ? "Could not start the Android native runtime"
                              : error_message);
    return 0;
  }
  if (runtime_ready && !InitializeHost(state.get(), &error_message)) {
    process_runtime->UnregisterSession(state->owner, false);
    environment->DeleteGlobalRef(state->bridge);
    ThrowIllegalState(environment, error_message);
    return 0;
  }
  return GetAndroidRpcHandle(state.release());
}

/** Returns whether a waiting RPC host has attached to a running runtime. */
extern "C" JNIEXPORT jboolean JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeIsHostReady(
    JNIEnv*,
    jclass,
    jlong handle) {
  const auto* state = GetAndroidRpcHost(handle);
  return state != nullptr && state->host && !state->startup_failed
             ? JNI_TRUE
             : JNI_FALSE;
}

/** Returns plugin metadata captured before the WebView document starts. */
extern "C" JNIEXPORT jstring JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeGetRendererMetadata(
    JNIEnv* environment,
    jclass,
    jlong handle) {
  const auto* state = GetAndroidRpcHost(handle);
  if (state == nullptr || state->renderer_metadata_json.empty()) {
    return MuonAndroidNewJavaString(environment, "{}");
  }
  return MuonAndroidNewJavaString(environment, state->renderer_metadata_json.c_str());
}

static void SendWireFailure(MuonAndroidRpcHost* state, uint32_t call_id, std::string diagnostic) {
  MuonRpcCallResult result;
  result.owner = state->owner;
  result.call_id = call_id;
  result.error_message = std::move(diagnostic);
  SendResult(state, result);
}

static bool IsNativeFileOperation(const std::string& path) {
  return path.starts_with("muon.fs.");
}

static void DispatchWireCall(MuonAndroidRpcHost* state, MuonAndroidWireMessage& message) {
  if (!message.error.empty()) {
    SendWireFailure(state, message.call_id, std::move(message.error));
    return;
  }
  if (!process_runtime || !process_runtime->ActivateSession(state->owner)) {
    SendWireFailure(state, message.call_id, "Could not activate the Android WebView document");
    return;
  }
  auto root = yyjson_doc_get_root(message.document.get());
  auto arguments = yyjson_obj_get(root, "arguments");
  MuonRpcCallRequest request;
  request.owner = state->owner;
  request.call_id = message.call_id;
  request.capability.id = MuonAndroidWireString(root, "capabilityId");
  request.capability.function_path = MuonAndroidWireString(root, "functionPath");
  MuonAndroidResolvedRoute route;
  const auto proxy = yyjson_equals_str(yyjson_obj_get(root, "callKind"), "plugin-proxy");
  request.kind = proxy ? MuonRpcCallKind::PluginProxy : MuonRpcCallKind::Plugin;
  const auto has_route = !proxy && ResolveFunctionRoute(state, request.capability.function_path, &route);
  if (proxy) {
    request.function_id = MuonAndroidWireId(root, "proxyId");
    request.proxy_lease_token = MuonAndroidWireString(root, "leaseToken");
  } else {
    request.function_id = has_route ? route.function_id : std::numeric_limits<uint32_t>::max();
  }
  if (proxy || (has_route && route.kind == MuonRpcRouteKind::Plugin)) {
    std::vector<MuonTypeMetadata> types;
    std::string diagnostic;
    if (!process_runtime->GetCallArgumentTypes(request, &types, &diagnostic)) {
      SendWireFailure(state, message.call_id, std::move(diagnostic));
      return;
    }
    if (types.size() != yyjson_arr_size(arguments)) {
      SendWireFailure(state, message.call_id, "Invalid argument count");
      return;
    }
    request.arguments.resize(types.size());
    size_t index, count;
    yyjson_val* argument;
    yyjson_arr_foreach(arguments, index, count, argument) {
      if (!MuonAndroidDecodeWireValue(argument, types[index], request.owner,
                                      message.attachments, request.arguments[index])) {
        SendWireFailure(state, message.call_id, "Invalid " + std::string(GetMuonValueTypeName(types[index].type)) +
                                              " argument");
        return;
      }
    }
  } else if (has_route && request.capability.function_path == "muon.sqlite.open") {
    auto json = yyjson_arr_get(arguments, 0);
    if (yyjson_arr_size(arguments) != 1 || !yyjson_is_str(json)) {
      SendWireFailure(state, message.call_id, "Invalid SQLite request");
      return;
    }
    state->host->DispatchCall(request, [state, json](const auto& authorized, MuonRpcHostCompletion complete) {
      state->sqlite->Run(CreateMuonRpcOwnerKey(authorized.owner),
          std::string(yyjson_get_str(json), yyjson_get_len(json)),
          [lifetime = std::weak_ptr(state->file_calls), owner = authorized.owner,
           id = authorized.call_id, complete = std::move(complete)](std::string reply) {
            if (lifetime.expired()) return;
            MuonRpcCallResult result;
            result.owner = owner;
            result.call_id = id;
            result.success = true;
            result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
            result.value.string_value = std::move(reply);
            complete(result);
          });
    });
    return;
  } else if (has_route && IsNativeFileOperation(request.capability.function_path)) {
    state->host->DispatchCall(request, [state, &message](const auto& authorized, MuonRpcHostCompletion complete) {
      if (authorized.capability.function_path == "muon.fs.watch") {
#if defined(MUON_ANDROID_TEST_HOST)
        ++state->watch_request_count;
#endif
        if (!state->watches) {
          state->watches = CreateMuonAndroidPageWatches(RetainFileDispatcher(GetAndroidEnvironment(state)),
              [state](std::function<void()> work) { ScheduleFileWork(state, std::move(work)); });
        }
        InvokeMuonAndroidPageWatch(state->watches, state->files_directory, authorized, message, std::move(complete));
      } else {
        SubmitFileWork(state, authorized, message, std::move(complete));
      }
    });
    return;
  } else if (has_route && IsMuonAndroidNativeEnvironmentCall(request.capability.function_path)) {
    if (yyjson_arr_size(arguments) != 0) {
      SendWireFailure(state, message.call_id, request.capability.function_path + " does not accept arguments");
      return;
    }
  } else {
    // Only Android SDK operations need the JSON argument array and its indexed payloads.
    size_t length = 0;
    std::unique_ptr<char, decltype(&std::free)> json(
        yyjson_val_write(arguments, YYJSON_WRITE_NOFLAG, &length), &std::free);
    if (!json) {
      SendWireFailure(state, message.call_id, "Could not encode Android platform arguments");
      return;
    }
    MuonRpcValue value;
    value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
    value.string_value.assign(json.get(), length);
    request.arguments.push_back(std::move(value));
    for (auto& attachment : message.attachments) {
      MuonRpcValue binary;
      binary.type = CreateMuonPrimitiveType(MUON_TYPE_BUFFER_VIEW);
      binary.binary = std::move(attachment);
      request.arguments.push_back(std::move(binary));
    }
  }
  state->host->HandleMessage(MuonRpcMessage{std::move(request)});
}

static void CompleteWireRendererCall(MuonAndroidRpcHost* state, MuonAndroidWireMessage& message) {
  if (!process_runtime) return;
  MuonRpcRendererFunctionResult result;
  result.owner = state->owner;
  result.call_id = message.call_id;
  result.error_message = std::move(message.error);
  if (result.error_message.empty()) {
    auto type = CreateMuonPrimitiveType(MUON_TYPE_VOID);
    if (!process_runtime->GetRendererFunctionReturnType(result.owner, result.call_id, &type)) return;
    auto root = yyjson_doc_get_root(message.document.get());
    result.success = MuonAndroidDecodeWireValue(yyjson_obj_get(root, "value"), type, result.owner,
                                                 message.attachments, result.value);
    if (!result.success) result.error_message = "Invalid renderer function result";
  }
  process_runtime->CompleteRendererFunctionCall(result);
}

static void ReleaseDocument(MuonAndroidRpcHost* state) {
  MuonRpcContextReleased release;
  release.owner = state->owner;
  state->host->HandleMessage(MuonRpcMessage{release});
}

// A release envelope also invalidates the Java reply proxy, which belongs to its document.
static bool DispatchWireMessage(MuonAndroidRpcHost* state, std::optional<MuonAndroidWireMessage> message) {
  if (!message) return false;
  switch (message->kind) {
    case MuonAndroidWireKind::Call:
      DispatchWireCall(state, *message);
      break;
    case MuonAndroidWireKind::RendererResult:
      CompleteWireRendererCall(state, *message);
      break;
    case MuonAndroidWireKind::Cancel: {
      MuonRpcCallCancel cancel;
      cancel.owner = state->owner;
      cancel.call_id = message->call_id;
      state->host->HandleMessage(MuonRpcMessage{cancel});
      break;
    }
    case MuonAndroidWireKind::ReleaseProxy: {
      auto root = yyjson_doc_get_root(message->document.get());
      MuonRpcPluginProxyRelease release;
      release.owner = state->owner;
      release.proxy_id = MuonAndroidWireId(root, "proxyId");
      release.lease_token = MuonAndroidWireString(root, "leaseToken");
      state->host->HandleMessage(MuonRpcMessage{std::move(release)});
      break;
    }
    case MuonAndroidWireKind::Release:
      ReleaseDocument(state);
      return true;
  }
  return false;
}

/** Receives one text envelope from the trusted WebView listener. */
extern "C" JNIEXPORT jboolean JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeReceiveText(JNIEnv* environment, jclass, jlong handle, jstring data) {
  auto* state = GetAndroidRpcHost(handle);
  if (!state || !state->host || !data) return JNI_FALSE;
  return DispatchWireMessage(state, state->inbox.Text(GetJavaString(environment, data))) ? JNI_TRUE : JNI_FALSE;
}

/** Reads the validated ArrayBuffer payload directly into the final native allocation. */
extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeReceiveBinary(JNIEnv* environment, jclass, jlong handle, jbyteArray frame) {
  auto* state = GetAndroidRpcHost(handle);
  if (!state || !state->host || !frame) return;
  const auto size = environment->GetArrayLength(frame);
  std::array<uint8_t, kMuonAndroidWireHeaderSize> header;
  constexpr auto header_size = static_cast<jsize>(kMuonAndroidWireHeaderSize);
  if (size < header_size) return;
  environment->GetByteArrayRegion(frame, 0, header_size, reinterpret_cast<jbyte*>(header.data()));
  if (environment->ExceptionCheck()) return;
  const auto payload_size = size - header_size;
  auto message = state->inbox.Binary(header, static_cast<size_t>(payload_size), [&](void* destination) {
    environment->GetByteArrayRegion(frame, header_size, payload_size, static_cast<jbyte*>(destination));
    return !environment->ExceptionCheck();
  });
  DispatchWireMessage(state, std::move(message));
}

/** Completes a delayed call scheduled on the Android main looper. */
extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeCompleteDelayedCall(
    JNIEnv*,
    jclass,
    jlong handle,
    jint call_id) {
  auto* state = GetAndroidRpcHost(handle);
  if (state == nullptr || call_id <= 0) {
    return;
  }
  const auto iterator =
      state->delayed_completions.find(static_cast<uint32_t>(call_id));
  if (iterator == state->delayed_completions.end()) {
    return;
  }
  auto completion = std::move(iterator->second);
  state->delayed_completions.erase(iterator);
  MuonRpcCallResult result;
  result.owner = state->owner;
  result.call_id = static_cast<uint32_t>(call_id);
  result.success = true;
  result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
  result.value.string_value = "completed";
  completion(result);
}

/** Completes an Android service invocation retained by the RPC host. */
extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeCompletePlatformCall(
    JNIEnv* environment,
    jclass,
    jlong handle,
    jint call_id,
    jint result_kind,
    jstring string_value,
    jboolean boolean_value,
    jstring error) {
  auto* state = GetAndroidRpcHost(handle);
  if (state == nullptr || call_id <= 0) {
    return;
  }
  const auto iterator =
      state->platform_completions.find(static_cast<uint32_t>(call_id));
  if (iterator == state->platform_completions.end()) {
    return;
  }
  auto completion = std::move(iterator->second);
  state->platform_completions.erase(iterator);

  MuonRpcCallResult result;
  result.owner = state->owner;
  result.call_id = static_cast<uint32_t>(call_id);
  if (error != nullptr) {
    result.success = false;
    result.error_message = GetJavaString(environment, error);
  } else {
    result.success = true;
    switch (result_kind) {
      case kPlatformResultVoid:
        result.value.type = CreateMuonPrimitiveType(MUON_TYPE_VOID);
        break;
      case kPlatformResultString:
        if (string_value == nullptr) {
          result.success = false;
          result.error_message = "Android string result is missing";
        } else {
          result.value.type = CreateMuonPrimitiveType(MUON_TYPE_STRING);
          result.value.string_value = GetJavaString(environment, string_value);
        }
        break;
      case kPlatformResultBoolean:
        result.value.type = CreateMuonPrimitiveType(MUON_TYPE_BOOL);
        result.value.bool_value = boolean_value == JNI_TRUE;
        break;
      default:
        result.success = false;
        result.error_message = "Android platform result kind is invalid";
        break;
    }
  }

  completion(result);
}

#if defined(MUON_ANDROID_TEST_HOST)
extern "C" JNIEXPORT jint JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeGetWatchCount(JNIEnv*, jclass, jlong handle, jboolean requests) {
  const auto* state = GetAndroidRpcHost(handle);
  if (!state) return 0;
  return requests ? static_cast<jint>(state->watch_request_count) : static_cast<jint>(CountMuonAndroidPageWatches(state->watches));
}
#endif

/** Releases all calls owned by the current WebView JavaScript context. */
extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeReleaseContext(
    JNIEnv*,
    jclass,
    jlong handle) {
  auto* state = GetAndroidRpcHost(handle);
  if (state == nullptr || !state->host) {
    return;
  }
  state->inbox.Clear();
  ReleaseDocument(state);
}

/** Starts the packaged cardio integration probe for one WebView session. */
extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeStartRuntimeProbe(
    JNIEnv*,
    jclass,
    jlong handle) {
  auto* state = GetAndroidRpcHost(handle);
  if (state == nullptr || process_runtime == nullptr) {
    return;
  }
  if (process_runtime->ActivateSession(state->owner)) {
    process_runtime->StartRuntimeProbe(state->owner);
  }
}

/** Finalizes asynchronous plugin stop from a later Java main Looper task. */
extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeCompleteRuntimeStop(
    JNIEnv*,
    jclass) {
  if (process_runtime != nullptr) {
    process_runtime->CompletePendingStop();
  }
}

/** Returns process runtime lifecycle diagnostics as a JSON object. */
extern "C" JNIEXPORT jstring JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeGetRuntimeDiagnostics(
    JNIEnv* environment,
    jclass,
    jlong handle) {
  const auto* state = GetAndroidRpcHost(handle);
  if (state == nullptr || process_runtime == nullptr) {
    return MuonAndroidNewJavaString(environment, "{}");
  }
  const auto json =
      CreateProcessDiagnosticsJson(process_runtime->GetDiagnostics());
  return MuonAndroidNewJavaString(environment, json.c_str());
}

/** Returns process diagnostics without requiring a live WebView host. */
extern "C" JNIEXPORT jstring JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeGetProcessRuntimeDiagnosticsForTest(
    JNIEnv* environment,
    jclass) {
  if (process_runtime == nullptr) {
    return MuonAndroidNewJavaString(environment,
        "{\"runtimeState\":\"idle\",\"liveDispatcherHosts\":0}");
  }
  const auto json =
      CreateProcessDiagnosticsJson(process_runtime->GetDiagnostics());
  return MuonAndroidNewJavaString(environment, json.c_str());
}

/** Selects one debug-only packaged-plugin startup fault for the next run. */
extern "C" JNIEXPORT jboolean JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeSetRuntimeStartupFaultForTest(
    JNIEnv* environment,
    jclass,
    jstring fault_value) {
#if defined(MUON_TEST_BUILD)
  const auto fault = GetJavaString(environment, fault_value);
  if (fault.empty()) {
    return JNI_FALSE;
  }
  if (process_runtime == nullptr) {
    static const auto known_faults = std::set<std::string>{
        "missing-library",
        "missing-entry",
        "init-failure",
        "invalid-metadata",
        "duplicate-path",
        "allow-mismatch",
    };
    if (known_faults.find(fault) == known_faults.end()) {
      return JNI_FALSE;
    }
    pending_runtime_startup_fault = fault;
    return JNI_TRUE;
  }
  auto error_message = std::string{};
  return process_runtime->SetStartupFaultForTest(fault, &error_message)
             ? JNI_TRUE
             : JNI_FALSE;
#else
  (void)environment;
  (void)fault_value;
  return JNI_FALSE;
#endif
}

/** Returns the number of calls retained by the native RPC host. */
extern "C" JNIEXPORT jint JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeGetPendingCallCount(
    JNIEnv*,
    jclass,
    jlong handle) {
  const auto* state = GetAndroidRpcHost(handle);
  if (state == nullptr || !state->host) {
    return 0;
  }
  return static_cast<jint>(std::min(
      state->host->GetPendingCallCount(),
      static_cast<size_t>(std::numeric_limits<jint>::max())));
}

/** Destroys one native RPC host after its JavaScript context was released. */
extern "C" JNIEXPORT void JNICALL
Java_dev_muon_runtime_MuonRpcBridge_nativeDestroyHost(
    JNIEnv* environment,
    jclass,
    jlong handle,
    jboolean preserve_runtime) {
  auto* state = GetAndroidRpcHost(handle);
  if (state == nullptr) {
    return;
  }
  state->sqlite->Stop([] {});
  state->host.reset();
  state->delayed_completions.clear();
  state->platform_completions.clear();
  if (process_runtime != nullptr) {
    process_runtime->UnregisterSession(
        state->owner, preserve_runtime == JNI_TRUE);
  }
  if (state->bridge != nullptr) {
    environment->DeleteGlobalRef(state->bridge);
    state->bridge = nullptr;
  }
  delete state;
}
