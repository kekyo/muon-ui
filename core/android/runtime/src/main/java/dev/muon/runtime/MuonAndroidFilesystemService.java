/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

package dev.muon.runtime;

import android.os.Handler;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructStat;

import androidx.annotation.NonNull;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.InterruptedIOException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;

/** Performs cancellable real-path filesystem operations outside the UI thread. */
final class MuonAndroidFilesystemService implements AutoCloseable {
    private interface FilesystemOperation {
        @NonNull OperationResult run() throws Exception;
    }

    private static final class OperationResult {
        private static final int VOID = 0;
        private static final int STRING = 1;

        final int kind;
        final String stringValue;

        private OperationResult(
                int kind,
                String stringValue) {
            this.kind = kind;
            this.stringValue = stringValue;
        }

        @NonNull static OperationResult voidResult() {
            return new OperationResult(VOID, null);
        }

        @NonNull static OperationResult stringResult(@NonNull String value) {
            return new OperationResult(STRING, value);
        }

        void deliver(@NonNull MuonAndroidPlatformService.Completion completion) {
            switch (kind) {
                case VOID:
                    completion.completeVoid();
                    return;
                case STRING:
                    completion.completeString(stringValue);
                    return;
                default:
                    completion.fail("Android filesystem result kind is invalid");
            }
        }
    }

    private static final int MAXIMUM_WATCHES = 16;

    private final Handler mainHandler;
    private final File filesDirectory;
    private final ExecutorService executor;
    private final Map<Integer, Future<?>> pendingOperations = new TreeMap<>();
    private final Set<String> watchLeases = new HashSet<>();
    private boolean closed;

    MuonAndroidFilesystemService(@NonNull Handler mainHandler, @NonNull File filesDirectory,
            @NonNull ExecutorService executor) {
        this.executor = executor;
        this.mainHandler = mainHandler;
        this.filesDirectory = filesDirectory;
    }

    void invoke(
            int callId,
            @NonNull String functionPath,
            @NonNull JSONArray arguments,
            @NonNull byte[][] attachments,
            @NonNull MuonAndroidPlatformService.Completion completion) {
        if (closed) {
            completion.fail("Android filesystem service was released");
            return;
        }
        FilesystemOperation operation;
        try {
            operation = createOperation(functionPath, arguments, attachments);
        } catch (Exception error) {
            completion.fail(formatDiagnostic(functionPath, error));
            return;
        }

        Future<?> future = executor.submit(() -> {
            OperationResult result = null;
            String diagnostic = null;
            try {
                result = operation.run();
            } catch (Exception error) {
                diagnostic = formatDiagnostic(functionPath, error);
            }
            OperationResult completedResult = result;
            String completedDiagnostic = diagnostic;
            mainHandler.post(() -> {
                if (pendingOperations.remove(callId) == null || closed) {
                    return;
                }
                if (completedDiagnostic == null) {
                    completedResult.deliver(completion);
                } else {
                    completion.fail(completedDiagnostic);
                }
            });
        });
        Future<?> previous = pendingOperations.put(callId, future);
        if (previous != null) {
            previous.cancel(true);
            future.cancel(true);
            pendingOperations.remove(callId);
            completion.fail("Duplicate Android filesystem call id");
        }
    }

    void cancel(int callId) {
        Future<?> future = pendingOperations.remove(callId);
        if (future != null) {
            future.cancel(true);
        }
    }

    void cancelAll() {
        for (Future<?> future : pendingOperations.values()) {
            future.cancel(true);
        }
        pendingOperations.clear();
        synchronized (watchLeases) {
            watchLeases.clear();
        }
    }

    int getActiveWatchCount() {
        synchronized (watchLeases) {
            return watchLeases.size();
        }
    }

    @Override
    public void close() {
        if (closed) {
            return;
        }
        closed = true;
        cancelAll();
    }

    @NonNull private FilesystemOperation createOperation(
            @NonNull String functionPath,
            @NonNull JSONArray arguments,
            @NonNull byte[][] attachments) throws Exception {
        switch (functionPath) {
            case "muon.fs.watch": {
                requireArgumentCount(arguments, 1);
                requireAttachmentCount(attachments, 0);
                JSONObject request = requireObject(arguments, 0, "request");
                String operation = requireString(request, "operation");
                if ("acquire".equals(operation)) {
                    return () -> OperationResult.stringResult(acquireWatch().toString());
                }
                String token = requireString(request, "token");
                if ("release".equals(operation)) {
                    return () -> OperationResult.stringResult(releaseWatch(token).toString());
                }
                if ("snapshot".equals(operation)) {
                    String path = requirePath(request, "path");
                    return () -> OperationResult.stringResult(
                            createWatchSnapshot(path, token).toString());
                }
                throw new IOException("Unsupported Android filesystem watch operation");
            }
            default:
                throw new IOException("Unknown Android filesystem function: " + functionPath);
        }
    }

    private static void requireArgumentCount(@NonNull JSONArray arguments, int expected)
            throws IOException {
        if (arguments.length() != expected) {
            throw new IOException("Filesystem argument count is invalid");
        }
    }

    private static void requireAttachmentCount(@NonNull byte[][] attachments, int expected)
            throws IOException {
        if (attachments.length != expected) {
            throw new IOException("Filesystem binary attachment count is invalid");
        }
    }

