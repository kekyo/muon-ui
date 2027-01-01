/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

package dev.muon.runtime;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.webkit.WebViewCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.util.Map;
import java.util.TreeMap;

/** Performs Android operations selected by the CEF-independent RPC host. */
final class MuonAndroidPlatformService implements AutoCloseable {
    interface Completion {
        void completeVoid();

        void completeString(@NonNull String value);

        void completeBoolean(boolean value);


        void fail(@NonNull String diagnostic);
    }

    private static final float ZOOM_STEP = 1.2f;
    private static final float MINIMUM_ZOOM = 0.25f;
    private static final float MAXIMUM_ZOOM = 5.0f;

    private Activity activity;
    final MuonDocuments documents;
    private final MuonActivation activation;
    private WebView webView;
    private final MuonAndroidSystemBarsService systemBarsService;
    private final MuonAndroidSettingsService settingsService;
    private final MuonAndroidPermissions permissions;
    private final MuonAndroidNotificationService notificationService;
    private MuonServiceClient serviceClient;
    private final boolean servicesConfigured;
    // All host lifecycle calls and platform requests run on the main thread.
    private static final java.util.Set<MuonAndroidPlatformService> windows =
            java.util.Collections.newSetFromMap(new java.util.WeakHashMap<>());
    private android.app.AlertDialog originDialog;
    private boolean started;
    private boolean resumed;
    private float managedZoomFactor = 1.0f;

    MuonAndroidPlatformService(
            @NonNull Activity activity,
            @NonNull WebView webView,
            @NonNull MuonAppConfig config, @NonNull MuonAndroidPermissions permissions,
            @NonNull MuonDocuments documents) {
        this.documents = documents;
        activation = new MuonActivation(config);
        this.permissions = permissions;
        this.activity = activity;
        this.webView = webView;
        Object retained = activity.getLastNonConfigurationInstance();
        systemBarsService = new MuonAndroidSystemBarsService(activity.getWindow(),
                activity.getResources().getDisplayMetrics().density,
                config.systemBars,
                retained instanceof String ? (String) retained : null);
        notificationService = new MuonAndroidNotificationService(activity, config);
        settingsService = new MuonAndroidSettingsService(activity, notificationService::hasChannel);
        serviceClient = new MuonServiceClient(activity);
        servicesConfigured = config.servicesConfigured;
        if (servicesConfigured) serviceClient.activate();
        windows.add(this);
    }

    void invoke(
            int callId,
            @NonNull String functionPath,
            @NonNull JSONArray arguments,
            @NonNull Completion completion) {
        if (activity == null || webView == null) {
            completion.fail("Android platform service was released");
            return;
        }
        if (functionPath.equals("muon.share.send")) {
            documents.invoke(callId, "send", arguments, completion);
            return;
        }
        if (functionPath.equals("muon.share.getCapabilities")) {
            completion.completeString(activation.shareCapabilities());
            return;
        }
        if (functionPath.equals("muon.activation.getCapabilities")) {
            completion.completeString(activation.launchCapabilities());
            return;
        }
        if (functionPath.startsWith("muon.activation.")) {
            documents.invoke(callId, functionPath.substring("muon.activation.".length()), arguments, completion);
            return;
        }
        if (functionPath.startsWith("muon.documents.")) {
            documents.invoke(callId, functionPath.substring("muon.documents.".length()), arguments, completion);
            return;
        }
        if (functionPath.startsWith("muon.services.")) {
            invokeService(functionPath, arguments, completion);
            return;
        }
        if (functionPath.startsWith("muon.android.systemBars.")) {
            systemBarsService.invoke(callId, functionPath, arguments, completion);
            return;
        }
        if (functionPath.startsWith("muon.android.settings.")) {
            settingsService.invoke(functionPath, arguments, completion);
            return;
        }
        if (functionPath.startsWith("muon.permissions.")) {
            permissions.invoke(callId, functionPath, arguments, completion);
            return;
        }
        if (functionPath.startsWith("muon.notifications.") || functionPath.startsWith("muon.android.notifications.")) {
            notificationService.invoke(callId, functionPath, arguments, completion);
            return;
        }
        if (arguments.length() != 0) {
            completion.fail(functionPath + " does not accept arguments");
            return;
        }

        try {
            switch (functionPath) {
                case "muon.app.getState":
                case "muon.app.watchState":
                    int visible = 0;
                    boolean active = false;
                    for (MuonAndroidPlatformService window : windows) {
                        if (window.started) ++visible;
                        active |= window.resumed;
                    }
                    completion.completeString(new JSONObject().put("windowCount", windows.size())
                            .put("visibleWindowCount", visible).put("foreground", visible > 0)
                            .put("active", active).toString());
                    return;
                case "muon.app.getCapabilities":
                    completion.completeString(new JSONObject().put("suspending", true)
                            .put("resumed", true).put("memoryPressure", false).toString());
                    return;
                case "muon.environments.getVariables":
                    completion.completeString(createEnvironmentVariables().toString());
                    return;
                case "muon.environments.getRuntimeInfo":
                    completion.completeString(createRuntimeInfo().toString());
                    return;
                case "muon.browser.reload":
                    webView.reload();
                    completion.completeVoid();
                    return;
                case "muon.browser.toggleFullscreen":
                    systemBarsService.setFullscreen(!systemBarsService.isFullscreen());
                    completion.completeVoid();
                    return;
                case "muon.browser.enterFullscreen":
                    systemBarsService.setFullscreen(true);
                    completion.completeVoid();
                    return;
                case "muon.browser.exitFullscreen":
                    systemBarsService.setFullscreen(false);
                    completion.completeVoid();
                    return;
                case "muon.browser.zoomIn":
                    setManagedZoom(Math.min(MAXIMUM_ZOOM, managedZoomFactor * ZOOM_STEP));
                    completion.completeVoid();
                    return;
                case "muon.browser.zoomOut":
                    setManagedZoom(Math.max(MINIMUM_ZOOM, managedZoomFactor / ZOOM_STEP));
                    completion.completeVoid();
                    return;
                case "muon.browser.resetZoom":
                    setManagedZoom(1.0f);
                    completion.completeVoid();
                    return;
                case "muon.browser.getFileDragCapabilities":
                    String unsupported = "{\"state\":\"unsupported\",\"reason\":\"Use the Android document picker\"}";
                    completion.completeString("{\"receive\":" + unsupported + ",\"send\":" + unsupported + "}");
                    return;
                case "muon.browser.close":
                    activity.finish();
                    completion.completeVoid();
                    return;
                default:
                    completion.fail("Unknown Android platform function: " + functionPath);
            }
        } catch (JSONException | RuntimeException error) {
            String message = error.getMessage();
            completion.fail(message == null ? error.getClass().getSimpleName() : message);
        }
    }

