/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

package dev.muon.runtime;

import android.content.Intent;
import android.net.Uri;
import androidx.core.content.IntentCompat;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;

/** The main thread owns the process queue. Only immutable data crosses into file work. */
final class MuonActivation {
    private static final LinkedHashMap<String, Event> pending = new LinkedHashMap<>();
    private final List<String> shareTypes = new ArrayList<>();
    private boolean multiple;
    private final List<String> schemes = new ArrayList<>();
    private final List<String> types = new ArrayList<>();

    static final class Event {
        final String id = UUID.randomUUID().toString();
        final String type, url;
        String text, title;
        final List<Uri> uris;
        final List<String> types;

        Event(String type, String url, List<Uri> uris, List<String> types) {
            this.type = type;
            this.url = url;
            this.uris = new ArrayList<>(uris);
            this.types = new ArrayList<>(types);
        }

        boolean accepts(String mime) { return matches(types, mime); }
    }

    MuonActivation(MuonAppConfig config) {
        JSONObject receive = config.share == null ? null : config.share.optJSONObject("receive");
        if (receive != null) {
            multiple = receive.optBoolean("multiple");
            append(shareTypes, receive.optJSONArray("mimeTypes"));
        }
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

    String launchCapabilities() {
        return "{\"files\":" + !types.isEmpty() + ",\"urls\":" + !schemes.isEmpty() +
                ",\"share\":" + !shareTypes.isEmpty() + ",\"launch\":\"supported\"}";
    }

    String shareCapabilities() {
        return "{\"send\":{\"state\":\"supported\",\"reason\":null},\"receive\":" +
                (shareTypes.isEmpty() ? "{\"state\":\"unsupported\",\"reason\":\"No share.receive declaration\"}" :
                "{\"state\":\"supported\",\"reason\":null}") + "}";
    }

    private static boolean matches(List<String> allowed, String mime) {
        if (mime == null || mime.indexOf('/') < 1) return false;
        return allowed.contains(mime) || allowed.contains(mime.substring(0, mime.indexOf('/')) + "/*");
    }

    private boolean receive(Intent intent, boolean many) {
        if (shareTypes.isEmpty() || (many && !multiple)) return false;
        ArrayList<Uri> files = new ArrayList<>();
        if (many) {
            List<Uri> items = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (items != null) files.addAll(items);
        } else {
            Uri item = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (item != null) files.add(item);
        }
        if (files.isEmpty() && intent.getClipData() != null) {
            android.content.ClipData clip = intent.getClipData();
            if (clip.getItemCount() > 32) return false;
            for (int i = 0; i < clip.getItemCount(); ++i) {
                Uri item = clip.getItemAt(i).getUri();
                if (item != null) files.add(item);
            }
        }
        if (files.size() > (many ? 32 : 1) || (many && files.isEmpty())) return false;
        if (!files.isEmpty() && (intent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) return false;
        for (Uri item : files) {
            if (item == null || !"content".equals(item.getScheme()) || item.toString().length() > 8192) return false;
        }
        if (!matches(shareTypes, intent.getType()) &&
            (files.isEmpty() || !"*/*".equals(intent.getType()))) return false;
        Event event = new Event("share", null, files, shareTypes);
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text != null && text.length() <= 65536) event.text = text.toString();
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (subject != null && subject.length() <= 1024) event.title = subject;
        if (event.text == null && files.isEmpty()) return false;
        pending.put(event.id, event);
        return true;
    }

    boolean accept(Intent intent) {
        if (intent == null || pending.size() >= 64) return false;
        try {
            if (Intent.ACTION_SEND.equals(intent.getAction())) return receive(intent, false);
            if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) return receive(intent, true);
        } catch (RuntimeException malformed) { return false; }
        if (!Intent.ACTION_VIEW.equals(intent.getAction())) return false;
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
