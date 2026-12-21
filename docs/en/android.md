# Build and distribute Android applications

The muon-ui npm package can build Android APKs containing your web assets. Use Vite and the public CLI without editing Gradle or JNI sources. Installed applications do not need a development server.

The public CLI builds debug APKs and signed release APKs. [Background services](services.md) can use C/C++ or JS/TS hosted by QuickJS. FCM and AAB generation through the public CLI are unsupported.

## Requirements

| Component | Requirement |
| --- | --- |
| Build host | Linux x64 |
| Node.js/npm | Tested with Node.js 24. Meet the runtime requirements of your dependencies, including Vite |
| JDK | 17–25; execution tested with 21.0.12.1 and 25.0.3 |
| Android SDK | Platform `platforms/android-37.0`, Build Tools `build-tools/36.0.0` |
| Gradle/AGP | The included Wrapper uses Gradle 9.4.1 and AGP 9.2.1 |
| Application ABIs | `arm64-v8a` and `x86_64`; both included by default |
| Devices | Pixel 6 on API 37; x86_64 emulators on API 33, 35, 36, and 37. 16 KiB pages were tested on API 36 and 37 |

Ordinary application builds need neither NDK/CMake nor a Muon source checkout. The npm package includes prebuilt Java and native components in an AAR. Initial Gradle and AndroidX downloads need a network connection. Android Studio and a connected device are optional for building.

