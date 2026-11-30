/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
package dev.muon.runtime;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Arrays;
import java.util.function.Consumer;

/** Shares one Activity permission prompt between WebView and page RPC requests on the UI thread. */
final class MuonAndroidPermissions implements AutoCloseable {
    private static final String PREFIX = "muon.permissions.";
    // Process-wide codes prevent a late OS response from settling a recreated Activity's request.
    private static int nextCode = 0x4d00;
    private Activity activity;
    private final JSONObject targets;
    private boolean resumed;
    private int code;
    private Object owner;
    private String[] requested;
    private Consumer<Boolean> pending;

    MuonAndroidPermissions(Activity activity, JSONObject targets) {
        this.activity = activity;
        this.targets = targets;
    }

    void setResumed(boolean value) { resumed = value; }
    boolean foreground() {
        return resumed && activity != null && !activity.isFinishing() && !activity.isDestroyed();
    }
    boolean granted(String name) {
        return activity.checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED;
    }

    void invoke(int callId, String path, JSONArray arguments, byte[][] attachments,
            MuonAndroidPlatformService.Completion reply) {
        try {
            if (Looper.myLooper() != Looper.getMainLooper() || activity == null || activity.isDestroyed()
                    || activity.isFinishing()) throw new IllegalStateException("Permission Activity is unavailable");
            if (arguments.length() != 0 || attachments.length != 0)
                throw new IllegalArgumentException(path + " does not accept arguments");
            int end = path.lastIndexOf('.');
            if (!path.startsWith(PREFIX) || end <= PREFIX.length())
                throw new IllegalArgumentException("Unknown permission target");
            Object target = targets.opt(path.substring(PREFIX.length(), end));
            if (!(target instanceof String)) throw new IllegalArgumentException("Unknown permission target");
            String name = (String)target;
            String method = path.substring(end + 1);
            boolean requesting = method.equals("request");
            if (!requesting && !method.equals("getState")) throw new IllegalArgumentException("Unknown permission operation");
            if (requesting) requireForeground();
            if (Build.VERSION.SDK_INT < 33 && Manifest.permission.POST_NOTIFICATIONS.equals(name)) {
                reply.completeString("not-required");
                return;
            }
            String[] declared = activity.getPackageManager().getPackageInfo(activity.getPackageName(),
                    PackageManager.GET_PERMISSIONS).requestedPermissions;
            if (declared == null || !Arrays.asList(declared).contains(name))
                throw new IllegalArgumentException("Permission is not declared: " + name);
            boolean allowed = granted(name);
            if (!requesting || allowed) {
                reply.completeString(allowed ? "granted" : "denied");
                return;
            }
            request(callId, new String[]{ name }, completed -> {
                if (completed) reply.completeString(granted(name) ? "granted" : "denied");
                else reply.fail("permission_request_interrupted");
            });
        } catch (RuntimeException | PackageManager.NameNotFoundException error) { reply.fail(error.toString()); }
    }

    private void requireForeground() {
        if (!foreground()) throw new IllegalStateException("Permission requests require a foreground Activity");
    }

    void request(Object owner, String[] names, Consumer<Boolean> completion) {
        requireForeground();
        if (code != 0) throw new IllegalStateException("A permission request is pending");
        if (nextCode == Integer.MAX_VALUE) throw new IllegalStateException("Permission request identifiers exhausted");
        code = nextCode++;
        this.owner = owner;
        requested = names;
        pending = completion;
        try { activity.requestPermissions(names, code); }
        catch (RuntimeException error) {
            code = 0;
            clearCallback();
            throw error;
        }
    }

    boolean completed(int requestCode, String[] names, int[] results) {
        if (code == 0 || code != requestCode) return false;
        code = 0;
        Consumer<Boolean> completion = pending;
        String[] expected = requested;
        clearCallback();
        // Empty arrays indicate an interrupted interaction. OS grants are read again by the caller.
        if (completion != null) completion.accept(names.length != 0 && names.length == results.length
                && Arrays.asList(names).containsAll(Arrays.asList(expected)));
        return true;
    }

    private void clearCallback() { owner = null; requested = null; pending = null; }
    void cancel(Object cancelled) {
        if (cancelled.equals(owner)) clearCallback();
        // Android owns the dialog. Reserve its code until the callback even after navigation.
    }
    void cancelRpcCalls() {
        if (owner instanceof Integer) clearCallback();
    }
    @Override public void close() {
        clearCallback();
        resumed = false;
        code = 0;
        activity = null;
    }
}
