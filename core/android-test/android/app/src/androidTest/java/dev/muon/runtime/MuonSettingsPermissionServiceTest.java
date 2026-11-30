/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

package dev.muon.runtime;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.accessibilityservice.AccessibilityService;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Verifies settings and permission boundaries without requiring a recent WebView. */
@RunWith(AndroidJUnit4.class)
public final class MuonSettingsPermissionServiceTest {
    @Test public void observesCurrentUsbAttachmentsBeforeServiceStartup() throws Exception {
        try (ActivityScenario<MuonWindowActivity> scenario = ActivityScenario.launch(MuonWindowActivity.class)) {
            Result listed = new Result(), detached = new Result();
            scenario.onActivity(activity -> {
                try (MuonAndroidDeviceService service = new MuonAndroidDeviceService(activity)) {
                    service.setResumed(true);
                    service.invoke(3, "muon.android.usb.listDevices", new JSONArray(), new byte[0][], listed);
                    service.invoke(4, "muon.android.usb.requestPermission",
                            new JSONArray().put("expired-attachment"), new byte[0][], detached);
                }
            });
            JSONArray devices = new JSONArray(listed.await());
            for (int i = 0; i < devices.length(); i++) {
                JSONObject device = devices.getJSONObject(i);
                assertFalse(device.getString("connectionId").isEmpty());
                assertFalse(device.has("fileDescriptor"));
                assertNotNull(device.getJSONArray("interfaceClasses"));
            }
            assertTrue(detached.await().contains("usb_disconnected"));
        }
    }

    @Test public void honorsOnlyRegisteredAndDeclaredPermissions() throws Exception {
        try (ActivityScenario<MuonWindowActivity> scenario = ActivityScenario.launch(MuonWindowActivity.class)) {
            Result granted = new Result(), undeclared = new Result(), unknown = new Result();
            JSONObject targets = new JSONObject().put("network", "android.permission.INTERNET")
                    .put("microphone", "android.permission.RECORD_AUDIO");
            scenario.onActivity(activity -> {
                try (MuonAndroidPermissions permissions = new MuonAndroidPermissions(activity, targets)) {
                    permissions.setResumed(true);
                    permissions.invoke(1, "muon.permissions.network.request", new JSONArray(), new byte[0][], granted);
                    permissions.invoke(2, "muon.permissions.microphone.getState", new JSONArray(), new byte[0][], undeclared);
                    permissions.invoke(3, "muon.permissions.unknown.request", new JSONArray(), new byte[0][], unknown);
                }
            });
            assertEquals("granted", granted.await());
            assertTrue(undeclared.await().contains("not declared"));
            assertTrue(unknown.await().contains("Unknown permission target"));
        }
    }

    @Test public void observesForegroundAccelerationAndReleasesItWithTheDocument() throws Exception {
        try (ActivityScenario<MuonWindowActivity> scenario = ActivityScenario.launch(MuonWindowActivity.class)) {
            AtomicReference<MuonAndroidAccelerometer> sensor = new AtomicReference<>();
            Result start = new Result(), sample = new Result(), resumed = new Result(), stopped = new Result();
            scenario.onActivity(activity -> {
                sensor.set(new MuonAndroidAccelerometer(activity));
                sensor.get().invoke(1, "muon.android.accelerometer.start", new JSONArray(), new byte[0][], start);
            });
            JSONObject initial = new JSONObject(start.await());
            assertEquals("suspended", initial.getJSONObject("status").getString("state"));
            scenario.onActivity(activity -> {
                sensor.get().setResumed(true);
                sensor.get().invoke(2, "muon.android.accelerometer.getState", new JSONArray(), new byte[0][], resumed);
            });
            JSONObject active = new JSONObject(resumed.await());
            if (active.getJSONObject("status").getString("state").equals("active")) {
                long revision = active.getLong("revision");
                scenario.onActivity(activity -> sensor.get().invoke(3, "muon.android.accelerometer.waitForChange",
                        new JSONArray().put(revision), new byte[0][], sample));
                JSONObject reading = new JSONObject(sample.await()).getJSONObject("sample");
                assertTrue(reading.getLong("elapsedUs") > 0);
                assertTrue(reading.getLong("receivedElapsedUs") >= reading.getLong("elapsedUs"));
                assertTrue(Double.isFinite(reading.getDouble("z")));
            } else {
                assertEquals("unavailable", active.getJSONObject("status").getString("state"));
            }
            Result suspended = new Result();
            scenario.onActivity(activity -> {
                sensor.get().setResumed(false);
                sensor.get().invoke(4, "muon.android.accelerometer.getState", new JSONArray(), new byte[0][], suspended);
                sensor.get().releasePage();
                sensor.get().setResumed(true);
                sensor.get().invoke(5, "muon.android.accelerometer.getState", new JSONArray(), new byte[0][], stopped);
            });
            assertEquals("suspended", new JSONObject(suspended.await()).getJSONObject("status").getString("state"));
            assertEquals("stopped", new JSONObject(stopped.await()).getJSONObject("status").getString("state"));
        }
    }