The APK declares minimum installation API 24. The WebView features below are required in addition to the OS version. WebView must provide `WEB_MESSAGE_LISTENER`, `WEB_MESSAGE_ARRAY_BUFFER`, and `DOCUMENT_START_SCRIPT`. Missing features produce an on-screen startup diagnostic. Tested WebView versions are 153.0.8010.36 on Pixel 6 and 149.0.7827.5 on the emulator. arm64 alignment has been inspected for 16 KiB compatibility. Runtime testing covers arm64 on Pixel 6 with 4 KiB pages and x86_64 emulators with both 4 KiB and 16 KiB pages. See [WebView feature detection](https://developer.android.com/reference/androidx/webkit/WebViewFeature) and [16 KiB page support](https://developer.android.com/guide/practices/page-sizes).

Install a JDK and [Android CLI](https://developer.android.com/tools/agents/android-cli), review the SDK licenses, and install the required packages:

```bash
export JAVA_HOME=/path/to/jdk-21
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
android --sdk="$ANDROID_HOME" sdk install platforms/android-37.0 build-tools/36.0.0 platform-tools
```

Adjust the paths for your environment. `platform-tools` is needed for device installation. Muon's `prepare` diagnoses missing or incompatible SDK/JDK components and prepares the pinned Gradle version. It does not install SDK/JDK packages or accept licenses.

## Add Muon to a Vite project

Add muon-ui as a development dependency in an existing Vite/TypeScript project:

```bash
npm install -D muon-ui
```

Configure the Muon plugin in `vite.config.ts`, keeping your existing React or other plugins. This example uses simple mode. Validate mode with virtual modules and import permissions is described below:

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [muon({
    pluginAccess: false,
    build: { targets: ['android'] },
  })],
});
```

Add application settings to `muon.json` in the project root. Replace `icons/app.png` with your PNG image, or omit `icon` to use the default icon:

```json
{
  "android": {
    "applicationId": "com.example.notes",
    "label": "Muon Notes",
    "versionCode": 1,
    "versionName": "1.0.0",
    "abis": ["arm64-v8a", "x86_64"],
    "icon": "icons/app.png"
  },
  "config": { "channel": "production" }
}
```

Check the SDK/JDK installation and prepare Gradle:

```bash
npx muon prepare --target android
```

With the Vite configuration above, `muon build` builds the web assets and generates a debug APK:

```bash
npx muon build --target android
```

Alternatively, `vite build` generates the same debug APK. Either `muon build` or `vite build` is sufficient:

```bash
npx vite build
```

The APK is written to `dist-muon/android/com.example.notes-1-debug.apk`. Its adjacent `.json` file records the variant, signing state, ABIs, application ID, and version. CLI results are also available with `--json`. `.muon/android` contains generated files; the next build replaces manual edits there.

`muon build --all` generates a debug APK alongside the desktop applications when it finds the Android SDK.
The same applies to Vite when you set `build.allTargets: true` or omit both `build.targets` and `build.allTargets`.
You can also select Android and specific desktop targets in one build.

If muon cannot find the Android SDK, it logs an informational message about excluding Android and builds the remaining targets.
The command fails when Android is the only target. A detected SDK with missing prerequisites such as Build Tools or the JDK still results in a build error.

In a project without the Muon Vite plugin configured, use `--assets` to supply prebuilt web assets:

```bash
npx muon build --target android --assets ./dist
```

## Develop on a device or emulator

Set the `dev` script in `package.json` to `vite`. Development defaults to the desktop even when you build for all targets.
To launch on Android for this session, run the following command.

```bash
npm run dev -- -- --muon-target=android
```

If `build.targets` contains only Android as in the example above, or `dev.target` is `'android'`, you can use `npm run dev`.
For a physical device, [enable USB debugging and authorize the computer](https://developer.android.com/studio/run/device).
Use `adb devices -l` to list connected devices. Muon uses the only available device or prompts you to choose among several.
To select specific devices, set [`dev.android.serial` in Vite](./muon-vite-plugin-reference.md#dev-key) or use the `ANDROID_SERIAL` environment variable.
If a requested device is missing, unauthorized or offline, check the connection.

With no device specified or connected, muon looks for Android Virtual Devices (AVDs) available to the [Android Emulator](https://developer.android.com/studio/run/emulator-commandline).
Create an AVD with an installed system image that meets the application's minimum API level and uses a supported ABI.

- Muon starts the only compatible AVD automatically. If several are available, it reuses the last choice for this project when possible.
- When choosing among several AVDs for the first time or when the previous choice is unavailable, enter a number or press Enter to accept the recommendation.
  Stable images matching the target API come first, followed by other stable images in descending API order, then previews.
- If several candidates remain in a non-interactive session, specify a name with `dev.android.avd` or `--muon-avd`.

Run `emulator -list-avds` to see the names. This example selects `Pixel_6` for one session and reuses it if it is already running. The emulator stays open when Vite exits.

```bash
npm run dev -- -- --muon-avd=Pixel_6
```

To choose again from connected devices and AVDs regardless of the previous selection or configured device, run the following command.

```bash
npm run dev -- -- --muon-select-device
```

An application ID of `com.example.notes` in `muon.json` produces the development ID `com.example.notes.dev`. The development app has its own installation and data.

## Transfer app files

While developing an Android app, press `f` and Enter in the Vite terminal to open Android Files on your computer.
It uses the device and application ID from your development session. If you selected multiple devices, each gets its own window.

To keep working after you quit Vite, run the following command in the project directory.
It works while the app is stopped. It does not start a Vite server, build or reinstall an APK, or start the app.

```bash
npx muon files --target android
```

The command opens the installed development app's storage, using `dev.android.applicationId` if configured.
To inspect a different debug APK, specify its installed application ID.

```bash
npx muon files --target android --app-id com.example.notes
```

Device selection and automatic AVD startup work [as in development](#develop-on-a-device-or-emulator).
You can use `dev.android.serial`, `ANDROID_SERIAL`, or `dev.android.avd`. Add `--muon-avd Pixel_6` to select an AVD for this session or `--muon-select-device` to choose again.
If the connection fails, check the displayed device and application ID, USB debugging authorization, and the installed APK.
File access uses ADB from the Android SDK and [Android's run-as](https://android.googlesource.com/platform/system/core/+/refs/heads/main/run-as/run-as.cpp). It is unavailable for normal release APKs or on devices that disable run-as.

### Browse and transfer files

The left pane (This computer) shows a folder on your computer. In the right pane (Android storage), `/` is the app's private data directory.
In the example below, `cache` and `code_cache` are visible under `/` even though the app is stopped.

![Android Files showing the computer on the left, the stopped app's folders on the right, and transfer arrows in the middle](../../images/android-files-standalone.png)

To copy `cache` to your computer, open the destination folder on the left, select the checkbox next to `cache` on the right, and click the left arrow between the panes.
You can do the same with other folders the app creates. For example, look in `files/` for files saved by the app and `files/services/` for each service's data.

- Click the arrow next to a folder to expand its tree. Double-click to enter it, or type a path and press Enter. Click a column heading to change the sort order.
- Select items in the same folder and click the center arrow pointing toward the destination. The right arrow uploads to the device and the left arrow downloads to your computer. You can also drag items between panes.
- Transfer folders and files of any format. Android Files does not follow symbolic links. The text preview shows up to the first 64 KiB of UTF-8 text.
- Create folders, rename items, or delete them in either pane. Check the paths before confirming replacement or deletion. Deleting a folder also removes its contents.
- Click Cancel to discard the file currently being written. Completed transfers remain in place.

### Work with the app stopped

File transfers do not stop the app automatically. If the app is writing to a file, use Stop first when needed.
[Force-stopping the app](https://developer.android.com/tools/adb) also stops services in separate processes and may discard unsaved changes.
SQLite can [store changes in a separate file](https://www.sqlite.org/wal.html). Select any related files you need together.

Using Stop in a window opened from Vite suspends automatic app launches and APK deployment on that device across reconnections and configuration changes.
Click Start to resume just that device and apply pending updates. Press `a` and Enter in the terminal to restart the app on all selected devices.

| Action | Opened from Vite | Standalone |
| --- | --- | --- |
| Stop or restart the app | Window stays open | Window stays open |
| Close a window | Vite and the app keep running | Closing the last window ends the command |
| Quit or restart Vite | Transfers stop and the window closes | Window stays open |

Keep Vite running to display the development APK's web page.

## Configuration and Muon APIs

You can also provide Android settings through Vite's `build.android`. Precedence is explicit Vite/API settings, `muon.json`, then defaults. CLI `--app-id` and `--name` override the configured application ID and label; explicitly supplied `build.android.applicationId` and `label` take precedence over those common options.

| Setting | Meaning / default |
| --- | --- |
| `applicationId` | Installation/update identity; defaults to `dev.muon.…` derived from the package name |
| `label` | Launcher label; defaults to the package name |
| `versionCode` | Integer from 1 to 2100000000; defaults to 1. Increase for each release |
| `versionName` | Display version; defaults to `package.json` version |
| `abis` | Included ABIs; both supported ABIs by default |
| `minSdk` | Lowest Android API level that can install the app. Accepts an integer from the runtime minimum (24 by default) through the target API level. [Android API levels](https://developer.android.com/guide/topics/manifest/uses-sdk-element) |
| `features` | Maps hardware or software feature names to `true` (required) or `false` (optional). For example, `{"android.hardware.usb.host": true}` requires USB host support. Defaults to an empty map. [Android feature declarations](https://developer.android.com/guide/topics/manifest/uses-feature-element) |
| `icon` | PNG image path |
| `libraries` | JAR and AAR paths to include in the APK. Android merges AAR manifests and resources into the app. Supply native libraries as verified plugins or their dependencies. [Android libraries](https://developer.android.com/studio/projects/android-library) |
| `permissions` | Fully qualified permissions requested by the app. Defaults to an empty array. [Build-time permissions and runtime grants](#build-time-permissions-and-runtime-grants) |
| `permissionTargets` | Maps page-facing target IDs to Android runtime permissions. Muon adds each permission to the manifest. |
| `sdkPath` | SDK directory; otherwise detected from `ANDROID_HOME`, `ANDROID_SDK_ROOT`, or adb on PATH |
| `plugins` | Prebuilt plugins described below; empty by default |
| `systemBars` | Initial system bar and content layout settings |
| `notifications` | Notification small icon and static channels |
| `signing` | Release signing configuration described below |
| `fcm`, `quickjs` | Unavailable; must be omitted or false |

Relative paths in `muon.json` resolve from that file's directory. Paths supplied by Vite/API resolve from the project root. To select an SDK for `prepare`, use the environment, `muon.json`, or `--sdk-path`.

Bundled pages default to `https://main.asset.muon.invalid/index.html`, including Vite's base subpath when set. Set `browser.startPage` to an asset URL (`asset://main/…`) or to the HTTPS URL of a hosted page. Only a main frame on the startup origin receives native APIs.

