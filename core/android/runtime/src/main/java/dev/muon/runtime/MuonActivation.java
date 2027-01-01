/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

package dev.muon.runtime;

import android.content.Intent;
import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;

/** The main thread owns the process queue. Only immutable data crosses into file work. */
final class MuonActivation {
    private static final LinkedHashMap<String, Event> pending = new LinkedHashMap<>();
    private final List<String> schemes = new ArrayList<>();
    private final List<String> types = new ArrayList<>();

    static final class Event {
        final String id = UUID.randomUUID().toString();
        final String type, url;
        final List<Uri> uris;
        final List<String> types;

        Event(String type, String url, List<Uri> uris, List<String> types) {
            this.type = type;
            this.url = url;
            this.uris = new ArrayList<>(uris);
            this.types = new ArrayList<>(types);
        }

        boolean accepts(String mime) { return types.contains(mime); }
    }

    MuonActivation(MuonAppConfig config) {
        if (config.activation == null) return;
        append(schemes, config.activation.optJSONArray("urlSchemes"));
        JSONArray files = config.activation.optJSONArray("fileTypes");
        if (files != null) for (int i = 0; i < files.length(); i++) {
            JSONObject entry = files.optJSONObject(i);
            if (entry != null) append(types, entry.optJSONArray("mimeTypes"));
        }
    }

    private static void append(List<String> target, JSONArray values) {
        if (values != null) for (int i = 0; i < values.length(); ++i) target.add(values.optString(i));
    }

    boolean accept(Intent intent) {
        if (intent == null || pending.size() >= 64 || !Intent.ACTION_VIEW.equals(intent.getAction())) return false;
        Uri uri = intent.getData();
        if (uri == null || uri.toString().length() > 8192) return false;
        Event event;
        if ("content".equals(uri.getScheme()) && !types.isEmpty() &&
                (intent.getType() == null || types.contains(intent.getType())) &&
                (intent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0) {
            event = new Event("open-files", null, java.util.Collections.singletonList(uri), types);
        } else if (schemes.contains(uri.getScheme()) && !uri.toString().matches("(?s).*\\s.*")) {
            event = new Event("open-url", uri.toString(), new ArrayList<>(), types);
        } else return false;
        pending.put(event.id, event);
        return true;
    }

    static List<Event> snapshot() { return new ArrayList<>(pending.values()); }
    static void acknowledge(String id) { pending.remove(id); }
}
