/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

package dev.muon.runtime;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

/** Hosts the packaged application using the Muon Android runtime. */
public final class MuonAppActivity extends Activity {
    private MuonWebViewHost host;

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        host = new MuonWebViewHost(this, new MuonWebViewHost.Listener() {
            @Override public void beforePageLoad(@NonNull WebView view, @NonNull MuonRpcBridge bridge) {}
            @Override public void pageFinished(@NonNull String url) {}
            @Override public void mainFrameHttpError(int status) {}
            @Override public void startupFailed(@NonNull String diagnostic) {}
        });
        try {
            host.start(MuonAppConfig.readAsset(this, "muon/renderer.js"), MuonAppConfig.load(this));
        } catch (RuntimeException error) {
            host.showFailure(error.getMessage() == null
                    ? "Muon renderer is unavailable" : error.getMessage());
        }
    }

    @Override protected void onStart() {
        super.onStart();
        if (host != null) host.setStarted(true);
    }

    @Override protected void onStop() {
        if (host != null) host.setStarted(false);
        super.onStop();
    }

    @Override protected void onResume() {
        super.onResume();
        if (host != null) { host.setResumed(true); }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (host != null) { host.onNotificationIntent(intent); }
    }

    @Override protected void onPause() {
        if (host != null) { host.setResumed(false); }
        super.onPause();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (host == null || !host.onActivityResult(code, result, data))
            super.onActivityResult(code, result, data);
    }

    @Override public void onRequestPermissionsResult(int code, @NonNull String[] permissions,
            @NonNull int[] results) {
        if (host == null || !host.onRequestPermissionsResult(code, permissions, results)) {
            super.onRequestPermissionsResult(code, permissions, results);
        }
    }

    @Override
    @Nullable public Object onRetainNonConfigurationInstance() {
        // Only immutable requested settings survive a configuration change; a fresh
        // process always starts from the packaged configuration.
        return host == null ? null : host.retainRequestedState();
    }

    @Override
    protected void onDestroy() {
        if (host != null) { host.close(isChangingConfigurations()); host = null; }
        super.onDestroy();
    }
}