Use `android.web.resourceOrigins` to allow additional HTTPS origins for resources such as images. For an on-device HTTP service, list directories such as `/video/` in `android.web.loopbackResourcePaths`. To adapt an existing site, point `android.web.documentStartScript` at a JavaScript file. Muon packages it in the APK and runs it immediately after the runtime initializes in a trusted main document.

If the site uses a private certificate authority, set `android.web.certificateAuthority` to its public PEM or DER certificate. The certificate is trusted only for the launch hostname. On Android 17 and later, declare `android.permission.ACCESS_LOCAL_NETWORK` for a LAN-hosted start page. If loading fails before the grant, the user can grant access and retry from the native error screen. [Android network security configuration](https://developer.android.com/privacy-and-security/security-config) and [local network permission](https://developer.android.com/privacy-and-security/local-network-permission).

For `navigator.geolocation`, declare `android.permission.ACCESS_COARSE_LOCATION` and, if precise location is required, `android.permission.ACCESS_FINE_LOCATION`. Android prompts when the foreground page requests location.

Muon APIs initialize before your application JavaScript. No custom adapter import is needed. In simple mode:

```ts
import type {} from 'muon-ui';

const runtime = await window.muon.environments.getRuntimeInfo();
const config = await window.muon.environments.getConfigValues();
await window.muon.fs.writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await window.muon.fs.readTextFile('note.txt', 'utf8');
```

In simple mode, omitting `plugin.plugins` exposes supported builtin functions. Notification functions additionally require `notifications.enabled: true`. An explicit list loads only its entries: an empty list or a list without `internal` exposes no builtins. Each entry's `allow` restricts functions. Native policy checks also apply to directly constructed RPC calls.

### Build-time permissions and runtime grants

Muon combines the permissions in `android.permissions` with those required by the features you configure. Each permission appears once in the APK manifest. Prefix the permission names in this table with `android.permission.` when adding them to your configuration.

| Feature or configuration | Permissions added by Muon | What the app developer supplies |
| --- | --- | --- |
| External requests from a WebView | None for the WebView alone | Declare `INTERNET`. Android grants it at install time. |
| Any service with a nonempty `io.http.origins` or a configured `io.server.listen` | `INTERNET` | The service configuration supplies the declaration. For cleartext HTTP, list the allowed `http://` origins. Muon permits cleartext for those hosts in the network security configuration. |
| Android services | `FOREGROUND_SERVICE`, the corresponding `FOREGROUND_SERVICE_*` permissions, and `POST_NOTIFICATIONS`. There is no type-specific permission for `shortService`. | Set `foregroundServiceType` and the ongoing `notification` in `services.<id>.android`. For `specialUse`, describe its purpose in `specialUseSubtype`. |
| One or more native or QuickJS services | `RECEIVE_BOOT_COMPLETED` and one receiver for the system boot notification, even if every service defaults to OFF. | Android grants the permission at install time. An APK with no services has no receiver and includes this permission only if you request it explicitly. |
| Local notifications enabled with `notifications.enabled: true` | `POST_NOTIFICATIONS` | On Android 13 and later, call `muon.permissions.request("notifications")` from the UI to display ordinary notifications. A foreground service can start without this grant and must still supply its ongoing notification. |

Open the app once after installation to enable service autostart on reboot. When the user first unlocks the device after a reboot, Muon uses the same settings as on a normal app launch. Each service defaults to OFF unless you set `services.<id>.autostart`. The user's saved choice takes precedence. Eligible services start before the user opens the app. [Autostart after a reboot](services.md#autostart-after-a-reboot) · [Android boot permission](https://developer.android.com/reference/android/Manifest.permission#RECEIVE_BOOT_COMPLETED)

For example, a WebView that connects to an external HTTPS site can request network access in the app configuration:

```json
{
  "android": { "permissions": ["android.permission.INTERNET"] }
}
```

Muon reads the first existing file in the order `muon.json5`, `muon.jsonc`, `muon.json`. An explicit Vite `build.android.permissions` array overrides the array in that file. Build the example and check for `android.permission.INTERNET` in the packaged permission list. To change these declarations, edit the source configuration and rebuild. [Android SDK apkanalyzer](https://developer.android.com/tools/apkanalyzer)

```bash
npx muon build --target android
apkanalyzer manifest permissions dist-muon/android/com.example.notes-1-debug.apk
apkanalyzer manifest print dist-muon/android/com.example.notes-1-debug.apk
```

Declaring a permission in the manifest does not prompt the user. For example, Muon adds `FOREGROUND_SERVICE_LOCATION` for a location service. The app must also declare and obtain `ACCESS_COARSE_LOCATION` or `ACCESS_FINE_LOCATION`. Starting the service from the background may also require an `ACCESS_BACKGROUND_LOCATION` grant. The foreground page can request declared permissions using the methods below. [Location service requirements](https://developer.android.com/develop/background-work/services/fgs/service-types#location) · [Android notification permissions](https://developer.android.com/develop/ui/compose/notifications/notification-permission) · [Network security configuration](https://developer.android.com/privacy-and-security/security-config)

### Android runtime permissions

Declare a target ID in `android.permissionTargets`, for example `{ "mic": "android.permission.RECORD_AUDIO" }`. Allow the built-in functions `muon.permissions.mic.getState` and `muon.permissions.mic.request` for the page. It can then call `muon.permissions.getState("mic")` to check the grant or `muon.permissions.request("mic")` to request it from the foreground Activity. Each additional target needs its own allowed operations.

Both operations return `"granted"`, `"denied"`, or `"not-required"`. A request rejects if Android interrupts it or no foreground Activity is available. [Request runtime permissions](https://developer.android.com/training/permissions/requesting)

Plugins that authorize individual devices register `muon.permissions.<target>.getState` and `muon.permissions.<target>.request` in their native function catalog. Each function accepts a provider-issued connection ID as a string and returns the permission state as a string. A resource-independent operation takes no arguments. Keep a request pending until the OS responds. If the device disconnects, reject requests for its expired ID with `permission_target_gone`. Check the grant again when opening the resource.

For a target named `attachments`, a page calls `muon.permissions.request({ id: "attachments", resourceId: connectionId })`. In validate mode, import `request` from `muon:permissions` and allow `muon.permissions.attachments.request` for that importer in the providing plugin's entry. If the plugin needs Android classes or manifest components, include its AAR in `android.libraries`.

### Import with validate mode

Remove `pluginAccess: false` from Vite and configure allowed importers and functions in `muon.json`:

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "internal",
      "imports": [{
        "sources": ["src/**"],
        "allow": ["muon.environments.*", "muon.fs.readTextFile", "muon.fs.writeTextFile"]
      }]
    }]
  }
}
```

```ts
import type {} from 'muon-ui';
import { getRuntimeInfo } from 'muon:environments';
import { readTextFile, writeTextFile } from 'muon:fs';

