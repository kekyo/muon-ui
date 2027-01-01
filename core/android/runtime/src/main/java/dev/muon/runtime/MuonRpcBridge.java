/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

package dev.muon.runtime;

import android.app.Activity;
import android.content.Intent;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/** Adapts trusted WebView messages to the CEF-independent native RPC host. */
final class MuonRpcBridge implements WebViewCompat.WebMessageListener, AutoCloseable {
    static {
        System.loadLibrary("muon_android_rpc");
    }

    private static final long DELAY_MILLISECONDS = 5000;
    private static final int RESULT_VOID = 0;
    private static final int RESULT_STRING = 1;
    private static final int RESULT_BOOLEAN = 3;
    private static final Handler PROCESS_MAIN_HANDLER = new Handler(Looper.getMainLooper());
    private static final LinkedBlockingQueue<String> NATIVE_RUNTIME_STOP_EVENTS =
            new LinkedBlockingQueue<>();

    interface Listener {
        void onNativeHostReady(@NonNull MuonRpcBridge source);
        void onNativeHostStartupFailed(
                @NonNull MuonRpcBridge source, @NonNull String diagnostic);
    }

    private final Listener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Map<Integer, Runnable> delayedCompletions = new HashMap<>();
    private final LinkedBlockingQueue<String> nativeRuntimeProbeResults =
            new LinkedBlockingQueue<>();
    private final LinkedBlockingQueue<String> nativeRuntimeProbeSettlements =
            new LinkedBlockingQueue<>();
    private final ExecutorService fileExecutor = Executors.newFixedThreadPool(2);
    private final MuonAndroidPlatformService platformService;
    private final boolean pluginEnabled;
    private final MuonWebDeployment deployment;
    private String rendererMetadataJson = "";
    private long nativeHandle;
    private JavaScriptReplyProxy replyProxy;
    private boolean nativeHostReady;
    private boolean nativeHostStartupFailed;

    MuonRpcBridge(
            @NonNull Activity activity,
            @NonNull WebView webView,
            @NonNull Listener listener,
            @NonNull MuonAppConfig config, @NonNull MuonAndroidPermissions permissions) {
        this.listener = listener;
        pluginEnabled = config.pluginEnabled;
        deployment = config.web;
        platformService = new MuonAndroidPlatformService(activity, webView, config, permissions,
                new MuonDocuments(activity, fileExecutor, this::onNativeTextResult));
        try {
            ArrayList<String> targets = new ArrayList<>();
            config.permissionTargets.keys().forEachRemaining(targets::add);
            nativeHandle = nativeCreateHost(this, MuonPackagedPlugin.load(activity), config.internalAllow,
                    config.validateMode, config.capabilityIds, config.capabilityAllows, config.notificationsEnabled,
                    targets.toArray(new String[0]), config.values.toString(), activity.getFilesDir().getAbsolutePath(),
                    activity.getDatabasePath("muon-sqlite-notes.db").getParent(), config.sqliteGrants.toString());
        } catch (RuntimeException error) {
            platformService.close();
            throw error;
        }
        if (nativeHandle == 0) {
            platformService.close();
            throw new IllegalStateException("Could not create the native muon RPC host");
        }
        if (nativeIsHostReady(nativeHandle)) {
            rendererMetadataJson = nativeGetRendererMetadata(nativeHandle);
            nativeHostReady = true;
        }
    }

    @Override
    public void onPostMessage(
            @NonNull WebView view,
            @NonNull WebMessageCompat message,
            @NonNull Uri sourceOrigin,
            boolean isMainFrame,
            @NonNull JavaScriptReplyProxy currentReplyProxy) {
        if (!pluginEnabled || nativeHandle == 0 || !isMainFrame || !deployment.trusted(sourceOrigin.toString())) {
            return;
        }
        replyProxy = currentReplyProxy;
        if (message.getType() == WebMessageCompat.TYPE_STRING) {
            String data = message.getData();
            if (data != null && nativeReceiveText(nativeHandle, data)) replyProxy = null;
        } else if (message.getType() == WebMessageCompat.TYPE_ARRAY_BUFFER) {
            nativeReceiveBinary(nativeHandle, message.getArrayBuffer());
        }
    }

