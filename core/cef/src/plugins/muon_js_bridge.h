/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

/**
 * Process message name used for plugin function calls.
 */
inline constexpr char kMuonPluginCallMessageName[] = "muon.plugin.call";

/**
 * Shared-memory companion message used for plugin function call buffers.
 */
inline constexpr char kMuonPluginCallSharedMessageName[] =
    "muon.plugin.call.shared";

/**
 * Process message name used for plugin function results.
 */
inline constexpr char kMuonPluginResultMessageName[] = "muon.plugin.result";

/**
 * Shared-memory companion message used for plugin function result buffers.
 */
inline constexpr char kMuonPluginResultSharedMessageName[] =
    "muon.plugin.result.shared";

/**
 * Process message name used for plugin-owned function proxy calls.
 */
inline constexpr char kMuonPluginProxyCallMessageName[] =
    "muon.plugin.proxy.call";

/**
 * Shared-memory companion message used for plugin proxy call buffers.
 */
inline constexpr char kMuonPluginProxyCallSharedMessageName[] =
    "muon.plugin.proxy.call.shared";

/**
 * Process message name used when a plugin calls a renderer-owned function.
 */
inline constexpr char kMuonRendererFunctionCallMessageName[] =
    "muon.renderer.function.call";

/**
 * Shared-memory companion message used for renderer function call buffers.
 */
inline constexpr char kMuonRendererFunctionCallSharedMessageName[] =
    "muon.renderer.function.call.shared";

/**
 * Process message name used for renderer-owned function call results.
 */
inline constexpr char kMuonRendererFunctionResultMessageName[] =
    "muon.renderer.function.result";

/**
 * Shared-memory companion message used for renderer function result buffers.
 */
inline constexpr char kMuonRendererFunctionResultSharedMessageName[] =
    "muon.renderer.function.result.shared";

/**
 * Process message name used when the browser acquires a renderer function
 * source lease.
 */
inline constexpr char kMuonRendererFunctionSourceAcquireMessageName[] =
    "muon.renderer.function.source.acquire";

/**
 * Process message name used when the browser releases a renderer function
 * source lease.
 */
inline constexpr char kMuonRendererFunctionSourceReleaseMessageName[] =
    "muon.renderer.function.source.release";

/**
 * Process message name acknowledging consumption of a renderer function
 * result transfer.
 */
inline constexpr char kMuonRendererFunctionResultConsumedMessageName[] =
    "muon.renderer.function.result.consumed";

/**
 * Process message name used to release one plugin function proxy lease.
 */
inline constexpr char kMuonPluginProxyReleaseMessageName[] =
    "muon.plugin.proxy.release";

/**
 * Process message name used when a renderer V8 context releases function ids.
 */
inline constexpr char kMuonFunctionContextReleasedMessageName[] =
    "muon.function.context.released";

#if defined(MUON_TEST_BUILD)
/**
 * Test-build process message used to request function wrapper diagnostics.
 */
inline constexpr char kMuonFunctionWrapperDiagnosticsRequestMessageName[] =
    "muon.function.wrapper.diagnostics.request";

/**
 * Test-build process message used to return function wrapper diagnostics.
 */
inline constexpr char kMuonFunctionWrapperDiagnosticsResultMessageName[] =
    "muon.function.wrapper.diagnostics.result";
#endif
