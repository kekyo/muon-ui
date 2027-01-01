/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "muon_plugin_api.h"
#include "plugins/muon_plugin_metadata.h"
#include "plugins/muon_plugin_policy.h"
#include "rpc/muon_rpc.h"

#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <functional>
#include <memory>
#include <string>
#include <vector>

namespace cardio {
class dispatcher;
}

struct MuonPluginRuntimeImpl;

/** Identifies the producer of one portable runtime log message. */
enum class MuonPluginRuntimeLogSource {
  /** Message produced by the runtime itself. */
  Runtime,

  /** Message produced through the native plugin logging helper. */
  Plugin,
};

/** One platform-provided native plugin metadata block. */
struct MuonPluginRuntimePlatformPlugin {
  /** C ABI metadata registered as an internal plugin. */
  const muon_plugin_metadata* metadata = nullptr;

  /** Diagnostic source name used in startup errors and warnings. */
  std::string source;
};

/** One platform function exposed without a native plugin function pointer. */
struct MuonPluginRuntimePlatformFunction {
  /** Internal JavaScript function name. */
  std::string js_name;

  /** Public function name used by allow filtering. */
  std::string public_name;

  /** Function argument metadata. */
  std::vector<MuonTypeMetadata> arg_types;

  /** Promise resolution type. */
  MuonTypeMetadata return_type = CreateMuonPrimitiveType(MUON_TYPE_VOID);

  /** Nonzero adapter-defined route identifier for this function. */
  uint32_t route_id = 0;
};

/** One platform namespace and its JavaScript-visible functions. */
struct MuonPluginRuntimePlatformNamespace {
  /** Dot-notation namespace exposed to JavaScript. */
  std::string plugin_namespace;

  /** Optional JavaScript wrapper setup script. */
  std::string setup_script;

  /** Platform functions in renderer exposure order. */
  std::vector<MuonPluginRuntimePlatformFunction> functions;
};

/** Platform resources produced while internal plugins are initialized. */
struct MuonPluginRuntimePlatformInitialization {
  /** Native metadata blocks to register with the internal policy. */
  std::vector<MuonPluginRuntimePlatformPlugin> plugins;

  /** Platform operation cancellation callbacks owned by the adapter. */
  std::vector<std::function<void(int owner_id)>>
      cancel_owner_operations;
};

/** Optional platform adapter used by desktop built-in plugins and routes. */
struct MuonPluginRuntimePlatformAdapter {
  /** Namespace paths external plugins may not claim. */
  std::vector<std::string> reserved_namespaces;

  /** Platform routes exposed through the internal plugin policy. */
  std::vector<MuonPluginRuntimePlatformNamespace> namespaces;

  /**
   * Initializes platform native plugins for one internal load entry.
   *
   * @param context Plugin context backed by the portable runtime helpers.
   * @param initialization Receives metadata and cancellation callbacks.
   * @param error_message Receives a deterministic initialization error.
   * @return true when platform resources are initialized.
   */
  std::function<bool(
      const muon_plugin_init_context* context,
      MuonPluginRuntimePlatformInitialization* initialization,
      std::string* error_message)> initialize;

  /** Shuts down all resources created by initialize. */
  std::function<void()> shutdown;

  /** Releases platform state associated with a renderer context. */
  std::function<void(int renderer_context_id)> release_context;

  /**
   * Inspects a loaded library for optional platform-owned integration hooks.
   *
   * @param handle Opaque library handle returned by the platform loader.
   * @param cancel_owner_operations Receives owner cleanup callbacks.
   */
  std::function<void(
      void* handle,
      std::vector<std::function<void(int owner_id)>>*
          cancel_owner_operations)> library_loaded;
};

#if defined(MUON_TEST_BUILD)
/** Test-build counts for one function wrapper lifecycle scope. */
struct MuonFunctionWrapperDiagnosticCounts {
  /** Live renderer-owned function sources. */
  size_t sources = 0;

  /** Active bridge borrows of renderer-owned function sources. */
  size_t borrows = 0;

  /** Distinct plugin-owned native function proxy entries. */
  size_t proxies = 0;

  /** Renderer wrapper leases for plugin-owned native function proxies. */
  size_t proxy_leases = 0;
};

/** Test-build snapshot of function wrapper lifecycle state. */
struct MuonFunctionWrapperDiagnostics {
  /** Counts for the requesting browser, frame, and V8 context. */
  MuonFunctionWrapperDiagnosticCounts owner;

  /** Counts across this host-process plugin runtime. */
  MuonFunctionWrapperDiagnosticCounts global;

  /** Whether libffi closure tracking is compiled into this build. */
  bool ffi_closures_enabled = false;

  /** Total tracked libffi closure allocations. */
  uint64_t ffi_closure_alloc = 0;

  /** Total tracked libffi closure releases. */
  uint64_t ffi_closure_free = 0;

  /** Currently live tracked libffi closures. */
  uint64_t ffi_closure_live = 0;

  /** Highest tracked libffi closure live count. */
  uint64_t ffi_closure_high_water = 0;

