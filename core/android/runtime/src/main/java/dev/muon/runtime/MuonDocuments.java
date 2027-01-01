/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
package dev.muon.runtime;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import android.system.Os;
import android.util.Base64;

import dev.muon.runtime.MuonAndroidPlatformService.Completion;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/** SAF grants are scoped to a single WebView page. Only the UI thread publishes them. */
final class MuonDocuments {
    private static final int MAX_EDITOR_BYTES = 8 * 1024 * 1024;
    private final Activity activity;
    private final ContentResolver resolver;
    private final Executor files;
    private final Consumer<String> send;
    private final Map<String, Grant> grants = new HashMap<>();
    private final Map<Integer, Call> calls = new HashMap<>();
    private final Map<Integer, Call> pickers = new HashMap<>();
    private static int nextCode = 0x4400;

    private static final class Grant {
        final String id = UUID.randomUUID().toString();
        final Uri uri;
        final boolean output;
        boolean directory, readable, writable;
        Long size;
        JSONObject metadata;
        Grant(Uri uri, int flags, boolean output) {
            this.uri = uri;
            this.output = output;
            readable = !output && (flags & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0;
            writable = (flags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0;
        }
    }

    private static final class Call {
        final int id;
        final String name;
        final JSONObject options;
        final Completion completion;
        final List<Grant> issued = new ArrayList<>();
        final AtomicBoolean queued = new AtomicBoolean();
        volatile boolean canceled;
        Call(int id, String name, JSONObject options, Completion completion) {
            this.id = id;
            this.name = name;
            this.options = options;
            this.completion = completion;
        }
        void check() throws IOException {
            if (canceled) throw new IOException("Document operation was canceled");
        }
    }

    MuonDocuments(Activity activity, Executor files, Consumer<String> send) {
        this.activity = activity;
        this.resolver = activity.getContentResolver();
        this.files = files;
        this.send = send;
    }

    void cancel(int id) {
        Call old = calls.remove(id);
        if (old != null) {
            old.canceled = true;
            pickers.values().remove(old);
        }
    }

    void clear() {
        for (Call call : calls.values()) call.canceled = true;
        calls.clear();
        pickers.clear();
        grants.clear();
    }

    private interface Work { String run() throws Exception; }

    private void submit(Call call, Work work) {
        files.execute(() -> {
            try {
                call.check();
                String result = work.run();
                activity.runOnUiThread(() -> {
                    if (!calls.remove(call.id, call)) return;
                    for (Grant grant : call.issued) grants.put(grant.id, grant);
                    call.completion.completeString(result);
                });
            } catch (Exception failure) {
                activity.runOnUiThread(() -> {
                    if (calls.remove(call.id, call)) call.completion.fail(
                        failure instanceof SecurityException ? "Document permission denied or expired" :
                        "Document operation failed: " + failure.getClass().getSimpleName());
                });
            }
        });
    }

    private static Intent picker(String name, JSONObject options) {
        if (name.equals("openDirectory")) return new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        boolean save = name.equals("exportFile");
        Intent intent = new Intent(save ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(options.optString("mimeType", "*/*"));
        if (name.equals("openMultiple")) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        if (save) intent.putExtra(Intent.EXTRA_TITLE, options.optString("defaultName", "document"));
        return intent;
    }

    private String pickerSupport(String name) {
        return picker(name, new JSONObject()).resolveActivity(activity.getPackageManager()) == null
                ? "unsupported" : "supported";
    }

    private String capabilities() throws org.json.JSONException {
        String open = pickerSupport("open");
        String directory = pickerSupport("openDirectory");
        return new JSONObject().put("open", open).put("multiple", open).put("importFile", open)
                .put("directory", directory).put("list", directory)
                .put("write", "supported".equals(directory) ? directory : open)
                .put("exportFile", pickerSupport("exportFile")).toString();
    }

    void invoke(int id, String name, JSONArray args, Completion completion) {
        try {
            if (args.length() != 1) throw new IllegalArgumentException("Invalid document request");
            JSONObject options = args.getJSONObject(0);
            if (name.equals("send")) {
                Call call = new Call(id, name, options, completion);
                calls.put(id, call);
                files.execute(() -> share(call));
                return;
            }
            if (name.equals("acknowledgeEvent")) {
                MuonActivation.acknowledge(options.getString("id"));
                completion.completeVoid();
                return;
            }
            if (name.equals("getPendingEvents") || name.equals("watchEvents")) {
                List<MuonActivation.Event> events = MuonActivation.snapshot();
                Call call = new Call(id, name, options, completion);
                calls.put(id, call);
                submit(call, () -> {
                    JSONArray result = new JSONArray();
                    for (MuonActivation.Event event : events) {
                        JSONObject record = new JSONObject().put("eventId", event.id)
                                .put("type", event.type).put("url", event.url)
                                .put("text", event.text).put("title", event.title);
                        JSONArray items = new JSONArray();
                        for (Uri uri : event.uris) {
                            call.check();
                            try {
                                Grant grant = inspect(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION, false);
                                if (grant.directory || !event.accepts(grant.metadata.optString("mimeType")))
                                    continue;
                                try (InputStream input = resolver.openInputStream(uri)) {
                                    if (input == null) throw new IOException("Unreadable document");
                                }
                                call.issued.add(grant);
                                items.put(grant.metadata);
                            } catch (Exception expired) {
                                record.put("unavailable", true);
                            }
                        }
                        if (!event.uris.isEmpty() && items.length() == 0 && !record.optBoolean("unavailable"))
                            continue;
                        result.put(record.put("documents", items));
                    }
                    return result.toString();
                });
                return;
            }
            if (name.equals("release")) {
                grants.remove(options.getString("id"));
                completion.completeVoid();
                return;
            }
            Call call = new Call(id, name, options, completion);
            calls.put(id, call);
            if (name.equals("getCapabilities")) {
                submit(call, this::capabilities);
                return;
            }
            if (name.equals("open") || name.equals("openMultiple") || name.equals("openDirectory") ||
                    name.equals("importFile") || name.equals("exportFile")) {
                if (!pickers.isEmpty()) throw new IllegalStateException("A document picker is already open");
                Intent intent = picker(name, options);
                // A result from a destroyed page cannot satisfy a later request.
                if (++nextCode > 0x7fff) nextCode = 0x4400;
                pickers.put(nextCode, call);
                activity.startActivityForResult(intent, nextCode);
                return;
            }
            Grant file = grants.get(options.getString("id"));
            if (file == null) throw new SecurityException("Document access denied or expired");
            submit(call, () -> use(call, file));
        } catch (Exception error) {
            cancel(id);
            completion.fail(error.getMessage() == null ? "Cannot select document" : error.getMessage());
        }
    }

    boolean onResult(int code, int result, Intent data) {
        Call call = pickers.remove(code);
        if (call == null) return false;
        if (result != Activity.RESULT_OK || data == null) {
            calls.remove(call.id);
            call.completion.completeString("[]");
            return true;
        }
        submit(call, () -> {
            List<Uri> uris = new ArrayList<>();
            ClipData clip = data.getClipData();
            if (clip != null && call.name.equals("openMultiple")) {
                for (int index = 0; index < clip.getItemCount(); ++index)
                    uris.add(clip.getItemAt(index).getUri());
            } else if (data.getData() != null) uris.add(data.getData());
            JSONArray records = new JSONArray();
            for (Uri uri : uris) {
                call.check();
                if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()))
                    throw new SecurityException("Invalid document provider");
                if (call.name.equals("openDirectory")) uri = DocumentsContract.buildDocumentUriUsingTree(
                        uri, DocumentsContract.getTreeDocumentId(uri));
                Grant grant = inspect(uri, data.getFlags(), call.name.equals("exportFile"));
                call.issued.add(grant);
                records.put(grant.metadata);
            }
            return records.toString();
        });
        return true;
    }

