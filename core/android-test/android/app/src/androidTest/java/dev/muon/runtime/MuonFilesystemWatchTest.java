/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
package dev.muon.runtime;

import static org.junit.Assert.*;

import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Watches actual app-private files through a WebView and the page RPC transport. */
@RunWith(AndroidJUnit4.class)
public final class MuonFilesystemWatchTest {
    private static native void touchInvalidName(String directory) throws IOException;
    private static native int openReference(String directory) throws IOException;
    private static native int queuedBytes(int fd) throws IOException;
    private static native boolean droppedMarker(int fd) throws IOException;

    private static MuonActivity ready(ActivityScenario<MuonActivity> scenario) throws Exception {
        AtomicReference<MuonActivity> current = new AtomicReference<>();
        scenario.onActivity(current::set);
        assertTrue(current.get().awaitPageReadyForTest(30, TimeUnit.SECONDS));
        current.get().clearTestMessages();
        return current.get();
    }

    private static void run(ActivityScenario<MuonActivity> scenario, MuonActivity activity, String script)
            throws Exception {
        String wrapped = "void (async () => { try {" + script
                + "\nmuonAndroidTest.postMessage('done'); } catch (e) { muonAndroidTest.postMessage(String(e)); } })();";
        scenario.onActivity(current -> current.getWebViewForTest().evaluateJavascript(wrapped, null));
        assertEquals("done", activity.awaitTestMessage(60, TimeUnit.SECONDS));
    }

    private static int requests(ActivityScenario<MuonActivity> scenario) {
        AtomicInteger count = new AtomicInteger();
        scenario.onActivity(activity -> count.set(activity.getFilesystemWatchRequestCountForTest()));
        return count.get();
    }

    private static boolean watchesInode(InputStream info, long inode) throws IOException {
        try {
            return new String(info.readAllBytes(), StandardCharsets.US_ASCII)
                    .contains(" ino:" + Long.toHexString(inode) + " ");
        } catch (IOException e) {
            // The kernel looks up the watched descriptor again when fdinfo is read.
            if (e.getCause() instanceof ErrnoException cause && cause.errno == OsConstants.ENOENT) return false;
            throw e;
        }
    }

    // Other subsystems may watch unrelated files. Count only kernel registrations
    // for our unique inode and ignore descriptors that close during enumeration.
    private static java.util.List<Integer> watchFds(File target) throws Exception {
        long inode = Os.lstat(target.getPath()).st_ino;
        var descriptors = new java.util.ArrayList<Integer>();
        for (File fd : java.util.Objects.requireNonNull(new File("/proc/self/fd").listFiles())) {
            try {
                if (!Os.readlink(fd.getPath()).contains("inotify")) continue;
                try (var info = new FileInputStream(new File("/proc/self/fdinfo", fd.getName()))) {
                    if (watchesInode(info, inode)) descriptors.add(Integer.parseInt(fd.getName()));
                }
            } catch (ErrnoException e) {
                if (e.errno != OsConstants.ENOENT) throw e;
            } catch (java.io.FileNotFoundException e) {
                if (fd.exists()) throw e;
            }
        }
        return descriptors;
    }

    private static InputStream unreadableFdInfo(int errno) {
        return new InputStream() {
            @Override public int read() throws IOException {
                throw new ErrnoException("read", errno).rethrowAsIOException();
            }
        };
    }

    @Test public void ignoresOnlyDisappearingWatchesWhenReadingFdInfo() throws IOException {
        assertFalse(watchesInode(unreadableFdInfo(OsConstants.ENOENT), 1));
        assertThrows(IOException.class, () -> watchesInode(unreadableFdInfo(OsConstants.EIO), 1));
    }

