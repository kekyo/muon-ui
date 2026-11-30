/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
package dev.muon.runtime;

import android.Manifest;
import android.os.Build;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

/** Owns WebView geolocation continuations and retries a hosted page after Android grants LAN access. */
final class MuonWebPermissions extends WebChromeClient {
    private final MuonAndroidPermissions permissions;
    private final WebView view;
    private final MuonWebDeployment deployment;
    private final Runnable retry;
    private String requestingOrigin;
    private GeolocationPermissions.Callback location;

    MuonWebPermissions(MuonAndroidPermissions permissions, WebView view, MuonWebDeployment deployment, Runnable retry) {
        this.permissions = permissions;
        this.view = view;
        this.deployment = deployment;
        this.retry = retry;
    }

    private boolean hasLocation() {
        for (String name : deployment.locationPermissions) if (permissions.granted(name)) return true;
        return false;
    }
    @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
        if (location != null || !permissions.foreground() || !deployment.trusted(origin)
                || !deployment.trusted(view.getUrl()) || deployment.locationPermissions.length == 0) {
            callback.invoke(origin, false, false);
            return;
        }
        if (hasLocation()) { callback.invoke(origin, true, false); return; }
        requestingOrigin = origin;
        location = callback;
        try {
            permissions.request(callback, deployment.locationPermissions,
                    completed -> completeLocation(completed && hasLocation() && deployment.trusted(view.getUrl())));
        } catch (RuntimeException error) { completeLocation(false); }
    }
    @Override public void onGeolocationPermissionsHidePrompt() { completeLocation(false); }
    void cancelPage() {
        completeLocation(false);
        permissions.cancel(retry);
    }
    private void completeLocation(boolean allow) {
        GeolocationPermissions.Callback reply = location;
        String origin = requestingOrigin;
        location = null;
        requestingOrigin = null;
        if (reply != null) {
            permissions.cancel(reply);
            reply.invoke(origin, allow, false);
        }
    }

    boolean needsNetworkPermission() {
        return Build.VERSION.SDK_INT >= 37 && deployment.localNetworkPermission
                && !permissions.granted(Manifest.permission.ACCESS_LOCAL_NETWORK);
    }
    void requestNetwork() {
        if (!permissions.foreground() || !needsNetworkPermission()) return;
        try {
            permissions.request(retry, new String[]{Manifest.permission.ACCESS_LOCAL_NETWORK}, completed -> {
                if (completed && !needsNetworkPermission()) retry.run();
            });
        } catch (RuntimeException error) { /* The error screen remains available for a later retry. */ }
    }
}
