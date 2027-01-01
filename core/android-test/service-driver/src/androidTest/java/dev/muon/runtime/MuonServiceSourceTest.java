package dev.muon.runtime;

import static org.junit.Assert.*;
import android.content.res.AssetManager;
import android.os.Handler;
import android.os.Looper;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Bundle storage boundaries, independent of QuickJS's JavaScript parser. */
@RunWith(AndroidJUnit4.class)
public final class MuonServiceSourceTest {
    static { System.loadLibrary("muon_service_source_fixture"); }

    private static native byte[] read(AssetManager assets, String filename) throws IOException;

    @Test public void readsCompressedSourceWithUnicodeAndEmbeddedNul() throws Exception {
        var test = InstrumentationRegistry.getInstrumentation().getContext();
        try (ZipFile apk = new ZipFile(test.getApplicationInfo().sourceDir)) {
            assertEquals(ZipEntry.DEFLATED, apk.getEntry("assets/source-limit.js").getMethod());
        }
        byte[] source = read(test.getAssets(), "source-limit.js");
        assertEquals(8 * 1024 * 1024, source.length);
        byte[] tail = "日本語😀\u0000tail".getBytes(StandardCharsets.UTF_8);
        assertArrayEquals(tail, java.util.Arrays.copyOfRange(source, source.length - tail.length, source.length));
    }

    @Test public void rejectsMalformedOversizedAndMissingAssets() throws Exception {
        var assets = InstrumentationRegistry.getInstrumentation().getContext().getAssets();
        for (String[] invalid : new String[][]{{"source-bad.js", "UTF-8"}, {"source-large.js", "8 MiB"},
                {"missing.js", "missing.js"}}) {
            try { read(assets, invalid[0]); fail("Invalid source accepted"); }
            catch (IOException expected) { assertTrue(expected.toString(), expected.toString().contains(invalid[1])); }
        }
    }

    private static native long createHost(Owner owner, AssetManager assets, String[] ids, String[] runtimes,
            String[] libraries, String[] directories, String[] policies, boolean[] autostarts, int[] overrides,
            String[][] configurations, String[][] grants, String plugins);

    private static Object invoke(String name, Object... args) {
        try {
            for (var method : MuonServiceProcess.class.getDeclaredMethods()) {
                if (method.getName().equals(name)) {
                    method.setAccessible(true);
                    return method.invoke(null, args);
                }
            }
            throw new NoSuchMethodException(name);
        } catch (ReflectiveOperationException e) { throw new AssertionError(e); }
    }

    // The production JNI host invokes these Android callbacks on its owner thread.
    private static final class Owner {
        final Handler handler = new Handler(Looper.getMainLooper());
        final LinkedBlockingQueue<Long> reads = new LinkedBlockingQueue<>();
        final LinkedBlockingQueue<String> states = new LinkedBlockingQueue<>();
        final AtomicInteger timers = new AtomicInteger();
        long handle, lastTimer;
        void submitFileWork(long task) { reads.add(task); }
        void serviceNotification(long task, boolean cancel, String command) {
            throw new AssertionError("The source fixture has no notification permission");
        }
        void postTask(long task) { handler.post(() -> invoke("nativeRunTask", handle, task)); }
        void delayTask(long task, long milliseconds) { lastTimer = task; timers.incrementAndGet(); }
        void cancelTask(long task) {}
        void startComponent(String id, long generation) {
            assertEquals(true, invoke("nativeForegroundReady", handle, id, generation));
        }
        void stopComponent(String id, long generation) {}
        void onEvent(String json) {
            assertSame(Looper.getMainLooper(), Looper.myLooper());
            try {
                JSONObject event = new JSONObject(json);
                if ("changed".equals(event.getString("kind"))) {
                    JSONObject state = event.getJSONObject("snapshot");
                    states.add(state.getString("generation") + "/" + state.getString("state"));
                }
            } catch (Exception e) { throw new AssertionError(e); }
        }
        void onRpcDisconnected(String id) {}
        void saveAutostart(String id, boolean enabled, long task) {}
        String[] setForegroundServiceTypes(String id, long generation, String parameters) { return null; }

        void acquire() { assertNotNull(invoke("nativeAcquire", handle, "bundle", "page")); }
        long readTask() throws InterruptedException {
            Long task = reads.poll(10, TimeUnit.SECONDS);
            assertNotNull("Owner submitted the source read", task);
            return task;
        }
        void awaitState(String wanted) throws InterruptedException {
            for (;;) {
                String state = states.poll(10, TimeUnit.SECONDS);
                assertNotNull("Expected " + wanted, state);
                if (state.equals(wanted)) return;
                assertNotEquals("Requested generation failed", wanted.substring(0, wanted.indexOf('/')) + "/failed", state);
            }
        }
    }

    @Test public void ignoresLateReadsAfterExpiryAndStopDuringReacquire() throws Exception {
        var instrumentation = InstrumentationRegistry.getInstrumentation();
        var context = instrumentation.getContext();
        var owner = new Owner();
        instrumentation.runOnMainSync(() -> {
            owner.handle = createHost(owner, context.getAssets(), new String[]{"bundle"}, new String[]{"quickjs"},
                    new String[]{"source-runtime.js"}, new String[]{context.getCacheDir().getPath()},
                    new String[]{"{}"}, new boolean[]{false}, new int[]{-1},
                    new String[][]{{}}, new String[][]{{}}, "[]");
            owner.acquire();
        });
        long expired = owner.readTask();
        instrumentation.runOnMainSync(() -> invoke("nativeRunTask", owner.handle, owner.lastTimer));
        owner.awaitState("1/failed");
        instrumentation.runOnMainSync(owner::acquire);
        long stopped = owner.readTask();
        int timers = owner.timers.get();
        instrumentation.runOnMainSync(() -> {
            assertEquals(true, invoke("nativeRelease", owner.handle, "bundle", "page", "2", "2"));
            owner.acquire();
        });
        invoke("nativeFileWork", expired);
        invoke("nativeFileWork", stopped);
        long replacement = owner.readTask();
        // Only the replacement's OS startup timer should have been armed.
        assertEquals(timers + 1, owner.timers.get());
        invoke("nativeFileWork", replacement);
        owner.awaitState("3/running");
        instrumentation.runOnMainSync(() ->
                assertEquals(true, invoke("nativeRelease", owner.handle, "bundle", "page", "3", "3")));
        owner.awaitState("3/stopped");
    }
}
