/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
package dev.muon.runtime;

import static org.junit.Assert.*;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.content.IntentFilter;
import androidx.core.content.FileProvider;
import androidx.test.platform.app.InstrumentationRegistry;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructPollfd;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.File;
import java.io.FileDescriptor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

@RunWith(AndroidJUnit4.class)
public final class MuonFilesystemTest {
    @Test
    public void reportsAvailableDocumentPickersWithoutOpeningThem() throws Exception {
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(MuonActivity.class)) {
            AtomicReference<MuonActivity> current = new AtomicReference<>();
            scenario.onActivity(current::set);
            MuonActivity activity = current.get();
            assertTrue(activity.awaitPageReadyForTest(30, TimeUnit.SECONDS));
            boolean folder = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                    .resolveActivity(activity.getPackageManager()) != null;
            boolean open = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").resolveActivity(activity.getPackageManager()) != null;
            boolean save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").resolveActivity(activity.getPackageManager()) != null;
            scenario.onActivity(value -> value.getWebViewForTest().evaluateJavascript("""
                (async () => {
                  const support = await muon.documents.getCapabilities();
                  muonAndroidTest.postMessage(JSON.stringify(support));
                })().catch(e => muonAndroidTest.postMessage(String(e)));
                """, null));
            JSONObject capabilities = new JSONObject(activity.awaitTestMessage(15, TimeUnit.SECONDS));
            for (String name : new String[]{"directory", "list", "open", "multiple", "importFile", "write", "exportFile"}) {
                boolean supported = switch (name) {
                    case "directory", "list" -> folder;
                    case "write" -> open || folder;
                    case "exportFile" -> save;
                    default -> open;
                };
                JSONObject entry = capabilities.getJSONObject(name);
                assertEquals(name, supported ? "supported" : "unsupported", entry.getString("state"));
                assertEquals(name, supported, entry.isNull("reason"));
            }
        }
    }

    @Test
    public void sendsAnAndroidChooserAndReceivesSharedTextAndMultipleDocuments() throws Exception {
        Instrumentation runner = InstrumentationRegistry.getInstrumentation();
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(MuonActivity.class)) {
            AtomicReference<MuonActivity> current = new AtomicReference<>();
            scenario.onActivity(current::set);
            MuonActivity activity = current.get();
            assertTrue(activity.awaitPageReadyForTest(30, TimeUnit.SECONDS));
            java.util.ArrayList<android.net.Uri> files = new java.util.ArrayList<>();
            for (String name : new String[]{"first.txt","second.txt"}) {
                File file = new File(activity.getFilesDir(), "document-fixtures/" + name);
                assertTrue(file.getParentFile().isDirectory() || file.getParentFile().mkdirs());
                try (java.io.FileOutputStream out = new java.io.FileOutputStream(file)) { out.write(65); }
                files.add(FileProvider.getUriForFile(activity, activity.getPackageName() + ".fixtures", file));
            }
            Intent original = activity.getIntent();
            scenario.onActivity(value -> {
                value.onNewIntent(new Intent(Intent.ACTION_SEND_MULTIPLE).setType("text/plain")
                        .putExtra(Intent.EXTRA_TEXT, "shared text").putParcelableArrayListExtra(Intent.EXTRA_STREAM, files)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                value.setIntent(original);
            });
            Instrumentation.ActivityMonitor monitor = runner.addMonitor(new IntentFilter(Intent.ACTION_CHOOSER),
                    new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null), true);
            try {
                scenario.onActivity(value -> value.getWebViewForTest().evaluateJavascript("""
                    (async () => {
                      const events = await muon.activation.getPendingEvents();
                      const share = events.find(e => e.type === 'share');
                      if (share.text !== 'shared text' || share.documents.length !== 2) throw Error('invalid share');
                      for (const doc of share.documents) {
                        if (doc.writable || (await doc.read())[0] !== 65) throw Error('invalid file');
                        await doc.release();
                      }
                      await muon.activation.acknowledgeEvent(share.eventId);
                      const result = await muon.share.send({text:share.text,files:[
                        'document-fixtures/first.txt','document-fixtures/second.txt']});
                      muonAndroidTest.postMessage(result.status);
                    })().catch(e => muonAndroidTest.postMessage(String(e)));
                    """, null));
                assertEquals("opened", activity.awaitTestMessage(15, TimeUnit.SECONDS));
                assertEquals(1, monitor.getHits());
            } finally { runner.removeMonitor(monitor); }
        }
    }

    @Test
    public void acknowledgesColdAndWarmUrlActivations() throws Exception {
        android.content.Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Intent initial = new Intent(context, MuonActivity.class).setAction(Intent.ACTION_VIEW)
                .setData(android.net.Uri.parse("muontest://first"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(initial)) {
            AtomicReference<MuonActivity> current = new AtomicReference<>();
            scenario.onActivity(current::set);
            MuonActivity activity = current.get();
            assertTrue(activity.awaitPageReadyForTest(30, TimeUnit.SECONDS));
            scenario.onActivity(value -> value.getWebViewForTest().evaluateJavascript("""
                (async () => {
                  const api = muon.activation;
                  const support = await api.getCapabilities();
                  if (![support.openFiles,support.openUrl,support.launch,support.whileRunning]
                       .every(entry => entry.state === 'supported' && entry.reason === null))
                    throw Error('missing activation support');
                  const [first] = await api.getPendingEvents();
                  await api.acknowledgeEvent(first.eventId);
                  await api.acknowledgeEvent(first.eventId);
                  window.observer = await api.watchEvents(e => muonAndroidTest.postMessage(e.url));
                  muonAndroidTest.postMessage(first.url);
                })().catch(e => muonAndroidTest.postMessage(String(e)));
                """, null));
            assertEquals("muontest://first", activity.awaitTestMessage(10, TimeUnit.SECONDS));
            scenario.onActivity(value -> {
                value.onNewIntent(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("unknown://ignore")));
                value.onNewIntent(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("muontest://second")));
                // ActivityScenario follows the identity of its original launch Intent.
                value.setIntent(initial);
            });
            assertEquals("muontest://second", activity.awaitTestMessage(10, TimeUnit.SECONDS));
        }
    }

    @Test
    public void distinguishesVisibilityFromResumingTheActivity() throws Exception {
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(MuonActivity.class)) {
            AtomicReference<MuonActivity> current = new AtomicReference<>();
            scenario.onActivity(current::set);
            MuonActivity activity = current.get();
            assertTrue(activity.awaitPageReadyForTest(30, TimeUnit.SECONDS));
            scenario.onActivity(value -> value.getWebViewForTest().evaluateJavascript("""
                (async () => {
                  const state = await muon.app.getState();
                  if (!state.foreground || !state.active || state.windowCount !== 1)
                    throw Error(JSON.stringify(state));
                  window.observer = await muon.app.watchState(({type,state}) => {
                    if (type === 'resumed' || type === 'suspending')
                      muonAndroidTest.postMessage(type + ':' + state.foreground);
                  });
                  muonAndroidTest.postMessage('ready');
                })().catch(e => muonAndroidTest.postMessage(String(e)));
                """, null));
            assertEquals("ready", activity.awaitTestMessage(15, TimeUnit.SECONDS));
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED);
            assertEquals("suspending:false", activity.awaitTestMessage(15, TimeUnit.SECONDS));
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED);
            assertEquals("resumed:true", activity.awaitTestMessage(15, TimeUnit.SECONDS));
        }
    }

    @Test
    public void editsASelectedProviderDocumentAndCopiesItIntoAppStorage() throws Exception {
        Instrumentation runner = InstrumentationRegistry.getInstrumentation();
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(MuonActivity.class)) {
            AtomicReference<MuonActivity> current = new AtomicReference<>();
            scenario.onActivity(current::set);
            MuonActivity activity = current.get();
            assertTrue(activity.awaitPageReadyForTest(30, TimeUnit.SECONDS));
            File source = new File(activity.getFilesDir(), "document-fixtures/entry.txt");
            assertTrue(source.getParentFile().isDirectory() || source.getParentFile().mkdirs());
            try (java.io.FileOutputStream stream = new java.io.FileOutputStream(source)) {
                stream.write(new byte[]{1, 2, 3});
            }
            Intent data = new Intent().setData(FileProvider.getUriForFile(activity,
                    activity.getPackageName() + ".fixtures", source))
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
            filter.addCategory(Intent.CATEGORY_OPENABLE);
            filter.addDataType("*/*");
            Instrumentation.ActivityMonitor monitor = runner.addMonitor(filter,
                    new Instrumentation.ActivityResult(Activity.RESULT_OK, data), true);
            try {
                scenario.onActivity(value -> value.getWebViewForTest().evaluateJavascript("""
                    (async () => {
                      const file = await muon.documents.open();
                      if (file.name !== 'entry.txt' || file.size !== 3n || !file.writable ||
                          (await file.read()).join() !== '1,2,3') throw Error('bad selection');
                      await file.write(new Uint8Array([4, 5]));
                      const reports = [];
                      await file.copyTo('imported', {onProgress: p => reports.push(p)});
                      if (!reports.length || reports[reports.length - 1].transferred !== 2n)
                        throw Error('missing document copy progress');
                      await file.release();
                      if (new Uint8Array(await muon.fs.readFile('imported')).join() !== '4,5')
                        throw Error('bad import');
                      await muon.fs.unlink('imported');
                      muonAndroidTest.postMessage('verified');
                    })().catch(e => muonAndroidTest.postMessage(String(e)));
                    """, null));
                assertEquals("verified", activity.awaitTestMessage(30, TimeUnit.SECONDS));
                assertEquals(2, source.length());
                assertEquals(1, monitor.getHits());
            } finally {
                runner.removeMonitor(monitor);
            }
        }
    }

    @Test
    public void readsLargeBinaryRangesAndTruncatesThroughThePage() throws Exception {
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(MuonActivity.class)) {
            AtomicReference<MuonActivity> activity = new AtomicReference<>();
            scenario.onActivity(activity::set);
            assertTrue(activity.get().awaitPageReadyForTest(30, TimeUnit.SECONDS));
            String name = "fs-binary-" + System.nanoTime();
            File file = new File(activity.get().getFilesDir(), name);
            String script = String.format("""
                    void (async () => {
                      const fs = muon.fs, path = %s, absolute = %s;
                      const data = Uint8Array.from({ length: 2 * 1024 * 1024 + 7 }, (_, i) => i %% 251);
                      await fs.writeFile(path, data);
                      const copy = new Uint8Array(await fs.readFile(absolute));
                      if (copy.length !== data.length || !copy.every((n,i) => n === data[i]))
                        throw Error('full binary mismatch');
                      await fs.writeFile(absolute, new Uint8Array([0,255]), { position: 65535 });
                      const range = new Uint8Array(await fs.readFile(path, { position: 65534, length: 4 }));
                      if (String(range) !== [data[65534],0,255,data[65537]].join(','))
                        throw Error('ranged binary mismatch');
                      await fs.writeFile(path, new Uint8Array([17]));
                      if ((await fs.readFile(path)).byteLength !== 1 ||
                          (await fs.readFile(path, {length: 0})).byteLength !== 0 ||
                          (await fs.readFile(path, {position: 9})).byteLength !== 0)
                        throw Error('unexpected length');
                      muonAndroidTest.postMessage('verified');
                    })().catch(e => muonAndroidTest.postMessage(String(e)));
                    """, JSONObject.quote(name), JSONObject.quote(file.toString()));
            activity.get().clearTestMessages();
            try {
                scenario.onActivity(current -> current.getWebViewForTest().evaluateJavascript(script, null));
                assertEquals("verified", activity.get().awaitTestMessage(30, TimeUnit.SECONDS));
            } finally {
                file.delete();
            }
        }
    }

    @Test
    public void abortsRunningAndQueuedWritesAndDiscardsReleasedPageCalls() throws Exception {
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(MuonActivity.class)) {
            AtomicReference<MuonActivity> activity = new AtomicReference<>();
            scenario.onActivity(activity::set);
            assertTrue(activity.get().awaitPageReadyForTest(30, TimeUnit.SECONDS));
            File root = new File(activity.get().getFilesDir(), "fs-cancel-" + System.nanoTime());
            assertTrue(root.mkdir());
            File[] pipes = {new File(root, "one"), new File(root, "two")};
            FileDescriptor[] readers = new FileDescriptor[2];
            File queued = new File(root, "queued");
            try {
                for (int i = 0; i < pipes.length; i++) {
                    Os.mkfifo(pipes[i].toString(), 0600);
                    readers[i] = Os.open(pipes[i].toString(), OsConstants.O_RDONLY | OsConstants.O_NONBLOCK, 0);
                }
                String script = String.format("""
                        void (async () => {
                          const root = %s, data = new Uint8Array(2097152);
                          const controller = new AbortController();
                          const options = {signal: controller.signal};
                          const capture = async promise => {
                            try { await promise; return 'completed'; } catch(e) { return e.name; }
                          };
                          const first = capture(muon.fs.writeFile(root + '/one', data, options));
                          void capture(muon.fs.writeFile(root + '/two', data));
                          const third = capture(muon.fs.writeFile(root + '/queued', data, options));
                          const watch = capture(muon.fs.watch(root, () => {}, options));
                          // Round trips on the owner Looper let the watch reserve its slot and queue registration.
                          await muon.environments.getProcessId();
                          await muon.environments.getProcessId();
                          globalThis.abortWrites = async () => {
                            controller.abort();
                            const result = [await first, await third, await watch];
                            muonAndroidTest.postMessage(result.join(','));
                          };
                          globalThis.queueBeforeReload = async () => {
                            void capture(muon.fs.writeFile(root + '/queued', data));
                            void capture(muon.fs.watch(root, () => {}));
                            await muon.environments.getProcessId();
                            await muon.environments.getProcessId();
                            muonAndroidTest.postMessage('queued');
                          };
                          muonAndroidTest.postMessage('submitted');
                        })().catch(e => muonAndroidTest.postMessage(String(e)));
                        """, JSONObject.quote(root.toString()));
                activity.get().clearTestMessages();
                scenario.onActivity(current -> current.getWebViewForTest().evaluateJavascript(script, null));
                assertEquals("submitted", activity.get().awaitTestMessage(30, TimeUnit.SECONDS));
                // Both writers have entered the kernel. Neither worker can start the queued call.
                for (FileDescriptor reader : readers) waitReadable(reader);
                assertEquals(1, activity.get().getActiveFilesystemWatchCountForTest());
                scenario.onActivity(current -> current.getWebViewForTest().evaluateJavascript("void abortWrites()", null));
                assertEquals("AbortError,AbortError,AbortError", activity.get().awaitTestMessage(30, TimeUnit.SECONDS));
                assertEquals("Abort releases the slot before either worker is available", 0,
                        activity.get().getActiveFilesystemWatchCountForTest());
                scenario.onActivity(current -> current.getWebViewForTest().evaluateJavascript("void queueBeforeReload()", null));
                assertEquals("queued", activity.get().awaitTestMessage(30, TimeUnit.SECONDS));
                assertEquals(1, activity.get().getActiveFilesystemWatchCountForTest());
                scenario.recreate();
                scenario.onActivity(activity::set);
                assertTrue(activity.get().awaitPageReadyForTest(30, TimeUnit.SECONDS));
                assertEquals(0, activity.get().getActiveFilesystemWatchCountForTest());
                byte[] buffer = new byte[65536];
                for (FileDescriptor reader : readers) {
                    int total = 0, count;
                    do {
                        waitReadable(reader);
                        count = Os.read(reader, buffer, 0, buffer.length);
                        total += count;
                    } while (count > 0);
                    assertTrue("Running write must stop between chunks: " + total, total > 0 && total < 2097152);
                }
                assertFalse("A released page's queued write must never start", queued.exists());
            } finally {
                for (FileDescriptor reader : readers) if (reader != null) Os.close(reader);
                for (File file : pipes) file.delete();
                queued.delete();
                root.delete();
            }
        }
    }

    @Test
    public void listsUnicodeNamesInOrderAndDistinguishesLinks() throws Exception {
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(MuonActivity.class)) {
            AtomicReference<MuonActivity> activity = new AtomicReference<>();
            scenario.onActivity(activity::set);
            assertTrue(activity.get().awaitPageReadyForTest(30, TimeUnit.SECONDS));
            String script = """
                    void (async () => {
                      const fs = muon.fs, root = 'fs-metadata-' + Date.now();
                      await fs.mkdir(root);
                      try {
                        const names = ['😀', '\\ue000', 'a'];
                        for (const name of names) await fs.writeTextFile(root + '/' + name, '世', 'utf8');
                        await fs.symlink('a', root + '/link');
                        const entries = await fs.readdir(root, {withFileTypes:true});
                        const link = root + '/link', file = await fs.stat(link), own = await fs.lstat(link);
                        if (String(await fs.readdir(root)) !== ['a','link','😀','\\ue000'].join(',') ||
                            !file.isFile() || !own.isSymbolicLink() || !entries[1].isSymbolicLink() ||
                            file.size !== 3 || file.mtimeMs <= 0 || file.readonly ||
                            !(await fs.access(link, {mode:['read']})) || !(await fs.exists(link)))
                          throw Error('unexpected file metadata');
                        await fs.unlink(root + '/a');
                        if (await fs.exists(link) || !(await fs.lstat(link)).isSymbolicLink())
                          throw Error('dangling link should only be visible to lstat');
                      } finally { await fs.rm(root, {recursive:true}); }
                      muonAndroidTest.postMessage('verified');
                    })().catch(e => muonAndroidTest.postMessage(String(e)));
                    """;
            activity.get().clearTestMessages();
            scenario.onActivity(current -> current.getWebViewForTest().evaluateJavascript(script, null));
            assertEquals("verified", activity.get().awaitTestMessage(30, TimeUnit.SECONDS));
        }
    }

    @Test
    public void preservesLinkTargetsAndRejectsConflictingCopies() throws Exception {
        try (ActivityScenario<MuonActivity> scenario = ActivityScenario.launch(MuonActivity.class)) {
            AtomicReference<MuonActivity> activity = new AtomicReference<>();
            scenario.onActivity(activity::set);
            assertTrue(activity.get().awaitPageReadyForTest(30, TimeUnit.SECONDS));
            String script = """
                    void (async () => {
                      const fs = muon.fs, base = 'fs-tree-' + Date.now(), tree = base + '/dir';
                      const rejects = async (work) => { try { await work; return false; } catch { return true; } };
                      await fs.mkdir(tree + '/nested', {recursive:true});
                      try {
                        const path = base + '/source', copy = base + '/copy', link = tree + '/nested/link';
                        await fs.writeTextFile(path, 'keep', 'utf8');
                        await fs.symlink('../../source', link);
                        if (await fs.readlink(link) !== '../../source' ||
                            (await fs.realpath(link)) !== (await fs.realpath(path))) throw Error('link mismatch');
                        if (!await rejects(fs.rmdir(tree)) || !await rejects(fs.rm(tree)))
                          throw Error('non-empty directory removed');
                        await fs.rm(tree, {recursive:true});
                        if (await fs.exists(tree) || (await fs.readTextFile(path, 'utf8')) !== 'keep')
                          throw Error('recursive removal followed the symlink');
                        await fs.rm(tree, {force:true});
                        await fs.writeTextFile(copy, 'old', 'utf8');
                        if (!await rejects(fs.copyFile(path, copy, {overwrite:false})) ||
                            (await fs.readTextFile(copy, 'utf8')) !== 'old') throw Error('copy overwrote destination');
                        const space = await fs.getSpace(base);
                        if (space.total < space.available || typeof space.available !== 'bigint')
                          throw Error('invalid capacity');
                        const reports = [];
                        await fs.copyFile(path, copy, {onProgress: event => reports.push(event)});
                        const last = reports[reports.length - 1];
                        if (!last || last.total !== 4n || last.transferred !== 4n)
                          throw Error('missing copy progress');
                        await fs.rename(copy, base + '/renamed');
                        if ((await fs.readTextFile(base + '/renamed', 'utf8')) !== 'keep') throw Error('copy mismatch');
                      } finally { await fs.rm(base, {recursive:true}); }
                      muonAndroidTest.postMessage('verified');
                    })().catch(e => muonAndroidTest.postMessage(String(e)));
                    """;
            activity.get().clearTestMessages();
            scenario.onActivity(current -> current.getWebViewForTest().evaluateJavascript(script, null));
            assertEquals("verified", activity.get().awaitTestMessage(30, TimeUnit.SECONDS));
        }
    }

    private static void waitReadable(FileDescriptor fd) throws Exception {
        StructPollfd poll = new StructPollfd();
        poll.fd = fd;
        poll.events = (short) OsConstants.POLLIN;
        assertEquals("Expected FIFO data or writer close", 1, Os.poll(new StructPollfd[]{poll}, 30000));
    }
}