    /** Returns the short trusted-origin script installed before page code. */
    @NonNull String getDocumentStartScript() {
        if (!nativeHostReady) {
            throw new IllegalStateException("The Android native host is not ready");
        }
        return "Object.defineProperty(globalThis," +
                "'__muon_android_plugin_metadata',{" +
                "configurable:false,enumerable:false,writable:false,value:" +
                rendererMetadataJson + "});";
    }

    boolean isNativeHostReady() {
        return nativeHostReady;
    }

    @SuppressWarnings("unused")
    private void onNativeHostReady(@NonNull String metadataJson) {
        if (nativeHandle == 0 || nativeHostReady || nativeHostStartupFailed) {
            return;
        }
        rendererMetadataJson = metadataJson;
        nativeHostReady = true;
        listener.onNativeHostReady(this);
    }

    @SuppressWarnings("unused")
    private void onNativeHostStartupFailed(@NonNull String diagnostic) {
        if (nativeHandle == 0 || nativeHostReady || nativeHostStartupFailed) {
            return;
        }
        nativeHostStartupFailed = true;
        listener.onNativeHostStartupFailed(this, diagnostic);
    }

    @SuppressWarnings("unused")
    private void onNativeTextResult(@NonNull String message) {
        if (nativeHandle != 0 && replyProxy != null) {
            replyProxy.postMessage(message);
        }
    }

    @SuppressWarnings("unused")
    private void onNativeBinaryResult(@NonNull byte[] frame) {
        if (nativeHandle != 0 && replyProxy != null) {
            replyProxy.postMessage(frame);
        }
    }

    @SuppressWarnings("unused")
    private void onNativeRuntimeProbeResult(int mask) {
        String thread = Looper.myLooper() == Looper.getMainLooper() ? "main" : "other";
        nativeRuntimeProbeResults.add(thread + ":" + mask);
    }

    @SuppressWarnings("unused")
    private void onNativeRuntimeProbeSettled(boolean delivered) {
        String thread = Looper.myLooper() == Looper.getMainLooper() ? "main" : "other";
        nativeRuntimeProbeSettlements.add(thread + ":" + delivered);
    }

    @SuppressWarnings("unused")
    private static void scheduleNativeRuntimeStopCompletion() {
        if (!PROCESS_MAIN_HANDLER.post(MuonRpcBridge::completeNativeRuntimeStop)) {
            throw new IllegalStateException("The Android main Looper is exiting");
        }
    }

    private static void completeNativeRuntimeStop() {
        nativeCompleteRuntimeStop();
        NATIVE_RUNTIME_STOP_EVENTS.add(nativeGetProcessRuntimeDiagnosticsForTest());
    }

    @SuppressWarnings("unused")
    private void submitFileWork(long handle) {
        fileExecutor.execute(() -> nativeFileWork(handle));
    }

    // Release the last dispatcher lease after its current Looper callback returns.
    private static void deferDispatcherRelease(long handle) {
        PROCESS_MAIN_HANDLER.post(() -> nativeReleaseDispatcher(handle));
    }

    private static native void nativeFileWork(long handle);
    private static native void nativeReleaseDispatcher(long handle);

    private void invokePlatformFunction(
            int callId,
            @NonNull String functionPath,
            @NonNull String argumentsJson) {
        try {
            JSONArray arguments = new JSONArray(argumentsJson);
            platformService.invoke(
                    callId,
                    functionPath,
                    arguments,
                    new MuonAndroidPlatformService.Completion() {
                        @Override
                        public void completeVoid() {
                            completePlatformCall(
                                    callId, RESULT_VOID, null, false, null);
                        }

                        @Override
                        public void completeString(@NonNull String value) {
                            completePlatformCall(
                                    callId, RESULT_STRING, value, false, null);
                        }

                        @Override
                        public void completeBoolean(boolean value) {
                            completePlatformCall(
                                    callId, RESULT_BOOLEAN, null, value, null);
                        }

                        @Override
                        public void fail(@NonNull String diagnostic) {
                            completePlatformCall(
                                    callId,
                                    RESULT_VOID,
                                    null,
                                    false,
                                    diagnostic);
                        }
                    });
        } catch (JSONException error) {
            completePlatformCall(
                    callId,
                    RESULT_VOID,
                    null,
                    false,
                    "Invalid Android RPC arguments");
        }
    }

    @SuppressWarnings("unused")
    private void cancelPlatformCall(int callId) {
        platformService.cancel(callId);
    }

