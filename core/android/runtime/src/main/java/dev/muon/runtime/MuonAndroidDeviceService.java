/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
package dev.muon.runtime;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import org.json.JSONArray;
import org.json.JSONException;
import java.util.UUID;

/** Page-owned USB permission prompts. Listing devices never creates a recording service. */
final class MuonAndroidDeviceService implements AutoCloseable {
    private final Activity activity;
    private boolean resumed;
    private int usbCall;
    private MuonAndroidPlatformService.Completion usbReply;
    private BroadcastReceiver usbReceiver;
    private PendingIntent usbIntent;

    MuonAndroidDeviceService(Activity activity) { this.activity = activity; }
    void setResumed(boolean value) { resumed = value; }

    private void requireForeground() {
        if (!resumed || activity.isFinishing() || activity.isDestroyed())
            throw new IllegalStateException("Permission requests require a foreground Activity");
    }

    void invoke(int call, String path, JSONArray args, byte[][] attachments, MuonAndroidPlatformService.Completion reply) {
        try {
            if (attachments.length != 0) throw new IllegalArgumentException("Unexpected binary argument");
            if (path.equals("muon.android.usb.listDevices")) {
                if (args.length() != 0) throw new IllegalArgumentException("Expected no arguments");
                reply.completeString(MuonUsbDeviceProvider.list(activity));
                return;
            }
            if (args.length() != 1 || !(args.get(0) instanceof String))
                throw new IllegalArgumentException("Expected one string argument");
            String argument = args.getString(0);
            if (path.equals("muon.android.usb.requestPermission")) {
                requestUsb(call, argument, reply);
                return;
            }
            throw new IllegalArgumentException("Unknown USB operation: " + path);
        } catch (RuntimeException | JSONException error) { reply.fail(error.toString()); }
    }

    private void requestUsb(int call, String id, MuonAndroidPlatformService.Completion reply) {
        requireForeground();
        if (usbReceiver != null) throw new IllegalStateException("A permission request is pending");
        UsbManager manager = activity.getSystemService(UsbManager.class);
        UsbDevice device = MuonUsbDeviceProvider.resolve(activity, id);
        if (manager.hasPermission(device)) { reply.completeString("true"); return; }
        String action = activity.getPackageName() + ".muon.USB_PERMISSION." + UUID.randomUUID();
        IntentFilter filter = new IntentFilter(action);
        filter.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent intent) {
                boolean detached = UsbManager.ACTION_USB_DEVICE_DETACHED.equals(intent.getAction());
                if (detached) {
                    UsbDevice removed = IntentCompat.getParcelableExtra(intent, UsbManager.EXTRA_DEVICE, UsbDevice.class);
                    if (!device.equals(removed)) return;
                } else if (!action.equals(intent.getAction())) return;
                MuonAndroidPlatformService.Completion pending = usbReply;
                clearUsb();
                if (pending == null) return;
                if (detached) { pending.fail("usb_disconnected"); return; }
                try { pending.completeString(Boolean.toString(manager.hasPermission(MuonUsbDeviceProvider.resolve(activity, id)))); }
                catch (RuntimeException error) { pending.fail(error.toString()); }
            }
        };
        ContextCompat.registerReceiver(activity, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        usbReceiver = receiver;
        usbCall = call;
        usbReply = reply;
        try {
            // Read the actual OS grant on callback; no mutable fill-in extras are needed.
            usbIntent = PendingIntent.getBroadcast(activity, 0, new Intent(action).setPackage(activity.getPackageName()),
                    PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE);
            manager.requestPermission(device, usbIntent);
        } catch (RuntimeException error) { clearUsb(); throw error; }
    }

    private void clearUsb() {
        if (usbReceiver != null) activity.unregisterReceiver(usbReceiver);
        if (usbIntent != null) usbIntent.cancel();
        usbReceiver = null;
        usbIntent = null;
        usbReply = null;
    }

    void cancel(int callId) {
        if (callId == usbCall) clearUsb();
    }
    void cancelAll() { clearUsb(); }
    @Override public void close() { cancelAll(); resumed = false; }
}