    @Test public void staysIdleThenFollowsThePathAndItsChildren() throws Exception {
        try (var scenario = ActivityScenario.launch(MuonActivity.class)) {
            MuonActivity activity = ready(scenario);
            File root = new File(activity.getFilesDir(), "watch-events-" + System.nanoTime());
            assertTrue(root.mkdir());
            try {
                run(scenario, activity, "globalThis.root = " + JSONObject.quote(root.getPath()) + ";\n" + """
                        globalThis.file = root + '/watched';
                        const fs = muon.fs;
                        await fs.writeTextFile(file, 'original', 'utf8');
                        const probe = async path => {
                          let accept;
                          const handle = await fs.watch(path, event => {
                            if (event.eventType === 'error') throw Error(event.message);
                            if (accept) accept(event);
                          });
                          return { handle, wait: (type, name) => new Promise(resolve => {
                            accept = event => {
                              if (event.eventType === type && event.filename === name) { accept = null; resolve(); }
                            };
                          }) };
                        };
                        globalThis.dirProbe = await probe(root);
                        globalThis.fileProbe = await probe(file);
                        await fs.stat(file);
                        """);
                int baseline = requests(scenario);
                assertTrue("Both native event waits were registered", baseline >= 4);
                // The old implementation issued new snapshot RPCs every 100 ms.
                SystemClock.sleep(600);
                assertEquals("An idle subscription issues no further RPCs", baseline, requests(scenario));
                run(scenario, activity, """
                        const fs = muon.fs;
                        const observed = async (kind, action) => {
                          const both = Promise.all([dirProbe.wait(kind, 'watched'), fileProbe.wait(kind, null)]);
                          await action();
                          await both;
                        };
                        await observed('change', () => fs.writeTextFile(file, 'longer', 'utf8'));
                        await fs.writeTextFile(root + '/replacement', 'new', 'utf8');
                        await observed('rename', () => fs.rename(root + '/replacement', file));
                        await observed('change', () => fs.appendTextFile(file, 'after replacement', 'utf8'));
                        await observed('rename', () => fs.unlink(file));
                        await observed('rename', () => fs.writeTextFile(file, 'recreated', 'utf8'));
                        await observed('change', () => fs.appendTextFile(file, 'after recreation', 'utf8'));
                        await fileProbe.handle.close();
                        await Promise.all([dirProbe.handle.close(), dirProbe.handle.close()]);
                        """);
                assertEquals(0, activity.getActiveFilesystemWatchCountForTest());
                assertEquals(0, watchFds(root).size());
            } finally {
                new File(root, "replacement").delete();
                new File(root, "watched").delete();
                root.delete();
            }
        }
    }

    @Test public void enforcesThePageLimitAndReleasesAbortedAndDestroyedWatches() throws Exception {
        try (var scenario = ActivityScenario.launch(MuonActivity.class)) {
            MuonActivity activity = ready(scenario);
            File root = new File(activity.getFilesDir(), "watch-limit-" + System.nanoTime());
            assertTrue(root.mkdir());
            try {
                run(scenario, activity, "globalThis.root = " + JSONObject.quote(root.getPath()) + ";\n" + """
                        const fs = muon.fs, early = new AbortController();
                        early.abort();
                        let refused = false;
                        try { await fs.watch(root, () => {}, {signal:early.signal}); }
                        catch(e) { refused = e.name === 'AbortError'; }
                        if (!refused) throw Error('Pre-aborted watch was accepted');
                        globalThis.abortWatch = new AbortController();
                        globalThis.first = await fs.watch(root, () => {}, {signal:abortWatch.signal});
                        globalThis.held = [];
                        for (let i = 1; i < 16; ++i) held.push(await fs.watch(root, () => {}));
                        refused = false;
                        try { await fs.watch(root, () => {}); } catch { refused = true; }
                        if (!refused) throw Error('Seventeenth watch was accepted');
                        await fs.stat(root);
                        """);
                assertEquals(16, activity.getActiveFilesystemWatchCountForTest());
                assertEquals(16, watchFds(root).size());
                run(scenario, activity, "abortWatch.abort(); await muon.fs.stat(root);");
                assertEquals(15, activity.getActiveFilesystemWatchCountForTest());
                run(scenario, activity, "await first.close(); await first.close(); await muon.fs.stat(root);");
                assertEquals(15, watchFds(root).size());
                scenario.recreate();
                MuonActivity replacement = ready(scenario);
                assertEquals(0, replacement.getActiveFilesystemWatchCountForTest());
                // Page readiness can precede the old page's cancellation completions.
                // Each stat round trip lets the shared dispatcher process those completions.
                long deadline = SystemClock.uptimeMillis() + TimeUnit.SECONDS.toMillis(30);
                var remaining = watchFds(root);
                while (!remaining.isEmpty() && SystemClock.uptimeMillis() < deadline) {
                    run(scenario, replacement, "await muon.fs.stat(" + JSONObject.quote(root.getPath()) + ");");
                    remaining = watchFds(root);
                }
                assertTrue("Watch descriptors left by the destroyed page: " + remaining, remaining.isEmpty());
            } finally { root.delete(); }
        }
    }