    @SuppressWarnings("unused")
    private void cancelAllPlatformCalls() {
        platformService.cancelAll();
    }

    private void completePlatformCall(
            int callId,
            int resultKind,
            @Nullable String stringValue,
            boolean booleanValue,
            @Nullable String error) {
        if (nativeHandle != 0) {
            nativeCompletePlatformCall(
                    nativeHandle,
                    callId,
                    resultKind,
                    stringValue,
                    booleanValue,
                    error);
        }
    }

    @SuppressWarnings("unused")
    private void scheduleNativeDelay(int callId) {
        Runnable completion = () -> {
            delayedCompletions.remove(callId);
            if (nativeHandle != 0) {
                nativeCompleteDelayedCall(nativeHandle, callId);
            }
        };
        Runnable previous = delayedCompletions.put(callId, completion);
        if (previous != null) {
            mainHandler.removeCallbacks(previous);
        }
        mainHandler.postDelayed(completion, DELAY_MILLISECONDS);
    }

    @SuppressWarnings("unused")
    private void cancelNativeDelay(int callId) {
        Runnable completion = delayedCompletions.remove(callId);
        if (completion != null) {
            mainHandler.removeCallbacks(completion);
        }
    }

    @SuppressWarnings("unused")
    private void cancelAllNativeDelays() {
        for (Runnable completion : delayedCompletions.values()) {
            mainHandler.removeCallbacks(completion);
        }
        delayedCompletions.clear();
    }

    int getNativePendingCallCount() {
        return nativeHandle == 0 ? 0 : nativeGetPendingCallCount(nativeHandle);
    }

    boolean isFullscreenForTest() {
        return platformService.isFullscreen();
    }

    MuonAndroidSystemBarsService getSystemBarsService() {
        return platformService.getSystemBarsService();
    }

    void setStarted(boolean value) { platformService.setStarted(value); }
    void setResumed(boolean value) { platformService.setResumed(value); }
    void onNotificationIntent(Intent intent) { platformService.onNotificationIntent(intent); }
    boolean onActivityResult(int code, int result, Intent data) {
        return platformService.documents.onResult(code, result, data);
    }
    int getActiveNotificationWatchCountForTest() { return platformService.getActiveNotificationWatchCount(); }

    void releasePageContext() {
        if (nativeHandle != 0) { nativeReleaseContext(nativeHandle); }
        replyProxy = null;
    }

    float getManagedZoomFactorForTest() {
        return platformService.getManagedZoomFactor();
    }

    int getFilesystemWatchCountForTest(boolean requests) {
        return nativeHandle == 0 ? 0 : nativeGetWatchCount(nativeHandle, requests);
    }

    private static native int nativeGetWatchCount(long handle, boolean requests);

    void startNativeRuntimeProbeForTest() {
        if (nativeHandle == 0) {
            throw new IllegalStateException("The native runtime session is closed");
        }
        nativeStartRuntimeProbe(nativeHandle);
    }

    void releaseNativeContextForTest() {
        if (nativeHandle != 0) {
            nativeReleaseContext(nativeHandle);
        }
    }

    void clearNativeRuntimeProbeEventsForTest() {
        nativeRuntimeProbeResults.clear();
        nativeRuntimeProbeSettlements.clear();
    }

    @Nullable String awaitNativeRuntimeProbeResultForTest(
            long timeout,
            @NonNull TimeUnit unit) throws InterruptedException {
        return nativeRuntimeProbeResults.poll(timeout, unit);
    }

    @Nullable String awaitNativeRuntimeProbeSettlementForTest(
            long timeout,
            @NonNull TimeUnit unit) throws InterruptedException {
        return nativeRuntimeProbeSettlements.poll(timeout, unit);
    }

    int getNativeRuntimeProbeResultCountForTest() {
        return nativeRuntimeProbeResults.size();
    }

    @NonNull String getNativeRuntimeDiagnosticsForTest() {
        if (nativeHandle == 0) {
            throw new IllegalStateException("The native runtime session is closed");
        }
        return nativeGetRuntimeDiagnostics(nativeHandle);
    }

    static void clearNativeRuntimeStopEventsForTest() {
        NATIVE_RUNTIME_STOP_EVENTS.clear();
    }