    void cancel(int callId) {
        documents.cancel(callId);
        systemBarsService.cancel(callId);
        permissions.cancel(callId);
        notificationService.cancel(callId);
    }

    void cancelAll() {
        documents.clear();
        systemBarsService.cancelAll();
        permissions.cancelRpcCalls();
        if (originDialog != null) { originDialog.dismiss(); originDialog = null; }
        notificationService.cancelAll();
        serviceClient.close();
        if (activity != null) {
            serviceClient = new MuonServiceClient(activity);
            serviceClient.setResumed(resumed);
        }
    }

    private void requestHttpOrigin(JSONObject command, Completion completion) {
        MuonServiceClient owner = serviceClient;
        owner.invoke("checkHttpOrigin", command, new MuonServiceClient.Completion() {
            @Override public void complete(JSONObject result) {
                if (owner != serviceClient || activity == null || !resumed || originDialog != null) {
                    completion.fail("HTTP confirmation is unavailable");
                    return;
                }
                String origin = result.optString("origin");
                String id = command.optString("serviceId");
                Runnable deny = () -> {
                    try {
                        completion.completeString(result.put("approved", false).put("persistent", false).toString());
                    } catch (JSONException error) { completion.fail(error.toString()); }
                };
                android.content.DialogInterface.OnClickListener allow = (dialog, which) -> {
                    if (owner != serviceClient || !resumed) { deny.run(); return; }
                    String action = which == android.content.DialogInterface.BUTTON_NEUTRAL
                            ? "persistHttpOrigin" : "approveHttpOrigin";
                    owner.invoke(action, command, new MuonServiceClient.Completion() {
                        @Override public void complete(JSONObject answer) { completion.completeString(answer.toString()); }
                        @Override public void fail(String error) { completion.fail(error); }
                    });
                };
                originDialog = new android.app.AlertDialog.Builder(activity)
                        .setTitle("Service network access")
                        .setMessage("Allow service " + id + " to access all paths on " + origin + "?")
                        .setNegativeButton("Deny", (dialog, which) -> deny.run())
                        .setOnCancelListener(dialog -> deny.run())
                        .setPositiveButton("Allow for this session", allow)
                        .setNeutralButton("Always allow", allow)
                        .create();
                originDialog.setOnDismissListener(dialog -> { if (originDialog == dialog) originDialog = null; });
                originDialog.show();
            }
            @Override public void fail(String error) { completion.fail(error); }
        });
    }