    @NonNull private static JSONObject requireObject(
            @NonNull JSONArray arguments,
            int index,
            @NonNull String name) throws JSONException, IOException {
        Object value = arguments.get(index);
        if (!(value instanceof JSONObject)) {
            throw new IOException(name + " must be an object");
        }
        return (JSONObject) value;
    }

    @NonNull private static String requireString(
            @NonNull JSONObject object,
            @NonNull String name) throws JSONException, IOException {
        if (!object.has(name)) {
            throw new IOException(name + " is required");
        }
        Object value = object.get(name);
        if (!(value instanceof String) || ((String) value).isEmpty()) {
            throw new IOException(name + " must be a non-empty string");
        }
        return (String) value;
    }

    @NonNull private String requirePath(
            @NonNull JSONObject object,
            @NonNull String name) throws JSONException, IOException {
        return validatePath(requireString(object, name), name);
    }

    @NonNull private String validatePath(
            @NonNull String path,
            @NonNull String name) throws IOException {
        validateNoNul(path, name);
        if (path.regionMatches(true, 0, "content://", 0, "content://".length())) {
            throw new IOException(
                    "content:// is unavailable to Android muon.fs until document URI support is added");
        }
        // Relative app paths survive process restarts and package updates without
        // depending on Android's process working directory or storage location.
        return new File(path).isAbsolute() ? path : new File(filesDirectory, path).getPath();
    }

    private static void validateNoNul(@NonNull String value, @NonNull String name)
            throws IOException {
        if (value.indexOf('\0') >= 0) {
            throw new IOException(name + " must not contain NUL");
        }
    }

    private static void checkCanceled() throws InterruptedIOException {
        if (Thread.currentThread().isInterrupted()) {
            throw new InterruptedIOException("Filesystem operation was canceled");
        }
    }

    @NonNull private static JSONObject createStats(
            @NonNull String path,
            boolean followLinks) throws ErrnoException, JSONException {
        return createStats(followLinks ? Os.stat(path) : Os.lstat(path));
    }

    @NonNull private static JSONObject createStats(@NonNull StructStat stats)
            throws JSONException {
        String type;
        if (OsConstants.S_ISREG(stats.st_mode)) {
            type = "file";
        } else if (OsConstants.S_ISDIR(stats.st_mode)) {
            type = "directory";
        } else if (OsConstants.S_ISLNK(stats.st_mode)) {
            type = "symlink";
        } else if (OsConstants.S_ISBLK(stats.st_mode)) {
            type = "blockDevice";
        } else if (OsConstants.S_ISCHR(stats.st_mode)) {
            type = "characterDevice";
        } else if (OsConstants.S_ISFIFO(stats.st_mode)) {
            type = "fifo";
        } else if (OsConstants.S_ISSOCK(stats.st_mode)) {
            type = "socket";
        } else {
            type = "other";
        }
        boolean readonly = (stats.st_mode
                & (OsConstants.S_IWUSR | OsConstants.S_IWGRP | OsConstants.S_IWOTH)) == 0;
        JSONObject result = new JSONObject();
        result.put("type", type);
        result.put("size", "file".equals(type) ? stats.st_size : 0);
        result.put("mtimeMs", stats.st_mtime * 1000.0);
        result.put("readonly", readonly);
        return result;
    }

    @NonNull private JSONObject acquireWatch() throws Exception {
        synchronized (watchLeases) {
            if (watchLeases.size() >= MAXIMUM_WATCHES) {
                throw new IOException("Android filesystem watcher limit is 16");
            }
            String token = UUID.randomUUID().toString();
            watchLeases.add(token);
            JSONObject result = new JSONObject();
            result.put("token", token);
            return result;
        }
    }

    @NonNull private JSONObject releaseWatch(@NonNull String token) throws JSONException {
        boolean released;
        synchronized (watchLeases) {
            released = watchLeases.remove(token);
        }
        JSONObject result = new JSONObject();
        result.put("released", released);
        return result;
    }

    @NonNull private JSONObject createWatchSnapshot(
            @NonNull String path,
            @NonNull String token) throws Exception {
        synchronized (watchLeases) {
            if (!watchLeases.contains(token)) {
                throw new IOException("Android filesystem watcher lease is unavailable");
            }
        }
        StructStat rootStats = Os.lstat(path);
        JSONObject result = new JSONObject();
        result.put("root", createStats(rootStats));
        JSONArray entries = new JSONArray();
        if (OsConstants.S_ISDIR(rootStats.st_mode)) {
            String[] names = new File(path).list();
            if (names == null) {
                throw new IOException("Could not enumerate watched directory");
            }
            Arrays.sort(names);
            for (String name : names) {
                checkCanceled();
                JSONObject entry = createStats(
                        new File(path, name).getPath(), false);
                entry.put("name", name);
                entries.put(entry);
            }
        }
        result.put("entries", entries);
        return result;
    }

    @NonNull private static String formatDiagnostic(
            @NonNull String functionPath,
            @NonNull Exception error) {
        String message = error.getMessage();
        if (message == null || message.isEmpty()) {
            message = error.getClass().getSimpleName();
        }
        return functionPath + ": " + message;
    }
}
