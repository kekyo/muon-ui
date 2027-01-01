/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

package dev.muon.runtime;

import android.content.Context;
import androidx.annotation.NonNull;
import org.json.JSONException;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Reads the immutable application configuration packaged by the host build. */
final class MuonAppConfig {
    final MuonWebDeployment web;
    final String startPage;
    final JSONObject values;
    final JSONObject sqliteGrants;
    final JSONObject systemBars;
    final JSONObject permissionTargets;
    final boolean pluginEnabled;
    final boolean notificationsEnabled;
    final boolean servicesConfigured;
    final JSONObject share;
    final JSONObject activation;
    final JSONObject notifications;
    final JSONObject androidNotifications;
    final String[] internalAllow;
    final boolean validateMode;
    final String[] capabilityIds;
    final String[][] capabilityAllows;

    MuonAppConfig(@NonNull JSONObject config) throws JSONException {
        startPage = config.getString("startPage");
        web = new MuonWebDeployment(startPage, config.optJSONObject("web"));
        values = config.getJSONObject("values");
        sqliteGrants = config.has("sqliteGrants") ? config.getJSONObject("sqliteGrants") : new JSONObject();
        permissionTargets = config.has("permissionTargets") ? config.getJSONObject("permissionTargets") : new JSONObject();
        JSONObject services = config.optJSONObject("services");
        servicesConfigured = services != null && services.length() != 0;
        systemBars = config.has("systemBars") ? config.getJSONObject("systemBars") : new JSONObject();
        share = config.optJSONObject("share");
        activation = config.optJSONObject("activation");
        notifications = config.has("notifications") ? config.getJSONObject("notifications") : new JSONObject();
        androidNotifications = config.has("androidNotifications")
                ? config.getJSONObject("androidNotifications") : new JSONObject();
        Object enabled = notifications.opt("enabled");
        if (notifications.has("enabled") && !(enabled instanceof Boolean)) {
            throw new JSONException("notifications.enabled must be a boolean");
        }
        notificationsEnabled = Boolean.TRUE.equals(enabled);
        JSONObject plugin = config.getJSONObject("plugin");
        String mode = plugin.getString("mode");
        if (!"simple".equals(mode) && !"validate".equals(mode)) {
            throw new JSONException("Unsupported Android plugin mode");
        }
        validateMode = "validate".equals(mode);
        pluginEnabled = plugin.getBoolean("enabled");
        JSONArray allow = plugin.getJSONArray("internalAllow");
        internalAllow = new String[allow.length()];
        for (int i = 0; i < internalAllow.length; i++) {
            internalAllow[i] = allow.getString(i);
        }
        JSONArray capabilities = validateMode ? plugin.getJSONArray("capabilities") : new JSONArray();
        capabilityIds = new String[capabilities.length()];
        capabilityAllows = new String[capabilities.length()][];
        for (int i = 0; i < capabilities.length(); i++) {
            JSONObject capability = capabilities.getJSONObject(i);
            capabilityIds[i] = capability.getString("id");
            JSONArray paths = capability.getJSONArray("allow");
            capabilityAllows[i] = new String[paths.length()];
            for (int j = 0; j < paths.length(); j++) {
                capabilityAllows[i][j] = paths.getString(j);
            }
        }
    }

    @NonNull static MuonAppConfig load(@NonNull Context context) {
        try {
            return new MuonAppConfig(new JSONObject(readAsset(context, "muon/config.json")));
        } catch (JSONException error) {
            throw new IllegalStateException("Invalid Muon application configuration", error);
        }
    }

    @NonNull static String readAsset(@NonNull Context context, @NonNull String path) {
        try (InputStream input = context.getAssets().open(path);
                ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                output.write(buffer, 0, count);
            }
            return output.toString(StandardCharsets.UTF_8.name());
        } catch (IOException error) {
            throw new IllegalStateException("Cannot read packaged Muon asset: " + path, error);
        }
    }
}
