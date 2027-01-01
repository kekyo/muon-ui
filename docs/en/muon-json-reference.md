# muon.json reference

For the `android` section, supported common settings, and signing, see [building and distributing Android apps](./android.md). CEF settings apply to desktop apps.

`muon.json` determines muon's behavior, and some features can only be decided by this file.
In particular, whitelists that permit behavior cannot be changed programmatically.

Configuration files are searched in the order `muon.json5`, `muon.jsonc`, and `muon.json`.

> Note: Regardless of filename extension, all of these files are parsed as JSON5.

When launching from the muon Vite plugin (`vite dev`), if the configuration file does not exist or cannot be parsed, a warning is shown and the project starts with all settings at their defaults.
With `muon run`, if the configuration file does not exist, muon starts with only the generated development settings.
If an existing file cannot be read or parsed, it is an error.

On the other hand, `muon build` treats a missing configuration file as all defaults, but if an existing file cannot be read or parsed, it is a build error.
It is also an error when a configuration file explicitly specified by `--config` does not exist.

The following example shows a desktop `muon.json` file.

```json
{
  "iconPath": "icons/app.png",
  "config": {
    "apiBaseUrl": "https://api.example.com"
  },
  "browser": {
    "userAgent": "MyApp/1.0",
    "initialWindowState": "normal",
    "backgroundColor": "system",
    "titleBarType": "muon",
    "initialTitleBarVisibility": true,
    "keybinds": {
      "devtools": "f12",
      "zoomIn": "ctrl+plus",
      "zoomOut": "ctrl+minus"
    }
  },
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.examples.com/images/**"
    ]
  },
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": [
              "muon.environments.getConfigValues",
              "muon.environments.getCommandLine"
            ]
          },
          {
            "packages": ["@example/trusted-muon-helper"],
            "allow": ["muon.fs.readTextFile"]
          }
        ]
      },
      {
        "name": "foobar",
        "config": {
          "foobar.mode": "strict"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["foobar.native.*"]
          }
        ]
      }
    ]
  },
  "cdp": {
    "enable": true,
    "port": 9222
  }
}
```