    private Grant inspect(Uri uri, int flags, boolean output) throws Exception {
        Grant grant = new Grant(uri, flags, output);
        String type = resolver.getType(uri);
        grant.directory = Document.MIME_TYPE_DIR.equals(type);
        String name = "";
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME,
                OpenableColumns.SIZE, Document.COLUMN_FLAGS}, null, null, null)) {
            if (cursor == null || !cursor.moveToFirst()) throw new IOException("Document unavailable");
            int display = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
            int size = cursor.getColumnIndex(OpenableColumns.SIZE);
            int supported = cursor.getColumnIndex(Document.COLUMN_FLAGS);
            if (display >= 0 && !cursor.isNull(display)) name = cursor.getString(display);
            if (!grant.directory && size >= 0 && !cursor.isNull(size) && cursor.getLong(size) >= 0)
                grant.size = cursor.getLong(size);
            if (supported >= 0 && !grant.directory)
                grant.writable &= (cursor.getInt(supported) & Document.FLAG_SUPPORTS_WRITE) != 0;
        }
        grant.metadata = new JSONObject().put("id", grant.id).put("name", name)
                .put("size", grant.size == null ? JSONObject.NULL : grant.size.toString())
                .put("mimeType", type == null ? JSONObject.NULL : type).put("directory", grant.directory)
                .put("readable", grant.readable).put("writable", grant.writable && !grant.directory);
        return grant;
    }

    private String list(Call call, Grant folder) throws Exception {
        JSONArray result = new JSONArray();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(
                folder.uri, DocumentsContract.getDocumentId(folder.uri));
        try (Cursor cursor = resolver.query(children, new String[]{Document.COLUMN_DOCUMENT_ID},
                null, null, null)) {
            if (cursor == null) throw new IOException("Directory unavailable");
            while (cursor.moveToNext()) {
                call.check();
                Uri uri = DocumentsContract.buildDocumentUriUsingTree(folder.uri, cursor.getString(0));
                Grant child = inspect(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION |
                        (folder.writable ? Intent.FLAG_GRANT_WRITE_URI_PERMISSION : 0), false);
                call.issued.add(child);
                result.put(child.metadata);
            }
        }
        return result.toString();
    }

    private void share(Call call) {
        try {
            call.check();
            String title = call.options.optString("title", "");
            String text = call.options.optString("text", "");
            JSONArray paths = call.options.has("files") ? call.options.getJSONArray("files") : new JSONArray();
            if (paths.length() > 32 || title.length() > 1024 || text.length() > 65536 ||
                    (text.isEmpty() && paths.length() == 0)) throw new IOException("Invalid share");
            ArrayList<Uri> streams = new ArrayList<>();
            File cache = new File(activity.getCacheDir(), "muon-share");
            File[] previous = cache.listFiles();
            if (previous != null) for (File file : previous) {
                if (file.lastModified() < System.currentTimeMillis() - 86400000L) file.delete();
            }
            String mime = null;
            for (int i = 0; i < paths.length(); ++i) {
                call.check();
                File source = localFile(new JSONObject().put("path", paths.getString(i)));
                if (!source.isFile() || (!cache.isDirectory() && !cache.mkdirs()))
                    throw new IOException("Unavailable share file");
                String name = source.getName();
                String ext = name.contains(".") ? name.substring(name.lastIndexOf('.')) : "";
                File copy = File.createTempFile("file", ext, cache);
                try (InputStream input = new FileInputStream(source);
                     OutputStream output = new FileOutputStream(copy)) {
                    transfer(call, input, output, source.length(), false);
                }
                Uri uri = androidx.core.content.FileProvider.getUriForFile(activity,
                        activity.getPackageName() + ".muon.share", copy, name);
                streams.add(uri);
                String itemType = resolver.getType(uri);
                mime = mime == null ? itemType : mime.equals(itemType) ? mime : "*/*";
            }
            Intent share = new Intent(streams.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND);
            share.setType(streams.isEmpty() ? "text/plain" : mime == null ? "*/*" : mime);
            if (!title.isEmpty()) share.putExtra(Intent.EXTRA_SUBJECT, title);
            if (!text.isEmpty()) share.putExtra(Intent.EXTRA_TEXT, text);
            if (!streams.isEmpty()) {
                if (streams.size() > 1) share.putParcelableArrayListExtra(Intent.EXTRA_STREAM, streams);
                else share.putExtra(Intent.EXTRA_STREAM, streams.get(0));
                ClipData clip = ClipData.newRawUri("Shared files", streams.get(0));
                for (int i = 1; i < streams.size(); ++i) clip.addItem(new ClipData.Item(streams.get(i)));
                share.setClipData(clip);
                share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            activity.runOnUiThread(() -> {
                if (!calls.remove(call.id, call)) return;
                try {
                    activity.startActivity(Intent.createChooser(share, title));
                    call.completion.completeString("{\"status\":\"opened\"}");
                } catch (RuntimeException failure) {
                    call.completion.fail("Share chooser unavailable");
                }
            });
        } catch (Exception error) {
            activity.runOnUiThread(() -> {
                if (calls.remove(call.id, call)) call.completion.fail("Share preparation failed");
            });
        }
    }

    private File localFile(JSONObject request) throws Exception {
        File root = activity.getFilesDir().getCanonicalFile();
        String path = request.getString("path");
        File file = new File(path);
        file = (file.isAbsolute() ? file : new File(root, path)).getCanonicalFile();
        if (!file.getPath().startsWith(root.getPath() + File.separator))
            throw new SecurityException("Expected an app-local path");
        return file;
    }

    private String use(Call call, Grant file) throws Exception {
        if (file.directory && file.readable && call.name.equals("list")) return list(call, file);
        if (file.directory) throw new SecurityException("Expected a file");
        if (file.readable && call.name.equals("read")) {
            try (InputStream source = resolver.openInputStream(file.uri)) {
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                transfer(call, source, bytes, file.size, true);
                return Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
            }
        }
        if (file.writable && !file.output && call.name.equals("write")) {
            byte[] data = Base64.decode(call.options.getString("data"), Base64.DEFAULT);
            if (data.length > MAX_EDITOR_BYTES) throw new IOException("Document size exceeds the editor limit");
            call.check();
            try (OutputStream output = resolver.openOutputStream(file.uri, "wt")) {
                if (output == null) throw new IOException("Provider unavailable");
                output.write(data);
            }
            return "{}";
        }
        if (file.readable && call.name.equals("copyTo")) {
            File target = localFile(call.options);
            File temporary = File.createTempFile(".muon-copy-", ".tmp", target.getParentFile());
            try {
                try (InputStream source = resolver.openInputStream(file.uri);
                     OutputStream output = new FileOutputStream(temporary)) {
                    transfer(call, source, output, file.size, false);
                }
                call.check();
                if (call.options.getBoolean("overwrite")) Os.rename(temporary.getPath(), target.getPath());
                else Os.link(temporary.getPath(), target.getPath());
            } finally { temporary.delete(); }
            return "{}";
        }
        if (file.writable && file.output && call.name.equals("copyFrom")) {
            File source = localFile(call.options);
            try (InputStream input = new FileInputStream(source);
                 OutputStream output = resolver.openOutputStream(file.uri, "wt")) {
                transfer(call, input, output, source.length(), false);
            }
            return "{}";
        }
        throw new SecurityException("Document operation denied");
    }

    private void transfer(Call call, InputStream source, OutputStream output, Long size,
            boolean editor) throws IOException {
        if (source == null || output == null) throw new IOException("Provider unavailable");
        byte[] chunk = new byte[65536];
        long count = 0, next = 0;
        for (;;) {
            call.check();
            int read = source.read(chunk);
            if (read < 0) break;
            count += read;
            if (editor && count > MAX_EDITOR_BYTES) throw new IOException("Document exceeds editor limit");
            output.write(chunk, 0, read);
            if (!editor && (size == null || count < size) && SystemClock.elapsedRealtime() >= next) {
                report(call, count, size, false);
                next = SystemClock.elapsedRealtime() + 50;
            }
        }
        if (!editor) report(call, count, count, true);
    }

    private void report(Call call, long count, Long total, boolean last) {
        if (!call.options.optBoolean("progress") || (!last && call.queued.getAndSet(true))) return;
        activity.runOnUiThread(() -> {
            call.queued.set(false);
            if (calls.get(call.id) == call)
                send.accept("{\"version\":1,\"type\":\"progress\",\"callId\":" + call.id +
                        ",\"transferred\":\"" + count + "\",\"total\":" +
                        (total == null ? "null" : "\"" + total + "\"") + "}");
        });
    }
}