    @Test public void reportsUnrepresentableFilenamesAndClosesTheWatch() throws Exception {
        try (var scenario = ActivityScenario.launch(MuonActivity.class)) {
            MuonActivity activity = ready(scenario);
            File root = new File(activity.getFilesDir(), "watch-invalid-" + System.nanoTime());
            assertTrue(root.mkdir());
            try {
                run(scenario, activity, "const root = " + JSONObject.quote(root.getPath()) + ";\n" + """
                        let report;
                        globalThis.failure = new Promise(resolve => { report = resolve; });
                        await muon.fs.watch(root, event => report(event));
                        await muon.fs.stat(root);
                        """);
                touchInvalidName(root.getPath());
                run(scenario, activity, "const root = " + JSONObject.quote(root.getPath()) + ";\n" + """
                        const event = await failure;
                        if (event.eventType !== 'error' || event.filename !== null || !event.message.includes('UTF-8'))
                          throw Error('Unexpected watch event: ' + JSON.stringify(event));
                        await muon.fs.stat(root);
                        """);
                assertEquals(0, activity.getActiveFilesystemWatchCountForTest());
                assertEquals(0, watchFds(root).size());
            } finally { root.delete(); }
        }
    }

    @Test public void rescansAfterTheKernelQueueOverflows() throws Exception {
        try (var scenario = ActivityScenario.launch(MuonActivity.class)) {
            MuonActivity activity = ready(scenario);
            File root = new File(activity.getFilesDir(), "watch-overflow-" + System.nanoTime());
            assertTrue(root.mkdir());
            File one = new File(root, "a"), two = new File(root, "b"), marker = new File(root, "lost-event");
            assertTrue(one.createNewFile());
            try {
                run(scenario, activity, "const root = " + JSONObject.quote(root.getPath()) + ";\n" + """
                        let report;
                        globalThis.observed = new Promise(resolve => { report = resolve; });
                        globalThis.watcher = await muon.fs.watch(root, async event => {
                          if (event.eventType === 'rename' && event.filename === 'lost-event') {
                            await watcher.close();
                            report();
                          }
                        });
                        await muon.fs.stat(root);
                        """);
                int actual = watchFds(root).get(0);
                CountDownLatch held = new CountDownLatch(1), resume = new CountDownLatch(1);
                // Hold native readiness delivery while the instrumentation thread fills the kernel queue.
                new Handler(Looper.getMainLooper()).post(() -> {
                    held.countDown();
                    try { resume.await(); }
                    catch (InterruptedException error) { Thread.currentThread().interrupt(); }
                });
                try (var reference = ParcelFileDescriptor.adoptFd(openReference(root.getPath()))) {
                    assertTrue(held.await(10, TimeUnit.SECONDS));
                    int before, after = queuedBytes(actual);
                    do {
                        before = after;
                        for (int i = 0; i < 256; ++i) {
                            Os.rename(one.getPath(), two.getPath());
                            Os.rename(two.getPath(), one.getPath());
                        }
                        after = queuedBytes(actual);
                        assertTrue("The native watch is accumulating events", after > 0);
                    } while (after > before);
                    assertTrue(marker.createNewFile());
                    assertEquals("Marker event did not enter the full native queue", after, queuedBytes(actual));
                    assertTrue("Reference kernel queue reported IN_Q_OVERFLOW and omitted the marker",
                            droppedMarker(reference.getFd()));
                } finally { resume.countDown(); }
                run(scenario, activity, "await observed; await watcher.close();");
                assertEquals(0, activity.getActiveFilesystemWatchCountForTest());
            } finally {
                marker.delete();
                one.delete();
                two.delete();
                root.delete();
            }
        }
    }
}