  /** Executable address of one live renderer-source closure, when present. */
  uintptr_t ffi_closure_executable_address = 0;

  /** Renderer callback invocations waiting for a JavaScript result. */
  size_t pending_renderer_function_calls = 0;

  /** Whether tra-ffic has deferred finalization work awaiting its dispatcher. */
  bool traffic_tasks_pending = false;
};
#endif

/**
 * String key-value plugin configuration entry prepared from muon.json.
 */
struct MuonPluginRuntimeConfigEntry {
  /**
   * Plugin-defined configuration key.
   */
  std::string key;
  /**
   * Plugin-defined configuration value.
   */
  std::string value;
};

/**
 * Explicit plugin load entry prepared from muon.json.
 */
struct MuonPluginRuntimeLoadEntry {
  /**
   * Plugin file stem, or the reserved internal plugin name.
   */
  std::string plugin;
  /**
   * Whether library_locator names a packaged library instead of a desktop
   * filesystem entry.
   */
  bool has_library_locator = false;
  /**
   * Platform loader key, such as an Android package soname.
   */
  std::string library_locator;
  /**
   * Whether library_directory overrides the runtime-wide plugin directory.
   */
  bool has_library_directory = false;
  /**
   * Directory containing this framework-managed plugin library.
   */
  std::filesystem::path library_directory;
  /**
   * Whether expected_signature is configured for this external plugin.
   */
  bool has_expected_signature = false;
  /**
   * Expected lowercase SHA-256 signature for this external plugin library.
   */
  std::string expected_signature;
  /**
   * Whether signature_salt is configured for this external plugin.
   */
  bool has_signature_salt = false;
  /**
   * Bytes appended to the plugin library before signature comparison.
   */
  std::vector<uint8_t> signature_salt;
  /**
   * Function allow policy for this plugin entry.
   */
  std::shared_ptr<MuonPluginPolicy> plugin_policy;
  /**
   * Plugin-defined string key-value configuration entries.
   */
  std::vector<MuonPluginRuntimeConfigEntry> config;
  /** Whether the producer catalog constrains the registered public functions. */
  bool has_expected_function_paths = false;
  /** Exact public functions expected after applying this entry's allow policy. */
  std::vector<std::string> expected_function_paths;
};

/**
 * Platform services required by the CEF-independent plugin runtime.
 */
struct MuonPluginRuntimeServices {
  /** Dispatcher that serializes this runtime's plugin work. */
  cardio::dispatcher* dispatcher = nullptr;

  /** Returns whether the caller is on the serialized runtime owner thread. */
  std::function<bool()> is_owner_thread;

  /** Posts work to the serialized runtime owner thread. */
  std::function<bool(std::function<void()> task)> post_owner_task;

  /** Allocates transport-capable writable binary storage. */
  std::function<std::shared_ptr<MuonRpcBufferStorage>(
      size_t size,
      std::string* error_message)> allocate_buffer;

  /** Returns whether an RPC owner can currently receive host messages. */
  std::function<bool(const MuonRpcOwner& owner)> is_owner_available;

  /** Sends one typed host-to-renderer RPC message. */
  std::function<bool(const MuonRpcMessage& message,
                     std::string* error_message)> send_message;

  /** Sends a runtime or plugin message to the platform log sink. */
  std::function<void(MuonPluginRuntimeLogSource source,
                     muon_log_level level,
                     const std::string& message)> emit_log;

  /** Opens a platform library locator and returns its opaque handle. */
  std::function<void*(const std::string& locator,
                      std::string* error_message)> open_library;

  /** Resolves one symbol from an opened platform library. */
  std::function<void*(void* handle, const char* symbol)> find_symbol;

  /** Closes one opened platform library handle. */
  std::function<void(void* handle)> close_library;

  /** Optional desktop or mobile platform built-in adapter. */
  std::shared_ptr<MuonPluginRuntimePlatformAdapter> platform_adapter;
};

/**
 * Host-process runtime that owns plugin libraries and invokes functions.
 */
class MuonPluginRuntime final {
 public:
  /**
   * Completion callback used after a native plugin call finishes.
   */
  using Completion = std::function<void(const MuonRpcCallResult& result)>;

  /**
   * Completion callback used after all loaded plugins finish stopping.
   */
  using StopCompletion = std::function<void()>;

  /**
   * Creates a plugin runtime and loads explicit plugins from plugin_directory.
   *
   * @param plugin_directory Directory containing plugin shared libraries.
   * @param plugins Explicit plugin load entries.
   * @param services Platform thread, transport, and buffer services.
   */
  MuonPluginRuntime(std::filesystem::path plugin_directory,
                    std::vector<MuonPluginRuntimeLoadEntry> plugins,
                    MuonPluginRuntimeServices services);

  /**
   * Stops pending plugin work and unloads plugin libraries.
   */
  ~MuonPluginRuntime();

  /**
   * Returns metadata for all JavaScript-visible functions.
   */
  const std::vector<MuonFunctionMetadata>& GetFunctions() const;

