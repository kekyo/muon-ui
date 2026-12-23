# muon CLI (Advanced topics)

For Android `prepare`, `build`, and `pack --type apk`, see [building and distributing Android apps](./android.md).
Use `npx muon files --target android` to [transfer files to and from an installed app](./android.md#transfer-app-files). The instructions below describe desktop builds.

muon is basically intended to be used with the Vite plugin, but it can also be developed without the Vite plugin.
In that case, use the `muon` CLI command.

## Direct launch with muon run

If you want to open an already generated local asset directory directly with muon without using the Vite development server, use `muon run`:

```bash
npx muon run
```

- `muon run` does not start the Vite development server. Therefore, HMR does not work with `muon run`.
- When Vite `server.proxy` contains one or more entries, `muon run` writes a warning to stderr because that proxy is available only through the Vite development server and is not used by the launched app.
- When `--assets` is specified explicitly, the specified local assets are launched directly as before.
- When `--assets` is omitted and `vite.config.*` contains exactly one muon Vite plugin, `muon run` runs `vite build` before startup.
  It reads Vite's `build.outDir` and `base`, places the build output under `.muon/run/assets/main/`, and launches muon with `.muon/run/assets` as `asset.sourcePath`.
  For example, with `base: "/foo/"`, output is placed in `.muon/run/assets/main/foo/`, and if `muon.json` has no `browser.startPage`, muon opens `asset://main/foo/index.html`.
- If Vite or the muon Vite plugin is absent, assets are resolved in the order `--assets`, `asset.sourcePath` in `muon.json`, then `assets/`.
  Note that `asset://main/index.html` refers to `assets/main/index.html`. The URL host portion is treated as a subdirectory.
- When `vite.config.*` contains exactly one muon Vite plugin, `muon run` reads `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost`, and `build.configPath`.
- CLI options take precedence when the same items are specified, and `open` is ignored by `muon run`.
  `build: false` is an error for Vite-backed launch when `--assets` is omitted, but when `--assets` is specified explicitly, the specified assets are launched as before.
- For `allowInsecureLocalhost`, the precedence is `--allow-insecure-localhost`, an explicitly specified Vite plugin option, `network.localAccess.allowInsecureLocalhost` in `muon.json`, then `false`.
  The CLI flag only enables the setting; there is no negative CLI form.
- Specify `--no-debugger` to disable development defaults for muon DevTools, the recycle keybind, and CDP.
- Specify `--allow-insecure-localhost` to ignore localhost HTTPS certificate errors during development.
  Passing this raw flag directly to a distribution muon-launcher is still rejected before startup.
  Configure `network.localAccess.allowInsecureLocalhost` in `muon.json` when the behavior is required in a distribution build.
- `muon run` prepares CEF before launch. If the app defines Node.js services, it also prepares Node.js and runs the executable at `runtimes/node/bin/node` in the staging directory (`node.exe` on Windows).

Unlike when using the Vite plugin, you can naturally split page management by asset host name.
For example, CEF treats `asset://main/index.html` and `asset://sub/index.html` as different origins.
This can also be applied to advanced security isolation and separation of filters through muon's whitelist.
See the local asset permissions chapter for details.

> Note: Asset host name separation also works when using the Vite plugin.
> However, by default all content files output by Vite are placed under `main/`.
> To use different asset host names, you need to configure them appropriately through the Vite build process or manually.

## Distribution builds

Distribution builds can also be generated from the `muon` CLI.

```bash
npx muon build
```

When `vite.config.*` contains the muon Vite plugin, `muon build` reads the arguments to `muon({ ... })` and uses the same build settings as `vite build`.
However, CLI options override those parameters.

When the muon Vite plugin is not configured, `muon build` does not automatically run an npm script or `vite build` for content builds.
Instead, it collects existing assets into distribution directories.
In this case, asset sources are resolved in the same way as `muon run`: `--assets`, `asset.sourcePath` in `muon.json`, then `assets/`.

`asset.sourcePath` is treated as a path relative to the directory where the configuration file is placed, or as an absolute path.
If the asset source is a directory, it is packed into `assets.zip`.
If it is a ZIP file, it is copied as `assets.zip` in the distribution destination and signed.
Also, if regular files such as `README.md` and `LICENSE` are specified in `files` in `package.json`, files that satisfy the conditions are copied directly under the distribution destination directory.
If the muon Vite plugin's `build.distributionFiles` is specified, that list is used instead of `files` in `package.json`.

For desktop apps that define Node.js services, `muon build` and `muon pack` include the service code and its runtime dependencies. The distribution launcher prepares a compatible Node.js version at startup. Runtime updates take effect on the next launch.

For desktop apps, include the tested CEF runtime to avoid a CEF download at first launch.

```bash
npx muon build --target linux-amd64 --include-cef
npx muon pack --target windows-amd64 --type nsis --include-cef
```

The build downloads or reuses the target archive and adds `cef-bundle/cef.tar.gz` to the distribution. Bundling is off by default. Set `build.includeCef` in the muon Vite plugin to enable it, or override that setting with `--no-include-cef`. The [update mode](./cef-binary-update-details-advanced-topics.md) applies to both kinds of distribution. Node.js services may require a separate download.

Use a selector such as `--target linux-amd64` to narrow the build.
`muon build --all` builds every desktop target and includes Android when the SDK is available.
To include a release APK with `muon pack --all`, [configure signing](./android.md#sign-a-release-apk).
When there is no muon Vite plugin, the default target for `muon build` is the running host target.

Examples of options that specify the name and icon for muon app binaries generated during the build:

```bash
npx muon build --icon icons/app.png --windows-version 1.2.3
npx muon build --icon icons/app.png --linux-name "My App"
```

- `--icon` specifies the static icon for the muon app. It becomes the common source for Windows PE/NSIS, Linux desktop, and the startup title-bar icon.
- On Windows targets, `--windows-icon`, `--windows-product-name`, `--windows-file-description`, `--windows-company-name`, `--windows-version`, and `--windows-copyright` can override Windows resource metadata for the launcher and NSIS installer.
  `--windows-icon` is an icon override only for Windows targets.
  The same values can also be specified in `windows.resource` in `muon.json`.
- For Windows code signing, specify `--windows-sign-command`, repeatable `--windows-sign-arg`, and `--windows-sign-target`.
  `--windows-sign-arg` must contain `{path}`, which is replaced with the signing target file. `{target}` and `{kind}` can also be used.
  Specify `--no-windows-code-signing` to disable `windows.codeSigning` from `muon.json`.
- On Linux targets, `--linux-desktop-id`, `--linux-name`, `--linux-comment`, `--linux-icon`, `--linux-categories`, and `--linux-startup-notify` can override desktop entry metadata.
  `--linux-icon` is an icon override only for Linux targets.
  The same values can also be specified in `linux.desktop` in `muon.json`.

> Note: When generated assets are collected directly by the muon CLI without the Vite plugin, the CLI itself does not resolve virtual modules for plugin references through `import`.
## Creating and running AppImages

An AppImage is a single Linux executable that runs without an installer. Create a separate file for each CPU architecture:

```bash
npx muon pack --type appimage --target linux-amd64
npx muon pack --type appimage --target linux-armhf
npx muon pack --type appimage --target linux-arm64
```

The output is `artifacts/<packageName>-<version>-<target>.AppImage`. Omitting `--type` also includes AppImage among the Linux formats. This format cannot be selected for Windows or Android.

The packaging host requires Linux, Node.js, `readelf` from binutils, `file`, a standard shell, and coreutils. On Debian and Ubuntu, install missing tools with `apt-get install binutils file`. An amd64 host can also produce ARM AppImages. The first pack downloads fixed versions of appimagetool and the target CPU's runtime, verifying their SHA-256 hashes. Later builds reuse `$XDG_CACHE_HOME/muon/appimage`, or `~/.cache/muon/appimage` when unset. Set `MUON_APPIMAGE_TOOLS_DIR` to use another directory. See [appimagetool](https://github.com/AppImage/appimagetool/tree/1.9.1) and [the runtime](https://github.com/AppImage/type2-runtime/tree/20251108).

Distribute the file matching the user's CPU, grant execute permission, and run it:

```bash
chmod +x ./my-app-1.0.0-linux-amd64.AppImage
./my-app-1.0.0-linux-amd64.AppImage
```

AppImage also supports `--include-cef`. By default the launcher obtains CEF on first launch. The same CEF version policies and update modes apply as for regular deb packages.

Downloaded archives share a cache under `$XDG_CACHE_HOME/muon/`, or `~/.cache/muon/` when unset. Set `MUON_CACHE_DIR` to use another location.

The AppImage contents are read-only. CEF, Node.js, and startup state are prepared under `$XDG_STATE_HOME/<appId>/runtime/`, or `~/.local/state/<appId>/runtime/` when unset. Profile placement follows the application's `browser.profilePath`. After moving an AppImage, launch it directly once to update its menu entry and existing enabled autostart entry. This does not enable autostart implicitly. See [storage locations and removal](./package-install-location-advanced-topics.md).

Normal startup requires kernel FUSE support and permission to use it. The selected runtime statically includes the userspace FUSE library, so a separate `libfuse2` installation is unnecessary. Use extract-and-run where FUSE is unavailable. See [the type2-runtime configuration](https://github.com/AppImage/type2-runtime/blob/20251108/README.md) and [extraction](https://docs.appimage.org/user-guide/troubleshooting/fuse.html).

```bash
./my-app-1.0.0-linux-amd64.AppImage --appimage-extract-and-run
```

Menu and autostart entries retain the original AppImage path but do not store this argument. To launch through these entries in a session without FUSE, set `APPIMAGE_EXTRACT_AND_RUN=1` in the session environment. CEF setuid sandbox mode is exclusive to deb; `--linux-sandbox=setuid` is rejected when packaging an AppImage. See [sandbox limitations](./limitation.md#limitations-on-enabling-the-cef-sandbox-on-linux).

### Linux runtime environment

Distribution binaries use Debian 12 as their build baseline. The runtime system needs GTK 3, GLib 2.74 or later, and matching input methods, image loaders, and settings data. Install these through the operating system's packages. The GLib minimum comes from the [asynchronous symbolic link creation API](https://docs.gtk.org/gio/method.File.make_symbolic_link_async.html) used by muon.

GTK, GLib, and their related modules come from the system. Input methods and themes also follow the runtime system's settings. The amd64, arm64, and armhf distribution binaries require glibc 2.34 or later. Other requirements include the C++ runtime, NSS, ALSA, X11/Wayland, GPU drivers, GBM, CA certificates, and `curl`. Placing an AppImage in a minimal container does not supply all required host libraries.

Minimum requirements are derived from the CEF used to build muon and all completed native components. Details are available in the NPM package's `dist/runtime/<target>/linux-dependencies.json.txt` and adjacent `linux-dependencies.json`. A deb package declares dependencies calculated from this information and the application's native components. Meeting the GTK and GLib version requirements alone does not guarantee support for an arbitrary distribution.

Selecting a future CEF at runtime still uses requirements derived from the build reference CEF; additional requirements of that future version are not recalculated. Native plugins requiring newer libraries also need to be built for the intended environment. See [CEF's Linux build environment](https://chromiumembedded.github.io/cef/branches_and_building.html).