    private static final class Result implements MuonAndroidPlatformService.Completion {
        final LinkedBlockingQueue<String> values = new LinkedBlockingQueue<>();
        @Override public void completeVoid() { values.add("void"); }
        @Override public void completeString(@NonNull String value) { values.add(value); }
        @Override public void fail(@NonNull String diagnostic) { values.add("error:" + diagnostic); }
        @Override public void completeUnsignedInteger(long value) { throw new AssertionError("Unexpected integer result"); }
        @Override public void completeBoolean(boolean value) { values.add(Boolean.toString(value)); }
        @Override public void completeBinary(@NonNull byte[] value) { throw new AssertionError("Unexpected binary result"); }
        String await() throws InterruptedException {
            String value = values.poll(30, TimeUnit.SECONDS);
            assertNotNull("Platform call must settle", value);
            return value;
        }
    }

    @Test
    public void refusesBackgroundSettingsLaunchesWhileAllowingAvailabilityChecks() throws Exception {
        try (ActivityScenario<MuonWindowActivity> scenario = ActivityScenario.launch(MuonWindowActivity.class)) {
            AtomicReference<MuonAndroidSettingsService> service = new AtomicReference<>();
            Result available = new Result();
            Result opened = new Result();
            scenario.onActivity(activity -> {
                service.set(new MuonAndroidSettingsService(activity, id -> false));
                service.get().invoke("muon.android.settings.isAvailable",
                        new JSONArray().put("{\"target\":\"app-details\"}"), new byte[0][], available);
                service.get().invoke("muon.android.settings.open",
                        new JSONArray().put("{\"target\":\"app-details\"}"), new byte[0][], opened);
                service.get().close();
            });
            assertEquals("true", available.await());
            String result = opened.await();
            assertTrue(result, result.contains("foreground Activity"));
        }
    }

