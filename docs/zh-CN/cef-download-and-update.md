# 下载和更新 CEF

CEF 的二进制数据集文件以其庞大的体积而著称。
此外，如果发现 CEF 存在漏洞，那么 CEF 二进制文件将会被更新。如果仍然使用原始的 muon 应用程序，那么由于 CEF 二进制文件的更新，整个 muon 应用程序都需要进行更新。

因此，在桌面版 muon 中，当启动 muon 应用程序时，会下载所需的 CEF 二进制文件，从而简化 CEF 二进制文件的更新过程，同时减少 muon 应用程序的下载文件大小。这样就能让 muon 应用程序运行得更顺畅。
如果在桌面应用程序中定义了 [Node.js 服务](services.md)，那么也会准备好符合各个服务在 `package.json` 中的 `engines.node` 要求的 Node.js 运行时环境。
`muon build` 和 `muon pack` 分别包含了服务的代码、运行时所需的依赖包，以及必要的 Node.js 版本要求。实际的可执行文件则由启动脚本负责准备。

当使用 `npm run dev` 命令、或者构建 `muon-core` 模块时，如果终端用户想要运行 muon 应用程序，而本地不存在所需的 CEF 二进制文件，那么 CEF 的官方下载网站会自动下载该文件到本地。
这个过程需要一些时间。不过，下载下来的 CEF tarball 会被本地缓存起来，这样下次使用时就可以直接使用已缓存的版本了。
即使不需要 Node.js 运行时，在开发或分发后启动运行时程序时，仍然可以从 Node.js 的官方分发网站下载该运行时，并继续使用相同的 muon 缓存。
如果同时需要 CEF 和 Node.js，那么它们会并行进行准备。由于进度信息的更新是串行进行的，因此即使在同时下载多个文件的情况下，也能安全地更新其中一个文件的进度信息。

- 在 Linux 系统中，本地缓存文件会被存储在 `~/.cache/muon/` 目录下；而在 Windows 系统中，则会被存储在 `$HOME\.cache\muon\` 目录下。
- `MUON_CACHE_DIR` 如果指定了环境变量，就可以覆盖缓存目录。

在现金目录中，会存放产品目录、验证信息以及已下载的存档文件。

```text
~/.cache/muon/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── cef_binary_<version>_<target>_minimal.tar.bz2
    └── node
        └── <version>
            └── node-<version>-<target>.<archive-extension>
```

在 Node.js 的发布信息中，应使用正式的 `https://nodejs.org/dist/index.json` 格式进行标识；而所选的归档文件则需要通过相同版本的 `SHASUMS256.txt` 中所提供的 SHA-256 校验码来进行验证。
在使用 Node.js 服务时，请从适用于相关平台的官方版本中选择那些满足所有服务要求的 `engines.node`，并且与 muon 兼容的版本。
所有服务都需要指定 `engines.node` 这一参数，否则将使用符合条件的最新版本 LTS 版本。如果不存在符合要求的 LTS 版本，那么准备工作将失败。
如果某个服务指定了 `engines.node`，那么将优先选择符合要求的最新版本 LTS 版本。如果没有符合要求的 LTS 版本，则会从所有可用版本中选取最新版本。

在 `muon build` 的输出结果或常规的运行时环境中，所发布的 `dist-muon/<target>` 目录会被视为只读的源数据。
当终端用户启动应用程序时，`muon-launcher` 会在执行之前将整个分布区目录复制到用户状态目录下的 `runtime/` 中。然后，CEF 二进制文件以及必要的 Node.js 运行时会被部署到该目录中，之后才会启动 `muon-core` 应用程序。
Node.js 运行时被放置在一个与应用程序根目录分开的 `runtimes/node/` 中，该目录的内容仅包含 `LICENSE` 和 `bin/node`（在 Windows 系统中还包括 `bin/node.exe`）。
包含在公式存档中的 npm 及相关文件（如 Corepack 等）并不会被放置到 runtime 目录下。
CEF 配置文件被放置在相同应用程序状态路径的 `profile/` 中。

- Linux 系统下：`$XDG_STATE_HOME/<appId>/runtime/` 与 `$XDG_STATE_HOME/<appId>/profile/`，或者 `$HOME/.local/state/<appId>/runtime/` 与 `$HOME/.local/state/<appId>/profile/`
- Windows 系统下：`%LOCALAPPDATA%\<appId>.<arch>\runtime\` 和 `%LOCALAPPDATA%\<appId>.<arch>\profile\`。`<arch>` 是 `amd64` 或 `i686`。

在启动过程中，会根据用户状态目录中的 `muon-launcher.ini` 来决定是否需要更新 CEF 版本以及相关目录信息。
该文件的 CEF 版本策略是专用于 CEF 的，而 Node.js 版本的确定则取决于所包含的运行时要求。
关于这些内容的详细信息，请参考另一章节。

`muon pack --type zip` 和 `muon pack --type tgz` / `tar.gz` 这些可携带的分发物属于例外情况。
启动位于 `<packageName>/<target>` 下的应用启动器后，`muon-launcher` 会在同一目录下为 CEF 以及所需的 Node.js 运行时文件进行本地安装准备工作；而 `muon-core` 则会以该目录作为当前工作目录来启动应用程序。
在便携式分发物中，在构建过程中，`browser.profilePath` 会被固定到 `profile` 上。因此，CEF 配置文件会被创建在目标路径下的 `profile/` 位置。
为了运行时间和性能分析的目的，不会使用用户状态目录。
不过，已下载的 CEF 和 Node.js 归档文件仍然会被保存在 `MUON_CACHE_DIR` 或默认设置的 `~/.cache/muon/` 目录下。

常规的 Linux deb 包也会使用与上述常规安装程序相同的用户状态目录中的“runtime”文件夹。
只有通过 `muon pack --type deb --linux-sandbox=setuid` 生成的 deb 包属于例外情况：这些包由 root 用户拥有的特权工具来为系统运行时准备 CEF 以及所需的 Node.js 运行时环境。
配置此系统运行时需要管理员权限，但作为补偿，Linux 上的 CEF 所需的一个组件 `cef-sandbox` 将会被完全激活。

如果您使用 Muon 0.10.0 至 0.41.0（含）中的任一版本构建并分发了采用 setuid 方式的 deb 包，请使用包含修正版 `muon-runtime-helper` 的 Muon 重新构建 deb 包，并通知用户更新已安装的软件包。CEF 的自动更新不会更新 deb 包中附带的 `muon-runtime-helper`。更新软件包后首次启动时，Muon 会重新构建系统运行时，因此启动时间可能比平时长。