  /**
   * Returns metadata for all JavaScript-visible namespaces.
   */
  const std::vector<MuonNamespaceMetadata>& GetNamespaces() const;

  /**
   * Returns true when plugin startup validation succeeded.
   */
  bool IsReady() const;

  /**
   * Returns the plugin startup validation error, when one occurred.
   */
  std::string GetStartupError() const;

  /**
   * Stops loaded plugins asynchronously.
   *
   * Repeated calls are coalesced. Every supplied completion runs on the
   * runtime owner thread after all plugin stop callbacks have completed.
   *
   * @param completion Callback invoked after plugin shutdown completes.
   */
  void Stop(StopCompletion completion);

  /**
   * Returns the adapter-defined platform route for a function id.
   *
   * @param function_id Renderer-visible function id.
   * @return Nonzero platform route identifier, or zero for plugin functions.
   */
  uint32_t GetPlatformFunctionRouteId(uint32_t function_id) const;

  /**
   * Cancels adapter-owned operations associated with the given owner.
   *
   * @param owner_id Platform owner identifier to release.
   */
  void CancelPlatformOperationsForOwner(int owner_id);

  /**
   * Resolves the argument types required to decode one invocation.
   *
   * Proxy calls are accepted only when the owner and wrapper lease match.
   *
   * @param request Invocation routing metadata; arguments may be empty.
   * @param argument_types Receives the recursive argument types.
   * @param error_message Receives a validation diagnostic.
   * @return true when the target exists and is callable by the owner.
   */
  bool GetCallArgumentTypes(const MuonRpcCallRequest& request,
                            std::vector<MuonTypeMetadata>* argument_types,
                            std::string* error_message) const;

  /**
   * Invokes a fully decoded plugin or plugin-proxy request.
   *
   * @param request Typed invocation owned by one renderer context.
   * @param completion Completion callback on the runtime owner thread.
   */
  void Invoke(const MuonRpcCallRequest& request, Completion completion);

  /**
   * Resolves the return type for one pending renderer-owned function call.
   *
   * @param owner Renderer context that owns the pending source function.
   * @param call_id Runtime-wide renderer callback call identifier.
   * @param return_type Receives the recursive return type.
   * @return true when the pending call belongs to owner.
   */
  bool GetRendererFunctionReturnType(const MuonRpcOwner& owner,
                                     uint32_t call_id,
                                     MuonTypeMetadata* return_type) const;

  /**
   * Completes a renderer-owned function call initiated by a plugin pointer.
   *
   * @param result Typed renderer result received from the platform adapter.
   */
  void CompleteRendererFunctionCall(
      const MuonRpcRendererFunctionResult& result);

  /**
   * Releases one plugin function proxy wrapper lease.
   *
   * @param release Typed owner and wrapper lease to release.
   */
  void ReleasePluginFunctionProxy(
      const MuonRpcPluginProxyRelease& release);

  /**
   * Notifies loaded plugins and releases function sources owned by a renderer
   * V8 context.
   *
   * @param release Typed renderer context release notification.
   */
  void ReleaseFunctionContext(const MuonRpcContextReleased& release);

  /**
   * Waits for an invalidated owner's native callback sources, borrows, proxy
   * leases and pending renderer calls to finish their actual finalization.
   * @param owner Owner already invalidated by ReleaseFunctionContext.
   * @param completion Deferred owner-thread completion after cleanup.
   * @remarks Does not release plugin-held retains or stop plugin I/O. Keep the
   * runtime alive, and initiate Stop before awaiting the final owner's drain
   * when Stop is responsible for releasing those resources. No polling is used.
   */
  void DrainFunctionContext(const MuonRpcOwner& owner, StopCompletion completion);

  /**
   * Releases function sources and proxy leases owned by one browser frame.
   *
   * @param browser_id Browser whose frame was destroyed.
   * @param frame_id Platform frame identifier.
   */
  void ReleaseFunctionFrame(int browser_id, const std::string& frame_id);

  /**
   * Releases all function sources and proxy leases owned by one browser.
   *
   * @param browser_id Browser whose renderer process was closed or terminated.
   */
  void ReleaseFunctionBrowser(int browser_id);

#if defined(MUON_TEST_BUILD)
  /**
   * Returns test-only function wrapper lifecycle diagnostics.
   *
   * @param owner Browser, frame, and renderer context owner.
   * @return Current owner, global, and libffi closure counts.
   */
  MuonFunctionWrapperDiagnostics GetFunctionWrapperDiagnostics(
      const MuonRpcOwner& owner) const;
#endif

 private:
  std::unique_ptr<MuonPluginRuntimeImpl> impl_;
};

/**
 * Resolves a muon.json plugin.path value from the executable directory when it
 * is still relative.
 */
std::filesystem::path ResolveMuonPluginDirectory(
    const std::filesystem::path& plugin_path);

/**
 * Creates the host-process plugin runtime.
 */
std::shared_ptr<MuonPluginRuntime> CreateMuonPluginRuntime(
    std::filesystem::path plugin_path,
    std::vector<MuonPluginRuntimeLoadEntry> plugins,
    MuonPluginRuntimeServices services);