    @Test
    public void usesOnlyAnExplicitFallbackForOlderNotificationSettings() throws Exception {
        try (ActivityScenario<MuonWindowActivity> scenario = ActivityScenario.launch(MuonWindowActivity.class)) {
            AtomicReference<MuonAndroidSettingsService> service = new AtomicReference<>();
            Result available = new Result();
            scenario.onActivity(activity -> {
                service.set(new MuonAndroidSettingsService(activity, id -> false));
                service.get().setResumed(true);
                service.get().invoke("muon.android.settings.isAvailable",
                        new JSONArray().put("{\"target\":\"notifications\"}"), new byte[0][], available);
            });
            assertEquals(Boolean.toString(Build.VERSION.SDK_INT >= 26), available.await());
            if (Build.VERSION.SDK_INT < 26) {
                Result unavailable = new Result();
                scenario.onActivity(activity -> service.get().invoke("muon.android.settings.open",
                        new JSONArray().put("{\"target\":\"notifications\"}"), new byte[0][], unavailable));
                assertTrue(unavailable.await().startsWith("error:"));
            }
            Result opened = new Result();
            var automation = InstrumentationRegistry.getInstrumentation().getUiAutomation();
            Semaphore changes = new Semaphore(0);
            // Accessibility callbacks run on the main thread; only signal from them.
            automation.setOnAccessibilityEventListener(event -> changes.release());
            try {
                scenario.onActivity(activity -> service.get().invoke("muon.android.settings.open",
                        new JSONArray().put("{\"target\":\"notifications\",\"fallback\":\"app-details\"}"),
                        new byte[0][], opened));
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
                while (true) {
                    var root = automation.getRootInActiveWindow();
                    if (root != null && "com.android.settings".contentEquals(root.getPackageName())) { break; }
                    long remaining = deadline - System.nanoTime();
                    assertTrue("Settings must actually appear", remaining > 0
                            && changes.tryAcquire(remaining, TimeUnit.NANOSECONDS));
                }
            } finally {
                automation.setOnAccessibilityEventListener(null);
            }
            JSONObject result = new JSONObject(opened.await());
            assertEquals("notifications", result.getString("requestedTarget"));
            assertEquals(Build.VERSION.SDK_INT < 26 ? "app-details" : "notifications", result.getString("target"));
            assertEquals(Build.VERSION.SDK_INT < 26, result.getBoolean("fallbackUsed"));
            var instrumentation = InstrumentationRegistry.getInstrumentation();
            var returned = instrumentation.addMonitor(MuonWindowActivity.class.getName(), null, false);
            try {
                assertTrue(automation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK));
                assertNotNull("Back must return to the caller before the scenario closes",
                        instrumentation.waitForMonitorWithTimeout(returned, 30000));
            } finally { instrumentation.removeMonitor(returned); }
            scenario.onActivity(activity -> service.get().close());
            Result closed = new Result();
            scenario.onActivity(activity -> service.get().invoke("muon.android.settings.isAvailable",
                    new JSONArray().put("{\"target\":\"app-details\"}"), new byte[0][], closed));
            assertTrue(closed.await().startsWith("error:"));
        }
    }

    @Test
    public void opensKnownChannelSettingsAndRequiresExplicitFallbackOnOlderAndroid() throws Exception {
        try (ActivityScenario<MuonWindowActivity> scenario = ActivityScenario.launch(MuonWindowActivity.class)) {
            AtomicReference<MuonAndroidNotificationService> notifications = new AtomicReference<>();
            AtomicReference<MuonAndroidSettingsService> settings = new AtomicReference<>();
            Result available = new Result();
            Result unknown = new Result();
            scenario.onActivity(activity -> {
                notifications.set(new MuonAndroidNotificationService(activity, MuonAppConfig.load(activity)));
                settings.set(new MuonAndroidSettingsService(activity, notifications.get()::hasChannel));
                settings.get().setResumed(true);
                settings.get().invoke("muon.android.settings.isAvailable", new JSONArray().put(
                        "{\"target\":\"notification-channel\",\"channelId\":\"general\"}"), new byte[0][], available);
                settings.get().invoke("muon.android.settings.isAvailable", new JSONArray().put(
                        "{\"target\":\"notification-channel\",\"channelId\":\"missing-channel\"}"), new byte[0][], unknown);
            });
            assertEquals(Boolean.toString(Build.VERSION.SDK_INT >= 26), available.await());
            assertEquals("false", unknown.await());
            Result rejected = new Result();
            scenario.onActivity(activity -> settings.get().invoke("muon.android.settings.open", new JSONArray().put(
                    "{\"target\":\"notification-channel\",\"channelId\":\"missing-channel\"}"), new byte[0][], rejected));
            assertTrue(rejected.await().contains("unavailable"));
            var automation = InstrumentationRegistry.getInstrumentation().getUiAutomation();
            Semaphore changes = new Semaphore(0);
            automation.setOnAccessibilityEventListener(event -> changes.release());
            Result opened = new Result();
            try {
                scenario.onActivity(activity -> settings.get().invoke("muon.android.settings.open", new JSONArray().put(
                        "{\"target\":\"notification-channel\",\"channelId\":\"general\",\"fallback\":\"app-details\"}"), new byte[0][], opened));
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
                while (true) {
                    var root = automation.getRootInActiveWindow();
                    if (root != null && "com.android.settings".contentEquals(root.getPackageName())) { break; }
                    long remaining = deadline - System.nanoTime();
                    assertTrue("Channel settings or the explicit fallback must appear", remaining > 0
                            && changes.tryAcquire(remaining, TimeUnit.NANOSECONDS));
                }
            } finally { automation.setOnAccessibilityEventListener(null); }
            JSONObject result = new JSONObject(opened.await());
            assertEquals("notification-channel", result.getJSONObject("requestedTarget").getString("type"));
            assertEquals("general", result.getJSONObject("requestedTarget").getString("channelId"));
            assertEquals(Build.VERSION.SDK_INT < 26, result.getBoolean("fallbackUsed"));
            if (Build.VERSION.SDK_INT >= 26) {
                assertEquals("general", result.getJSONObject("target").getString("channelId"));
            } else { assertEquals("app-details", result.getString("target")); }
            var instrumentation = InstrumentationRegistry.getInstrumentation();
            var returned = instrumentation.addMonitor(MuonWindowActivity.class.getName(), null, false);
            try {
                assertTrue(automation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK));
                assertNotNull("Back must return to the caller before the scenario closes",
                        instrumentation.waitForMonitorWithTimeout(returned, 30000));
            } finally { instrumentation.removeMonitor(returned); }
            scenario.onActivity(activity -> { settings.get().close(); notifications.get().close(); });
        }
    }

    @Test
    public void distinguishesUnsupportedRuntimePermissionAndUnavailableActivity() throws Exception {
        try (ActivityScenario<MuonWindowActivity> scenario = ActivityScenario.launch(MuonWindowActivity.class)) {
            AtomicReference<MuonAndroidPermissions> service = new AtomicReference<>();
            Result background = new Result();
            scenario.onActivity(activity -> {
                service.set(new MuonAndroidPermissions(activity, MuonAppConfig.load(activity).permissionTargets));
                service.get().invoke(1, "muon.permissions.notifications.request", new JSONArray(), new byte[0][], background);
            });
            assertTrue(background.await().contains("foreground Activity"));
            if (Build.VERSION.SDK_INT < 33) {
                Result state = new Result(), requested = new Result();
                scenario.onActivity(activity -> {
                    service.get().invoke(1, "muon.permissions.notifications.getState", new JSONArray(), new byte[0][], state);
                    service.get().setResumed(true);
                    service.get().invoke(2, "muon.permissions.notifications.request", new JSONArray(), new byte[0][], requested);
                });
                assertEquals("not-required", state.await());
                assertEquals("not-required", requested.await());
            }
            Result closed = new Result();
            scenario.onActivity(activity -> {
                service.get().close();
                service.get().invoke(3, "muon.permissions.notifications.getState", new JSONArray(), new byte[0][], closed);
            });
            assertTrue(closed.await().contains("Activity is unavailable"));
        }
    }
}