    @Nullable static String awaitNativeRuntimeStopForTest(
            long timeout,
            @NonNull TimeUnit unit) throws InterruptedException {
        return NATIVE_RUNTIME_STOP_EVENTS.poll(timeout, unit);
    }

    @Nullable static String awaitNativeRuntimeIdleForTest(
            long timeout,
            @NonNull TimeUnit unit) throws InterruptedException {
        long deadline = System.nanoTime() + unit.toNanos(timeout);
        while (true) {
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) {
                return null;
            }
            String diagnostics = getNativeProcessRuntimeDiagnosticsForTest(
                    remaining, TimeUnit.NANOSECONDS);
            if (diagnostics == null) {
                return null;
            }
            try {
                if ("idle".equals(new JSONObject(diagnostics).optString("runtimeState"))) {
                    return diagnostics;
                }
            } catch (JSONException ignored) {
                // A malformed diagnostic is not an idle-state confirmation.
            }

            remaining = deadline - System.nanoTime();
            if (remaining <= 0
                    || NATIVE_RUNTIME_STOP_EVENTS.poll(
                            remaining, TimeUnit.NANOSECONDS) == null) {
                return null;
            }
        }
    }

    private static @Nullable String getNativeProcessRuntimeDiagnosticsForTest(
            long timeout,
            @NonNull TimeUnit unit) throws InterruptedException {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            return nativeGetProcessRuntimeDiagnosticsForTest();
        }
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch completed = new CountDownLatch(1);
        if (!PROCESS_MAIN_HANDLER.post(() -> {
            result.set(nativeGetProcessRuntimeDiagnosticsForTest());
            completed.countDown();
        }) || !completed.await(timeout, unit)) {
            return null;
        }
        return result.get();
    }

    static boolean setNativeRuntimeStartupFaultForTest(
            @NonNull String fault,
            long timeout,
            @NonNull TimeUnit unit) throws InterruptedException {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            return nativeSetRuntimeStartupFaultForTest(fault);
        }
        AtomicBoolean result = new AtomicBoolean();
        CountDownLatch completed = new CountDownLatch(1);
        if (!PROCESS_MAIN_HANDLER.post(() -> {
            result.set(nativeSetRuntimeStartupFaultForTest(fault));
            completed.countDown();
        }) || !completed.await(timeout, unit)) {
            return false;
        }
        return result.get();
    }

    @Override
    public void close() {
        close(false);
    }

    void close(boolean preserveRuntime) {
        cancelAllNativeDelays();
        if (nativeHandle != 0) {
            nativeReleaseContext(nativeHandle);
            nativeDestroyHost(nativeHandle, preserveRuntime);
            nativeHandle = 0;
        }
        platformService.close();
        fileExecutor.shutdown();
        replyProxy = null;
    }

    private static native long nativeCreateHost(
            @NonNull MuonRpcBridge bridge, @NonNull MuonPackagedPlugin[] plugins,
            @NonNull String[] internalAllow, boolean validateMode,
            @NonNull String[] capabilityIds, @NonNull String[][] capabilityAllows, boolean notificationsEnabled,
            @NonNull String[] permissionTargets, @NonNull String configValuesJson, @NonNull String filesDirectory,
            @NonNull String databaseDirectory, @NonNull String sqliteGrants);

    private static native boolean nativeIsHostReady(long handle);

    @NonNull
    private static native String nativeGetRendererMetadata(long handle);

    private static native boolean nativeReceiveText(long handle, @NonNull String data);

    private static native void nativeReceiveBinary(long handle, @NonNull byte[] frame);

    private static native void nativeCompleteDelayedCall(long handle, int callId);

    private static native void nativeCompletePlatformCall(
            long handle,
            int callId,
            int resultKind,
            @Nullable String stringValue,
            boolean booleanValue,
            @Nullable String error);

    private static native void nativeReleaseContext(long handle);

    private static native void nativeStartRuntimeProbe(long handle);

    private static native void nativeCompleteRuntimeStop();

    @NonNull
    private static native String nativeGetProcessRuntimeDiagnosticsForTest();

    private static native boolean nativeSetRuntimeStartupFaultForTest(
            @NonNull String fault);

    @NonNull
    private static native String nativeGetRuntimeDiagnostics(long handle);

    private static native int nativeGetPendingCallCount(long handle);

    private static native void nativeDestroyHost(long handle, boolean preserveRuntime);
}