## Top-level keys

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `iconPath` | `string` | muon default icon | PNG file used as the static application icon. |
| `config` | `readonly object` | `{}` | Application string key-value settings available to renderer code. |
| `notifications` | `object` | `{ "enabled": false }` | Shared local notification settings for Android and CEF. |
| `android` | `object` | None | [Android build and display settings](./android.md). |
| `sqlite` | `object` | None | [Database names and page permissions](#sqlite-key). |
| `services` | `object` | `{}` | Services that run independently of the UI. |

- `iconPath` accepts only `.png`. Relative paths are resolved from the directory where `muon.json` is located.
- `iconPath` is the shared source for Windows PE/NSIS, Linux desktop, and the startup title-bar icon.
  Internally, it is placed at `asset://main/.muon/app-icon.png"`.
  Therefore, if an existing asset has the same entry, the build fails.
- To use separate icons only for Windows or only for Linux, specify `windows.resource.iconPath` or `linux.desktop.iconPath` respectively as overrides.
- To change only the title-bar icon of a normal browser window at runtime, use `window.muon.browser.setTitleBarIcon()`.

## sqlite key

Register each database by name in `sqlite.databases`. Use `pageAccess` to grant the UI `"read"` or `"read-write"` access. The latter allows creation and updates. Omitting `pageAccess` prevents the UI from opening that database.

Here both the UI and `sync` can update `notes`. The service must create `cache` before the UI can read it. Only the service can open `logs`.

```json
{
  "sqlite": {
    "databases": {
      "notes": { "pageAccess": "read-write" },
      "cache": { "pageAccess": "read" },
      "logs": {}
    }
  },
  "plugin": {
    "mode": "simple",
    "plugins": [{ "name": "internal", "allow": ["muon.sqlite.open"] }]
  },
  "services": {
    "sync": {
      "runtime": "quickjs",
      "entry": "services/sync.ts",
      "io": {
        "sqlite": { "notes": "read-write", "cache": "read-write", "logs": "read-write" }
      }
    }
  }
}
```

Also grant `muon.sqlite.open` in `plugins[].allow` for `simple` mode or the calling module's `plugins[].imports[].allow` for `validate` mode. `plugin.pages` selects eligible page URLs. Omit `services` if only the UI uses SQLite.

Grant each service its own `services.<ID>.io.sqlite` permissions. UI and `io.fs.data` permissions do not grant SQLite access. Use the exact registered name, consisting of 1–64 ASCII letters, digits, underscores or hyphens. Names must be unique ignoring case. Reserved names include `CON`, `NUL`, `PRN`, `AUX`, `COM0` through `COM9` and `LPT0` through `LPT9`.

On Linux, Windows and macOS, pages and services share `muon-sqlite/notes.db` within one browser profile. A different profile uses a separate file.

On iOS the file lives at `Library/Application Support/muon-sqlite/notes.db` in the app container. Android stores `muon-sqlite-notes.db` in the [app's database directory](https://developer.android.com/reference/android/content/Context#getDatabasePath(java.lang.String)). Notification history uses a separate file. Paths, URIs and `:memory:` are unsupported.

See [opening a database from the UI](./muon-built-in-plugin-reference.md#muonsqlite-namespace) and [sharing SQLite with a service](./services.md#sharing-sqlite-with-the-ui).

## services key

Keys are service IDs of up to 64 ASCII letters, digits, `_`, `.`, or `-`, starting with a letter. Paths are resolved relative to this configuration file.

| Key | Type | Default or condition | Meaning |
| --- | --- | --- | --- |
| `runtime` | `"native" \| "quickjs" \| "node"` | Required | Service runtime. The `node` runtime is available on desktop. |
| `artifact` | `string` | Required for native | SDK-generated service artifact `muon-plugin.json` |
| `project` | `string` | Required for Node.js | Directory containing the service’s `package.json`. Relative paths resolve from `muon.json`. |
| `entry` | `string` | Required for QuickJS and Node.js | JS/TS file with a `defineService()` default export. Node.js resolves this path relative to `project`. |
| `autostart` | `boolean` | `false` | Resident preference when no saved user override exists |
| `config` | `object` | `{}` | String keys and values supplied to the service; NUL is disallowed |
| `plugins` | `object` | QuickJS only | Named native plugins with `native`, `allow`, and optional `config` |
| `android` | `object` | Required for Android | `foregroundServiceType` and `notification`; specialUse also requires `specialUseSubtype` |

See the [service guide](services.md) for implementations, Android purposes and notifications, autostart changes, and page communication. Grant page access separately under `plugin`.

## config key

`config` stores application settings as string key-value pairs. Keys and values must both be strings, and muon does not assign meaning to their contents.
The muon app reads the effective object with `muon.environments.getConfigValues()`.

When muon app starts with multiple configuration files, their `config` objects are merged in command-line order.
A later value replaces an earlier value with the same key, and keys that do not conflict are added.
There is no deletion syntax, so a later configuration cannot remove an earlier key.

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com",
    "environmentName": "production"
  }
}
```

Because all values are available to renderer code, do not store passwords, tokens, or other secrets in `config`.
`plugin.plugins[].config` is a separate setting table passed only to the corresponding native plugin during initialization.

## notifications key

`notifications` configures local notifications on Android, Windows, and Linux.

| Key | Type | Default | Purpose |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | Include notification APIs and deployment metadata in the build |
| `defaultCategory` | `string` | None | Category ID used when `post()` omits it |

```json
{
  "notifications": {
    "enabled": true,
    "defaultCategory": "orders"
  }
}
```

Enabling notifications does not request OS permission implicitly. Also allow the required functions through `plugin.plugins`. Disabled builds expose no notification API, so remove notification imports and permission entries as well.

`defaultCategory` must be a nonempty string of at most 128 UTF-16 code units. On Android, it must identify an entry in `android.notifications.channels`. CEF treats it as an arbitrary purpose category and does not require Android settings. See the [Android guide](./android.md#local-notifications-and-os-settings) for small icons, channels, and initial system bar settings.

Starting an application from a notification also requires OS support and deployment registration. `enabled: true` alone does not guarantee launch support. See the [shared notification API](./muon-built-in-plugin-reference.md#shared-notification-api) and [notification deployment registration](./package-install-location-advanced-topics.md#notification-deployment-registration).


## browser key

The table lists desktop defaults. On Android, the default start page is `https://main.asset.muon.invalid/index.html`. See [Android configuration](./android.md#configuration-and-muon-apis).

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `startPage` | `string` | `"asset://main/index.html"` | URL loaded first at startup. |
| `userAgent` | `string` | `""` (CEF default behavior) | Full User-Agent string used by the browser. |
| `profile` | `string` | state profile | Directory where the Chromium profile is saved. |
| `initialWindowState` | `string` | `"normal"` | Window state at startup. |
| `backgroundColor` | `string` | `"system"` | Browser background color before page load or when the page does not specify a background color. |
| `titleBarType` | `string` | `"muon"` | Title-bar implementation for normal browser windows. |
| `contextMenu` | `object` | `{"mode":"standard"}` | Native context menu settings for the page area. |
| `initialTitleBarVisibility` | `boolean` | `true` | Whether to show the muon custom title bar at startup. |
| `keybind` | `object` | `{}` | Keyboard shortcuts assigned to browser operations. |
| `allowUnsafeJavaScriptParentAccess` | `readonly string[]` | `[]` | List of URLs that allow JavaScript access from popup pages to their parent page. |

- `userAgent` is applied at startup and shared by the main window and popups.
  For example, `"MyApp/1.0"` sets both the HTTP `User-Agent` header for page loads and `fetch` requests and JavaScript's `navigator.userAgent` to that string.
  It replaces the entire string rather than appending to the default. Restart the app to apply a change.
  Omitting it or specifying an empty string uses [CEF's default User-Agent behavior](https://cef-builds.spotifycdn.com/docs/147.0/structcef__settings__t.html).
  When loading multiple config files, the last specified `userAgent` wins; a file that omits it preserves the previous value. An empty string in a later file clears the override.
  Non-string values (including `null`) and strings containing CR, LF, or NUL are configuration errors.
  This setting controls the User-Agent string; it does not provide individual settings for User-Agent Client Hints (`navigator.userAgentData` or `Sec-CH-UA` headers).
- When `profile` is a relative path, it is resolved relative to `muon.json`.
  If `profile` is not explicitly set, `<appId>/profile/` under the user state directory is used.
- `initialWindowState` can be `"normal"`, `"hidden"`, `"minimized"`, `"maximized"`, or `"fullscreen"`.
  However, the final display state may be adjusted by the OS or window manager.
- `backgroundColor` can be `"system"` or an RGB hexadecimal value in `"RRGGBB"` / `"#RRGGBB"` format.
  `"system"` is applied as black or white when the OS light/dark setting can be read, and otherwise uses CEF's default value.
- `titleBarType` can be `"muon"` or `"native"`.
  `"muon"` uses the theme-aware title bar provided by libmuon-ui, while `"native"` uses OS/window-manager native decorations.
  On Linux, when `"native"` is specified, X11 delegates decoration to the window manager.
  If muon decides that native decorations cannot be used, such as on Wayland, it logs a warning and falls back to behavior equivalent to `"muon"`.
  With the `"muon"` title bar, specifying `-webkit-app-region: drag` in CSS for any element in the page lets that area drag the window.
  Specify `-webkit-app-region: no-drag` for elements that should receive normal page operations, such as links, buttons, and input fields.
- `contextMenu.mode` can be `"standard"`, `"disabled"`, or `"custom"`.
  `"standard"` shows CEF's standard menu items such as copy and paste, and adds registered muon custom items.
  `"disabled"` does not show the native context menu, including both standard and custom items.
  `"custom"` removes CEF standard items and shows only registered muon custom items.
- `initialTitleBarVisibility` specifies whether to show the normal browser window title bar initially.
  If `false`, the title bar is hidden immediately after startup.
- The startup title-bar icon is generated from `iconPath` during the distribution build.
  If the page specifies a favicon, muon tries favicon URLs reported by CEF in order and applies the first image that can be fetched and converted.
  On page navigation, if no favicon exists or if fetching/conversion fails, it returns to the generated initial title-bar icon or the built-in muon icon.
  Fetching favicon URLs is subject to the same network restrictions as normal page requests.
  Favicon responses are limited to 1 MiB regardless of image format. PNG images must also have width and height of 256 px or less and a total pixel count of 65,536 or less. Candidates exceeding these limits are not used, and muon falls back to the next candidate or the initial icon.
  These limits apply only to icon decoding paths for title-bar, application, and tray icons. Normal page `<img>` elements and similar content are left to CEF image processing.
  The `"muon"` title bar can use image formats the browser can display, such as SVG, while the `"native"` title bar can use only images loadable as PNG.
  On Linux with `"native"`, title-bar-related settings may not be reflected correctly.
- `keybind` can specify `devtools`, `reload`, `hardReload`, `fullscreen`, `zoomIn`, `zoomOut`, `resetZoom`, and `recycle`.
  Values are strings that connect modifiers and keys with `+`, such as `"ctrl+shift+i"`.
  Modifiers can be `shift`, `ctrl`/`control`, `alt`, and `meta`/`cmd`/`command`/`super`.
  Keys can be `f1` through `f24`, `a` through `z`, `0` through `9`, `plus`, `equal`, `minus`, `backspace`, `tab`, `enter`/`return`, `escape`/`esc`, `space`, `insert`, `delete`/`del`, `home`, `end`, `pageup`, `pagedown`, `left`, `right`, `up`, and `down`.
  Empty strings, modifier-only definitions, and duplicate shortcuts are configuration errors.
- `allowUnsafeJavaScriptParentAccess` is a compatibility setting that reduces safety. Usually, you should not specify this item.
  When omitted or an empty array, JavaScript access from popup pages to parent pages is not allowed.
  In this case, popups are opened as independent windows equivalent to `noopener`, and `window.open()` returns `null`.
  If the page specifies `noopener` or `noreferrer`, `window.opener` is also `null` regardless of the allow list.

## linux key

`linux.desktop` is Linux desktop entry metadata for distribution builds.
This setting is used only at build time by `muon build` and `muon pack`, and is excluded from runtime settings embedded into `muon-core` or the launcher.

```json
{
  "linux": {
    "desktop": {
      "desktopId": "com.example.my-app",
      "name": "My App",
      "comment": "Example app",
      "iconPath": "icons/app.png",
      "categories": ["Utility"],
      "startupNotify": true
    }
  }
}
```

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `desktop.desktopId` | `string` | Derived from `appId` | `.desktop` filename, `StartupWMClass`, Wayland app ID, and X11 WM_CLASS. |
| `desktop.name` | `string` | `package.json` name | Application name displayed in the launcher. |
| `desktop.comment` | `string` | `package.json.description` | `Comment` in the desktop entry. |
| `desktop.iconPath` | `string` | `iconPath` or muon default icon | PNG icon override used only for Linux targets. |
| `desktop.categories` | `string[]` | `["Utility"]` | Desktop menu category. |
| `desktop.startupNotify` | `boolean` | `true` | `StartupNotify` in the desktop entry. |

- `desktop.iconPath` accepts only `.png`. The input PNG is normalized during the build and placed as `muon-desktop-icon.png` in the Linux distribution directory.
- When `desktopId` is omitted, a valid D-Bus `appId` is used unchanged; otherwise a stable ID is generated from its hash. An explicitly configured `desktopId` must be a valid D-Bus application ID when notifications are enabled.
- When launched from a portable distribution (`.tar.gz`), `muon-launcher` prepares CEF directly under the extracted `<packageName>/<target>` directory, places the CEF profile in `profile/` under the same directory, and creates or updates `~/.local/share/applications/<desktopId>.desktop`.
  `Exec` and `TryExec` point to absolute paths in the extracted directory. `Icon` normally points to an image there. With notifications enabled, the image is registered in the user icon theme and `Icon` uses `desktopId`.
- When restarted from the same extracted location, the prepared CEF is reused. When launched from a distribution extracted to another directory, CEF preparation and desktop entry update are performed for that location.
- AppImage prepares its runtime in the user's state directory and registers the original AppImage for menu and enabled autostart entries. Launch it directly after moving or renaming it to update these entries. See [creating and running AppImages](./muon-cli-advanced-topics.md#creating-and-running-appimages).
- `muon pack --type deb` generates `/usr/share/applications/<desktopId>.desktop` and `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png`.
  Runtimes installed by deb contain `muon-install.json`, and `muon-launcher` does not create a new desktop entry in the user's home directory.
  An existing muon-managed user desktop entry is updated to the deb installation. Its destination is `/usr/bin/<packageName>` with notifications disabled, or `/usr/lib/<packageName>/<target>/<launcher>` when enabled. Notification-enabled packages also install D-Bus activation registration. See [notification deployment registration](./package-install-location-advanced-topics.md#notification-deployment-registration).
- Relative paths are resolved from the directory of the file where the value is defined.
  CLI/Vite options use the project root, and `muon.json` uses the configuration file directory.
- Linux icon resolution order is CLI/Vite option `linuxDesktop.iconPath` or `--linux-icon`, `linux.desktop.iconPath` in `muon.json`, unified `iconPath`, `project.json.iconPath`, then the muon default icon.
- Linux desktop metadata resolution order is, for each field, CLI/Vite option, `linux.desktop` in `muon.json`, `package.json`, then the default value.

## windows key

`windows.resource` is Windows PE/NSIS resource metadata for distribution builds.
This setting is used only at build time by `muon build` and `muon pack`, and is excluded from runtime settings embedded into `muon-core` or the launcher.
`windows.codeSigning` is also used only at build time and is not embedded into runtime settings.

```json
{
  "windows": {
    "resource": {
      "iconPath": "icons/app.png",
      "productName": "My App",
      "fileDescription": "My App",
      "companyName": "Example Inc.",
      "version": "1.2.3",
      "copyright": "Copyright Example Inc."
    },
    "codeSigning": {
      "command": "signtool",
      "args": ["sign", "/fd", "SHA256", "{path}"],
      "targets": ["runtime", "launcher", "nsisInstaller", "nsisUninstaller"]
    }
  }
}
```

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `resource.iconPath` | `string` | `iconPath` or muon default icon | PNG icon override used only for Windows targets. |
| `resource.productName` | `string` | `package.json` name | `ProductName` in the Windows version resource. |
| `resource.fileDescription` | `string` | `package.json.description` | `FileDescription` in the Windows version resource. |
| `resource.companyName` | `string` | `package.json.author` | `CompanyName` in the Windows version resource. |
| `resource.version` | `string` | `package.json.version` | `FileVersion`/`ProductVersion`. Fixed values are normalized to four elements. |
| `resource.copyright` | `string` | `package.json.copyright` | `LegalCopyright` in the Windows version resource. |
| `resource.language` | `number` | `1033` | Language ID for the version resource and icon resource. |
| `resource.codePage` | `number` | `1200` | Code page for the version resource. |
| `codeSigning.command` | `string` | none | External signing command executed for each signing target file. |
| `codeSigning.args` | `string[]` | none | Arguments for the signing command. `{path}` is required. |
| `codeSigning.targets` | `string[]` | all signing targets | Select from `runtime`, `launcher`, `nsisInstaller`, and `nsisUninstaller`. |

- `resource.iconPath` accepts only `.png`. muon automatically generates the `.ico` file required by Windows PE/NSIS during the build.
- Relative paths are resolved from the directory of the file where the value is defined.
  CLI/Vite options use the project root, `muon.json` uses the configuration file directory, and `project.json` uses the project root.
- Windows icon resolution order is CLI/Vite option `windowsResource.iconPath` or `--windows-icon`, `windows.resource.iconPath` in `muon.json`, unified `iconPath`, `project.json.iconPath`, then the muon default icon.
- Windows resource metadata resolution order is, for each field, CLI/Vite option, `windows.resource` in `muon.json`, `project.json`, `package.json`, then the default value.
  However, when `--package-version` is specified for `muon pack`, `resource.version` uses the `--package-version` value in the position of `package.json.version`.
  Explicit Windows resource versions from `--windows-version`, `muon.json`, or `project.json` still take precedence over `--package-version`.
- Windows code signing resolution order is CLI/API option, Vite plugin `build.windowsCodeSigning`, then `windows.codeSigning` in `muon.json`.
  `command` is not a signing implementation provided by muon, but a `signtool` or signing wrapper script supplied by CI or the developer environment.
  In `args`, `{path}` is replaced with the signing target file path, `{target}` with a muon target such as `windows-amd64`, and `{kind}` with the signing target kind.
- If `version` is `1.2.3`, the PE fixed value and NSIS `VIProductVersion` / `VIFileVersion` become `1.2.3.0`.
  The original `1.2.3` is used for the string versions of `FileVersion` / `ProductVersion`.
- `muon build` directly updates PE file resources with `muon-builder resource` after embedding the launcher configuration.
  Code-signing signatures for `runtime` and `launcher` are executed after this PE update.
- `muon pack --type nsis` outputs `Icon`, `UninstallIcon`, `VIProductVersion`, `VIFileVersion`, and `VIAddVersionKey` to the NSIS script from the same resolved metadata.
  To align display information for the setup executable and `Uninstall.exe`, NSIS directives are used instead of PE post-processing for NSIS.
  Code signing for `nsisInstaller` and `nsisUninstaller` is also executed through NSIS `!finalize` / `!uninstfinalize`.
  NSIS `Name` / `DisplayName` / installer path / uninstall registry key / state deletion target are separated by Windows architecture, while Windows resource metadata such as `ProductName` and artifact filenames keep the same metadata rules.

## asset key

The settings below describe desktop assets. On Android, specify a directory whose contents will be bundled in the APK at build time.

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `sourcePath` | `string` | `assets` | Asset directory or ZIP file exposed as `asset://` URLs. |

- When `sourcePath` is omitted, `assets` in the same directory as the executable is used.
  Relative paths are resolved relative to `muon.json`.
  If a directory is specified, its contents can be referenced as `asset://main/...`.
  If a ZIP file is specified, the contents inside the ZIP can be referenced as `asset://main/...`.

> Note: `signature` and `salt`, which are not listed here, are values automatically calculated and inserted during `muon build` or `muon pack`.
> Their explanation is omitted.

## network key

These settings control web page requests on desktop. Specifying them for Android produces a build warning. WebView network access follows Android permissions and the app's network security configuration. See [Android WebView limitations](./limitation.md#android-webview-backend).

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `allow` | `readonly string[]` | `["asset://**", "data:image/**"]` | List of URL patterns allowed to load. |
| `authorizedOrigin` | `readonly object[]` | `[]` | Allows additional network access for requests originating from specified origins. |
| `localAccess.allowInsecureLocalhost` | `boolean` | `false` | Ignores invalid HTTPS certificate errors for localhost. |
| `localAccess.loopbackOrigins` | `readonly object[]` | `[]` | Origins granted permission to access the loopback network. |
| `localAccess.localNetworkOrigins` | `readonly object[]` | `[]` | Origins granted permission to access the local network. |

- `allow` is a whitelist.
  If an empty array is specified, all network access, including local assets, is disallowed.
  `data:` protocol URLs are also subject to this list. The default permits image data through `data:image/**`; an explicit `allow` array replaces that default, so include the pattern when it is still needed.
  `data:**` also includes `data:text/html,...`, so if HTML generated from untrusted input is loaded, it may lead to arbitrary HTML or JavaScript execution, UI spoofing, or access to allowed networks.
  URL patterns can use `*` and `**`.
  `*` does not cross `:`, `/`, `?`, or `#` separators, while `**` matches all following characters.
  Pattern matching is case-sensitive.
- Each `authorizedOrigin` element must specify `scheme` and `domain`, and should specify `port` only when necessary.
  - `scheme` and `domain` are normalized to lowercase.
  - `domain` cannot contain `:`, `/`, `?`, `#`, or `*`.
  - If `port` is specified, it must be an integer from `1` through `65535`.
  - This setting behaves similarly to privilege delegation, so specify only origins that can be trusted as request origins, such as trusted authentication providers.
- Elements of `localAccess.loopbackOrigins` and `localAccess.localNetworkOrigins` use the same exact `scheme`, `domain`, and `port` matching.
  These lists control only the Local Network Access permission requested by CEF, so destination URLs must also be allowed by `allow`.
  The combined legacy Local Network Access permission is accepted only when the same origin is present in both lists.
- `localAccess.allowInsecureLocalhost` enables Chromium's localhost-only certificate error bypass in the browser process.
  It neither permits a destination through `allow` nor grants Local Network Access permission.
  Keep it disabled unless the application must connect to a localhost HTTPS endpoint with an invalid development certificate.
  Like other scalar settings, a value in a later-loaded config overrides an earlier value; when every config omits it, the effective value is `false`.
  `muon build` embeds the value from `muon.json`, so it also applies to distribution builds.

## plugin key

The table lists desktop defaults. Android bundles external plugins in the APK. Only the main frame on the asset origin can use plugins allowed by `pages`. See [Android plugin configuration](./android.md#import-with-validate-mode).

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `path` | `string` | `"./plugins"` | Directory searched for external plugin files. |
| `mode` | `"validate" \| "simple"` | `"validate"` | Exposure method for plugin namespaces and functions. |
| `pages` | `readonly string[]` | `["asset://main/**"]` | List of URLs where plugin namespaces and functions can be referenced from pages. |
| `plugins` | `readonly object[]` | `[]` | List of plugins to enable. |
| `plugins[].name` | `string` | none | Name of the plugin to enable. |
| `plugins[].config` | `readonly object` | `{}` | String key-value settings passed during plugin initialization. |
| `plugins[name="internal"].config["fs.readFile.maxBytes"]` | `string` | `"67108864"` | Read limit in bytes per `muon.fs.readFile` call. |
| `plugins[name="internal"].config["fs.readTextFile.maxBytes"]` | `string` | `"67108864"` | Raw byte read limit per `muon.fs.readTextFile` call. |
| `plugins[].allow` | `readonly string[]` | none | Allow list of function paths exposed in `simple` mode. |
| `plugins[].imports` | `readonly object[]` | none | Allow list by import source used in `validate` mode. |
| `plugins[].imports[].sources` | `readonly string[]` | none | Importer path globs relative to the project root. |
| `plugins[].imports[].packages` | `readonly string[]` | none | Exact list of NPM package names that the importer belongs to. |
| `plugins[].imports[].allow` | `readonly string[]` | none | Plugin function path globs allowed by that import rule. |

- When `path` is a relative path, it is resolved relative to `muon.json`.
- When `mode` is `"validate"`, plugin functions can be called only from capability-bearing virtual module imports generated by a bundler such as Vite.
  `"simple"` exposes `window.muon` and the namespace objects under it to pages as before.
- `pages` controls only whether the plugin API bridge is injected into a page.
  In `"validate"`, the non-enumerable bridge for capability calls is injected. In `"simple"`, the `window.muon` hierarchy is injected.
  On desktop, loading pages and subresources also requires permission from `network.allow`.
- On desktop, omitting `plugins` exposes no plugin functions. In Android `simple` mode, omitting it exposes the supported built-in functions. An empty array exposes none.
  To enable built-in plugins, specify `"internal"` for `name`.
  To enable external plugins, specify the filename without extension as `name`.
  For example, when using `muon_fs_dialogs_gtk3.so`, the `name` is `"muon_fs_dialogs_gtk3"`.
  `"internal"` is reserved and cannot be used as an external plugin name.
  The same `name` cannot be specified more than once.
- `plugins[].config` is the setting table passed to that plugin during initialization.
  When omitted or `{}`, it is treated as an empty setting.
  Keys cannot be empty strings, and neither keys nor values can contain NUL characters.
  Values can only be strings. Empty strings and strings containing newlines can be specified, but objects, arrays, numbers, booleans, and null are configuration errors.
  The meaning and interpretation of multi-line values, glob/regular-expression separators, and similar formats are each plugin's responsibility.
- The built-in plugin settings `fs.readFile.maxBytes` and `fs.readTextFile.maxBytes` specify the raw byte read limit per call for `muon.fs.readFile` and `muon.fs.readTextFile`, respectively.
  Values are unsigned decimal integer strings consisting only of ASCII digits, and the entire string must fit within `uint64_t`. Leading zeros are allowed.
  Empty strings, signs, whitespace, decimal points, exponential notation, unit suffixes, and overflow are invalid.
  Both default to 64 MiB (`67108864` bytes) when omitted. `"0"` is valid: `readFile()` allows only empty ranges, and `readTextFile()` allows only empty sources.
  Invalid values do not fall back to defaults. They fail built-in plugin initialization with `must be an unsigned decimal byte count` after the relevant key name.
  Settings are fixed during plugin initialization and cannot be changed while running. They are reflected after the next launch or recycle.
  The two settings are independent and apply only to their corresponding functions. They are not quotas accumulated across multiple operations. `readTextFile()` allows sources exactly at the limit, rejects oversized sources without truncation, and performs this check before UTF-8/NUL validation.
- `plugins[].allow` is a whitelist for exposing the plugin's function paths to the `window` hierarchy in `simple` mode.
  It is required in `simple` mode and cannot be specified in `validate` mode.
  Patterns such as `muon.fs.*` can be specified.
  `*` does not cross `.` separators, while `**` matches all following characters.
  Pattern matching is case-sensitive.
  To make functions callable from a page, API bridge injection for the target page must also be allowed with `plugin.pages`.
- `plugins[].imports` is import permission for `validate` mode.
  When specifying plugin entries in `validate` mode, it is required and cannot be an empty array. It cannot be specified in `simple` mode.
  `sources` is a glob for importer paths relative to the Vite project root, and `packages` is an exact match against the `name` found by searching for the nearest `package.json` from the importer.
  The project root's own `package.json` is not a target for `packages` checks and is treated as ordinary source files.
  One or both of `sources` and `packages` can be specified. If both are specified, a match in either one is allowed.
  An import rule that specifies neither is a configuration error.
- `plugins[].imports[].allow` is the function path allowed for that import source in `validate` mode.
  It is required and cannot be an empty array.
  It can use the same glob syntax as `plugins[].allow`. On desktop, the specified glob is passed directly to runtime-side permission validation.
  On the other hand, when generating named exports for virtual modules such as `muon:executor`, the Vite side expands them to concrete function paths.
  Built-in plugin function lists are expanded from the catalog held by muon-ui. On desktop, external plugin wildcards are collected during Vite dev/build by loading the plugin with `muon-plugin-inspector` and reading metadata from `muon_init_plugin()`.
  The inspector uses `plugins[].config` and `signature`/`salt` for initialization and signature verification, but it does not call the bodies of exposed functions.
  If a wildcard cannot be expanded to any concrete named export, Vite reports an error.
  Android uses producer-supplied JSON function catalogs and ABI-specific SHA-256 hashes, expanding each plugin's permissions into concrete function paths. See [Android native plugins](./android.md#prebuilt-native-plugins) for configuration.

> Note: `capabilities` are generated at build time. On desktop, `signature` and `salt` are also calculated and inserted by `muon build` or `muon pack`. On Android, omit those two fields and use ABI-specific SHA-256 hashes.
> Their explanation is omitted.

## log key

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `level` | `string` | `"info"` | Baseline log level for all log sources. |
| `output.type` | `string` | `"stderr"` | Log output destination. |
| `output.path` | `string` | none | Output file path used when `output.type` is `"file"`. |
| `sources.muon` | `string` | `"info"` | Log level for muon itself. |
| `sources.cef` | `string` | `"warning"` | Log level for internal CEF/Chromium logs. |
| `sources.console` | `string` | `"debug"` | Log level for JavaScript console output. |
| `sources.plugin` | `string` | `"info"` | Log level for native plugin output. |

- Log levels can be `"debug"`, `"info"`, `"warning"`/`"warn"`, `"error"`, `"fatal"`, or `"off"`.
Logs are not output for sources set to `off`.
- When `level` is specified, every log source baseline is set to that value.
  Then, if `muon`, `cef`, `console`, or `plugin` are specified in `sources`, only those sources are overridden individually.
  When only `sources` is specified, unspecified sources are first aligned to the current `level` and then overridden individually.
  Therefore, if you want to keep the defaults `cef: "warning"` or `console: "debug"`, specify them explicitly in `sources` as needed.
- `output.type` can be `"stdout"`, `"stderr"`, or `"file"`.
  On POSIX environments, `"syslog"` can also be used.
  On Windows environments, `"debug"` and `"eventlog"` can also be used.
- When `output.type` is `"file"`, `output.path` is required.
- Relative paths are resolved relative to `muon.json`, and parent directories are created as needed.
  File output appends to the file.
- When `output.type` is not `"file"`, specifying `output.path` is a configuration error.

## cdp key

The settings below configure desktop remote debugging. On Android, omit `cdp.enable` or set it to `false`.

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `enable` | `boolean` | `false` | Enables Chrome DevTools Protocol. |
| `port` | `number` | `9222` | Listening port number for DevTools Protocol. |

- Setting `cdp.enable` to `true` allows external DevTools and CDP clients to connect.
  This is a development/debugging setting, so enable it in distribution builds only when necessary.
- `port` must be an integer from `1024` through `65535`.

## launcher key

| Key | Type | Default | Summary |
| :-- | :--- | :------ | :------ |
| `defaultVersionPolicy` | `string` | `"tested"` | CEF version policy used when `versionPolicy` is not saved in `muon-launcher.ini`. |
| `cefUpdateMode` | `string` | `"auto"` | Choose `"auto"`, `"prepare-only"`, `"check-only"` or `"manual"` for CEF updates. |

[Launcher settings](./muon-built-in-plugin-reference.md#muonlauncher-namespace) saved at runtime take precedence. See [CEF updates](./cef-binary-update-details-advanced-topics.md). The build generates `launcher.cefBundle` when bundling CEF. Specifying it manually causes a build error.

> Note: `appId`, which is not listed here, is automatically calculated and inserted during `muon build` or `muon pack`.
> For Node.js services, muon generates `launcher.nodeRuntime` from each service’s `engines.node` and the versions muon supports. Setting this field in user configuration produces a build error.