const runtime = await getRuntimeInfo();
await writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await readTextFile('note.txt', 'utf8');
```

`sources` selects paths relative to the project root; `packages` selects npm package names. Vite checks direct imports, and the native host checks each generated capability ID against its allowed functions. Validate mode does not expose `window.muon`. Unsupported functions and unmatched patterns fail at build time. Build separate Android and desktop JavaScript bundles with their respective targets.

Omitting `plugin.pages` accepts RPC from the trusted asset origin's main frame. Explicit values are limited to `asset://main/**` and `https://main.asset.muon.invalid/**`. An empty list disables the bridge. Unsupported conditions, including path-specific filters, fail the build.

`sources` and `packages` are build-time import checks. Code in the same page that obtains a valid capability can use its allowed functions. Runtime authentication of individual JavaScript files and isolation from same-origin iframes accessing the parent page are not guaranteed. WebMessage supplies origin and main-frame status, without the caller's JavaScript file or full document URL. See [WebMessageListener](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener) and [Android limitations](./limitation.md#android-webview-backend).

Relative `muon.fs` paths refer to the application's private files directory. Data survives updates with the same application ID and signing key, and is removed by uninstalling. `content://` URIs and file dialogs are unavailable. See the [builtin reference](./muon-built-in-plugin-reference.md) for API usage. Unsupported Android functions are not exposed and are not replaced with no-ops.