    private void invokeService(String path, JSONArray arguments, Completion completion) {
        try {
            if (arguments.length() != 1 || !(arguments.get(0) instanceof String))
                throw new IllegalArgumentException(path + " requires one JSON string");
            JSONTokener parser = new JSONTokener(arguments.getString(0));
            Object value = parser.nextValue();
            if (!(value instanceof JSONObject) || parser.nextClean() != 0)
                throw new IllegalArgumentException("Service arguments must be a JSON object");
            JSONObject command = (JSONObject)value;
            String operation = path.substring("muon.services.".length());
            if (operation.equals("requestHttpOrigin")) {
                if (command.length() != 2 || !(command.get("serviceId") instanceof String) ||
                        !(command.get("origin") instanceof String)) throw new IllegalArgumentException("Invalid origin request");
                requestHttpOrigin(command, completion);
                return;
            }
            if (!operation.equals("acquire") && !operation.equals("release") && !operation.equals("getState")
                    && !operation.equals("getApprovedHttpOrigins") && !operation.equals("revokeHttpOrigin")
                    && !operation.equals("setAutostart") && !operation.equals("watchState") && !operation.equals("rpc"))
                throw new IllegalArgumentException("Unknown service operation");
            java.util.Iterator<String> keys = command.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                if (!key.equals("serviceId") && !(operation.equals("release")
                        && (key.equals("refId") || key.equals("generation")))
                        && !(operation.equals("setAutostart") && key.equals("enabled"))
                        && !(operation.equals("revokeHttpOrigin") && key.equals("origin"))
                        && !(operation.equals("rpc") && (key.equals("refId") || key.equals("generation")
                                || key.equals("action") || key.equals("payload")))
                        && !(operation.equals("watchState") && (key.equals("operation") || key.equals("token"))))
                    throw new IllegalArgumentException("Unknown service argument: " + key);
            }
            serviceClient.invoke(operation, command, new MuonServiceClient.Completion() {
                @Override public void complete(JSONObject result) { completion.completeString(result.toString()); }
                @Override public void completeJson(String result) { completion.completeString(result); }
                @Override public void fail(String error) { completion.fail(error); }
            });
        } catch (JSONException | RuntimeException error) { completion.fail(error.toString()); }
    }

    private static void broadcastState(String type) {
        for (MuonAndroidPlatformService window : windows) {
            if (window.webView != null) window.webView.evaluateJavascript(
                    "dispatchEvent(new CustomEvent('muon-app-state-change',{detail:" +
                            JSONObject.quote(type) + "}))", null);
        }
    }

    void setStarted(boolean value) {
        if (value == started) return;
        started = value;
        boolean visible = false;
        for (MuonAndroidPlatformService window : windows) visible |= window.started;
        broadcastState(visible ? "changed" : "suspending");
    }

    void setResumed(boolean value) {
        settingsService.setResumed(value);
        boolean previouslyActive = false;
        for (MuonAndroidPlatformService window : windows) previouslyActive |= window.resumed;
        resumed = value;
        broadcastState(value && !previouslyActive ? "resumed" : "changed");
        serviceClient.setResumed(value);
        if (value && servicesConfigured) serviceClient.activate();
    }

    void onNotificationIntent(Intent intent) {
        if (activation.accept(intent)) {
            for (MuonAndroidPlatformService window : windows)
                if (window.webView != null) window.webView.evaluateJavascript(
                        "dispatchEvent(new Event('muon-activation-change'))", null);
        }
        notificationService.onNotificationIntent(intent);
    }
    int getActiveNotificationWatchCount() { return notificationService.getActiveWatchCount(); }

    MuonAndroidSystemBarsService getSystemBarsService() { return systemBarsService; }

    boolean isFullscreen() {
        return systemBarsService.isFullscreen();
    }

    float getManagedZoomFactor() {
        return managedZoomFactor;
    }

    @Override
    public void close() {
        if (originDialog != null) { originDialog.dismiss(); originDialog = null; }
        windows.remove(this);
        broadcastState("changed");
        documents.clear();
        systemBarsService.close();
        settingsService.close();
        notificationService.close();
        serviceClient.close();
        activity = null;
        webView = null;
    }

    @NonNull private JSONObject createEnvironmentVariables() throws JSONException {
        JSONObject result = new JSONObject();
        for (Map.Entry<String, String> entry :
                new TreeMap<>(System.getenv()).entrySet()) {
            result.put(entry.getKey(), entry.getValue());
        }
        return result;
    }

    @NonNull private JSONObject createRuntimeInfo() throws JSONException {
        PackageInfo webViewPackage = WebViewCompat.getCurrentWebViewPackage(activity);
        String packageName = webViewPackage == null ? "" : webViewPackage.packageName;
        String versionName = webViewPackage == null ? "" : webViewPackage.versionName;
        String abi = Build.SUPPORTED_ABIS.length == 0 ? "" : Build.SUPPORTED_ABIS[0];

        JSONObject result = new JSONObject();
        result.put("backend", "android-webview");
        result.put("os", "android");
        result.put("osVersion", Build.VERSION.RELEASE);
        result.put("apiLevel", Build.VERSION.SDK_INT);
        result.put("abi", abi);
        result.put("applicationId", activity.getPackageName());
        try {
            PackageInfo application = activity.getPackageManager().getPackageInfo(
                    activity.getPackageName(), 0);
            result.put("applicationVersion", application.versionName);
        } catch (PackageManager.NameNotFoundException error) {
            throw new IllegalStateException("Installed application metadata is unavailable", error);
        }
        result.put("webViewPackage", packageName == null ? "" : packageName);
        result.put("webViewVersion", versionName == null ? "" : versionName);
        return result;
    }

    private void setManagedZoom(float value) {
        if (value == managedZoomFactor) {
            return;
        }
        webView.zoomBy(value / managedZoomFactor);
        managedZoomFactor = value;
    }
}
