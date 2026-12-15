# CEF download and update

CEF binary asset files are known for being very large.
When a vulnerability is found in CEF, the CEF binaries need to be updated.
If a muon app directly included those binaries, updating CEF would require updating the entire muon app distribution.

To reduce app distribution size and simplify CEF updates, the desktop version of muon downloads the required CEF binaries when the app starts and prepares the runtime environment.
For desktop apps that define [Node.js services](services.md), muon also prepares a Node.js runtime that satisfies the `engines.node` ranges in the service projects.
`muon build` and `muon pack` include the service code, runtime dependencies, and Node.js version requirements. The launcher prepares the Node.js executable.

When you run `npm run dev`, build `muon-core`, or distribute generated build output and an end user starts the muon app, required CEF binaries are automatically downloaded from the official CEF distribution site if they are not present locally.
This takes some time, but downloaded CEF tarballs are cached locally, so later launches use the cache.
When a Node.js runtime is required, it is also obtained from the official Node.js distribution site during development or a distributed launcher startup, and the same muon cache is reused.
If both CEF and Node.js are required, they are prepared in parallel.
Notifications to the progress display are serialized, so concurrent downloads can safely update a single progress display.

- The local cache is placed under `~/.cache/muon/` on Linux and `$HOME\.cache\muon\` on Windows.
- The `MUON_CACHE_DIR` environment variable can override the cache directory.

The cache directory contains catalogs, verification data, and downloaded archives:

```text
~/.cache/muon/
+-- cef-catalog.json
+-- node-catalog.json
+-- node-checksums
|   +-- <version>
|       +-- SHASUMS256.txt
+-- artifacts
    +-- cef
    |   +-- cef_binary_<version>_<target>_minimal.tar.bz2
    +-- node
        +-- <version>
            +-- node-<version>-<target>.<archive-extension>
```

Node.js release information comes from the official `https://nodejs.org/dist/index.json`.
The selected archive is verified with the SHA-256 value in that release's `SHASUMS256.txt`.
For Node.js services, muon selects an official release for the target platform that satisfies every service’s `engines.node` range and the versions muon supports.
If all services omit `engines.node`, muon selects the latest compatible LTS release. Preparation fails if no compatible LTS is available.
If any service specifies `engines.node`, muon still prefers the latest compatible LTS. When none is available, it selects the latest compatible release.

For `muon build` output and normal installer runtimes, the distributed `dist-muon/<target>` directory is treated as read-only source data.
When an end user starts the application, `muon-launcher` stages the whole dist directory into `runtime/` under the user state directory before execution, extracts the CEF binaries and, when required, the Node.js runtime there, and then launches `muon-core`.
The Node.js runtime is kept separate from the application root under `runtimes/node/`.
It contains only `LICENSE` and `bin/node` (`bin/node.exe` on Windows); npm, Corepack, and other files from the official archive are not installed into the runtime.
The CEF profile is placed in `profile/` under the same application state root:

- Linux: `$XDG_STATE_HOME/<appId>/runtime/` and `$XDG_STATE_HOME/<appId>/profile/`, or `$HOME/.local/state/<appId>/runtime/` and `$HOME/.local/state/<appId>/profile/`
- Windows: `%LOCALAPPDATA%\<appId>.<arch>\runtime\` and `%LOCALAPPDATA%\<appId>.<arch>\profile\`. `<arch>` is `amd64` or `i686`.

During launch preparation, the CEF version and catalog refresh are decided according to `muon-launcher.ini` in the user state directory.
The CEF version policy in this file applies only to CEF; the Node.js version is determined from the embedded runtime requirement.
See the separate chapter for details.

Portable distributions from `muon pack --type zip` and `muon pack --type tgz` / `tar.gz` are exceptions.
When the app launcher directly under the extracted `<packageName>/<target>` directory starts, `muon-launcher` prepares CEF and any required Node.js runtime in place under the same directory and launches `muon-core` with that directory as the current working directory.
Because portable distributions fix `browser.profilePath` to `profile` at build time, the CEF profile is created as `profile/` directly under the extracted directory.
The user state directory is not used for runtime or profile data.
However, downloaded CEF and Node.js archive caches are still stored under `MUON_CACHE_DIR` or the default `~/.cache/muon/`-style directory.

Normal Linux deb packages also use a runtime in the user state directory, just like the normal installer flow described above.
Only a deb package generated with `muon pack --type deb --linux-sandbox=setuid` is an exception: a root-owned privileged helper prepares CEF and any required Node.js runtime in a system runtime.
Installing this system runtime requires administrator privileges, and in exchange fully enables `cef-sandbox`, which CEF requires on Linux.

If you distributed a setuid deb built with Muon 0.10.0 through 0.41.0, rebuild it with a version of Muon that includes the corrected `muon-runtime-helper` and ask users to update the installed package. Automatic CEF updates do not update the `muon-runtime-helper` bundled in the deb. The first launch after the package update may take longer than usual because Muon rebuilds the system runtime.