Android does not enforce CEF destination policies such as `network.allow`. Cleartext HTTP is disabled by default. Network features requiring their own permission dialog, including local network access, are unavailable through the public build path. [Build-time permissions and runtime grants](#build-time-permissions-and-runtime-grants) · [Android limitations](./limitation.md#android-webview-backend) · [Android local network permission](https://developer.android.com/privacy-and-security/local-network-permission)

## System bars and safe areas

Control Android status and navigation bars independently through `muon.android.systemBars`. Initial settings belong in `android.systemBars` in `muon.json`, or `build.android.systemBars` in Vite.

```json
{
  "android": {
    "systemBars": {
      "statusBar": { "visible": true, "icons": "dark" },
      "navigationBar": { "visible": true },
      "contentLayout": "safe-area"
    }
  }
}
```

The default layout is `safe-area`. Muon reserves bar and cutout clearance outside the WebView, including on OS versions that draw behind system bars. In `edge-to-edge` mode, the WebView fills the window and the page positions controls using variables such as `--muon-safe-area-top`. These variables describe clearance still needed by web content, so they are zero in `safe-area` mode. Do not add the same space in both native layout and CSS.

At runtime, `configure()` changes only specified fields. It shares requested state with the existing fullscreen API and restores runtime requests after Activity recreation. A new process starts from build-time settings. Users can reveal hidden bars temporarily with an OS swipe gesture. `getState().actual` contains OS-reported values and cannot guarantee detection of that transient reveal.

Android versions and window modes, including multiwindow, may adjust visibility requests. Handle requested and observed values separately. Dark navigation icons are unsupported on API 24 and 25. See the [builtin reference](./muon-built-in-plugin-reference.md#android-system-bars-and-safe-areas) for APIs and CSS variables, and [Android edge-to-edge](https://developer.android.com/develop/ui/views/layout/edge-to-edge) for OS conditions.

## Local notifications and OS settings

Enable notifications through the shared `notifications` configuration, and specify Android's small icon and purpose categories through `android.notifications`. A category ID is also its OS channel ID on API 26 and later.

```json
{
  "notifications": { "enabled": true, "defaultCategory": "orders" },
  "android": {
    "notifications": {
      "smallIcon": "icons/notification.png",
      "channels": [
        {
          "id": "orders",
          "name": "Orders",
          "description": "Order progress and collection",
          "importance": "default"
        }
      ]
    }
  }
}
```

`smallIcon` must be a square PNG, 24–1024 pixels, containing a white silhouette on a transparent background. Colored images, fully opaque images, and reuse of a launcher icon are rejected. The build generates 24 dp icons for each density. Configure the ordinary application icon separately, for example through `android.icon`.

Startup and posting a notification do not trigger a permission prompt. Explain the purpose before requesting permission in a notification-enabled build. Disabling notifications also disables the notification APIs. [Build-time permissions and runtime grants](#build-time-permissions-and-runtime-grants)

Enabling notifications registers the `notifications` permission target. To use the example in validate mode, allow `muon.permissions.notifications.request`, `muon.notifications.getStatus`, and `muon.notifications.post` for the page.

```ts
import { getStatus, post } from "muon:notifications";
import { request } from "muon:permissions";

const permission = await request("notifications");
if (permission !== "denied" && (await getStatus()).app.state === "enabled") {
  await post({
    id: "order-42",
    title: "Order ready",
    body: "Your order is ready to collect.",
    data: { orderId: 42 },
  });
}
```

Static channels are registered at startup. To add channels dynamically, call `ensureChannel()` before posting. Existing importance and user settings are preserved. API 24 and 25 have no channel feature: use statically declared categories; `ensureChannel()` and `getChannel()` are unsupported. `defaultCategory` must reference a statically declared ID. See [Android channels](https://developer.android.com/develop/ui/views/notifications/channels).

Use `muon.android.settings.open()` for application details, application notification settings, or a registered channel's settings. Read `muon.permissions.getState("notifications")` or `getStatus()` again after resuming. Opening a screen does not reveal whether the user changed a setting.

Notification operations can start an exited application. Events received before page initialization are also saved. Combine a subscription with pending-event retrieval, deduplicate by `eventId`, and acknowledge processed events. APK replacement may remove OS notifications, but updates preserving application ID and data retain saved pending events. Muon does not repost automatically. See [events and storage limits](./muon-built-in-plugin-reference.md#notification-events-and-acknowledgement) and [Android update behavior](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010).

Scheduled notifications, FCM, and notification actions that complete work directly in the background are unavailable. Notification buttons open this application and deliver an action ID. Use [services](services.md) for work that continues after the UI closes.


## Sign a release APK

With the Android SDK and `android.signing` configured, `muon pack --all` generates a signed release APK alongside desktop packages.
If you request all targets without specifying formats and signing is unconfigured, muon warns and continues with the other packages.
Explicit APK requests using `--target android` or `--type apk` require signing.
The same SDK detection rules apply as for builds. The command fails if the SDK is missing and Android is the only eligible target, as with `--all --type apk`.

With the Vite configuration above, `muon pack` builds the web assets, generates a release APK, signs it, and verifies the signature. You do not need to run `muon build` or `vite build` first.

Keep your keystore outside web assets and Vite's `public` directory. To create a new key, run the following and enter its password and certificate details interactively:

```bash
mkdir -p "$HOME/.local/share/notes-signing"
keytool -genkeypair -keystore "$HOME/.local/share/notes-signing/release.p12" \
  -alias release -keyalg RSA -keysize 2048 -validity 10000
```

Add this object as `android.signing` in `muon.json`. Specify the actual keystore path; `$HOME` is not expanded inside configuration strings:

```json
{
  "keystore": "/home/me/.local/share/notes-signing/release.p12",
  "keyAlias": "release",
  "storePasswordEnv": "NOTES_STORE_PASSWORD",
  "keyPasswordEnv": "NOTES_KEY_PASSWORD"
}
```

Omit `keyPasswordEnv` if the key and keystore passwords are the same. Store environment variable names, never password values, in configuration. For example, in Bash:

```bash
read -rs -p 'Keystore password: ' NOTES_STORE_PASSWORD
export NOTES_STORE_PASSWORD
npx muon pack --target android --type apk
unset NOTES_STORE_PASSWORD
```

If you configured `NOTES_KEY_PASSWORD`, set that variable too. In CI, populate these variables from your secret store.

The verified release APK is written to `artifacts/apk/com.example.notes-1-release.apk`. Its adjacent `.json` includes the public certificate's SHA-256 digest, without credentials. Incomplete signing settings and the default Android debug certificate are rejected. See [Android app signing](https://developer.android.com/studio/publish/app-signing).

For updates, preserve `applicationId` and the signing key, increase `versionCode`, and run pack again. Debug and release APKs normally use different keys, so switching from debug to release requires uninstalling the debug app, which also removes its data.

## Install and inspect the application

Enable USB or wireless debugging and connect with adb. Set `ANDROID_SERIAL` when multiple devices are connected:

```bash
adb devices
export ANDROID_SERIAL=your-device-serial
adb install -r artifacts/apk/com.example.notes-1-release.apk
adb shell am start -W -n com.example.notes/dev.muon.runtime.MuonAppActivity
adb logcat -s MuonActivity AndroidRuntime chromium
```

On startup failures, inspect the on-screen diagnostic and logcat. For build failures, inspect CLI output and generated files under `.muon/android`. Rebuild using the public CLI.

## Prebuilt native plugins

Supply a `.so` for each selected ABI through `android.plugins`. Put permissions and plugin-specific settings in a matching `plugin.plugins` entry. Compiling plugin sources is not provided:

```json
{
  "android": {
    "plugins": [{
      "name": "calculator",
      "soname": "libcalculator.so",
      "libraries": {
        "arm64-v8a": "plugins/arm64-v8a/libcalculator.so",
        "x86_64": "plugins/x86_64/libcalculator.so"
      },
      "metadata": "plugins/calculator.json"
    }]
  },
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "calculator",
      "imports": [{ "sources": ["src/**"], "allow": ["muon.calculator.*"] }],
      "config": { "precision": "double" }
    }]
  }
}
```

This example uses `import { add } from 'muon:calculator'`. The plugin producer supplies its TypeScript declarations. Add an `internal` entry to use builtins too. In simple mode, place `allow` directly on the entry instead of using `imports`.

The producer supplies the following JSON file as `metadata`. Replace each hash with the library's SHA-256 after stripping and any other post-processing:

```json
{
  "schemaVersion": 1,
  "functions": ["muon.calculator.add"],
  "sha256": {
    "arm64-v8a": "<64 lowercase hexadecimal digits>",
    "x86_64": "<64 lowercase hexadecimal digits>"
  }
}
```

Metadata is required in validate mode. The build checks ABI hashes and resolves exact names and wildcards against each plugin's own function catalog. Startup also checks allowed functions against actual registrations, reporting the plugin name on mismatch. Metadata is optional in simple mode; when supplied, the same checks apply. Android binaries are never executed on the build host.

The builder also validates registration names, SONAME, ABI, `muon_init_plugin`, dependencies, and 16 KiB alignment. Plugin-specific configuration values must be strings. Common `signature` and `salt` settings are rejected on Android; use the metadata's ABI-specific SHA-256 hashes. Buffers, callbacks in both directions, returned native function proxies, and their release follow the shared plugin ABI. See [plugin development](./muon-plugin-develop.md).

## Services and unsupported features

The service types and network settings you configure determine which permissions appear in the APK. [Build-time permissions and runtime grants](#build-time-permissions-and-runtime-grants)

FCM notification delivery and background processing remain follow-up work. Current APKs run without Firebase configuration.

QuickJS services are bundled into a single ESM file on the build host, keeping allowed native modules external. Code is included in the APK and updated with the application. Persistent data stays separate. Arbitrary npm packages, full Node.js compatibility, and independent JavaScript updates are unsupported. See the [service guide](services.md) for configuration and runtime facilities.
