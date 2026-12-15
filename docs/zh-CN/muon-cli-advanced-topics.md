# muon CLI

关于 Android 平台的 `prepare`、`build`、`pack --type apk`，请参考 [构建和分发 Android 应用](./android.md) 中的说明。以下是在桌面版中的操作步骤。`--all` 的相关内容同样仅适用于桌面版。

muon 通常是与 Vite 插件一起使用的，不过也可以不使用 Vite 插件来进行开发。
在这种情况下，可以使用 `muon` CLI 命令来进行操作。

## 使用 muon run 直接启动

如果您不想使用 Vite 的开发服务器，而是希望直接在本地生成好的资产目录中运行 muon，那么可以使用 `muon run`

```bash
npx muon run
```

- `muon run` 不会启动 Vite 的开发服务器。因此，在 `muon run` 环境中无法实现 HMR 功能。
- 当 Vite 的 `server.proxy` 中有 1 个或多个定义时，代理功能只能通过 Vite 的开发服务器使用，无法在已启动的应用中生效。因此，`muon run` 会向 stderr 输出警告信息。
- 如果明确指定了 `--assets`，那么将直接启动之前指定的本地资源。
- 如果省略了 `--assets`，并且 `vite.config.*` 中只包含了一个 muon 和 Vite 插件，那么 `muon run` 会在启动之前执行 `vite build`。
  读取 Vite 中的 `build.outDir` 和 `base` 配置，将构建输出文件放置在 `.muon/run/assets/main/` 目录下。之后，将/`.muon/run/assets` 目录作为 `asset.sourcePath` 参数来启动 muon 程序。
  例如，当输入为 `base: "/foo/"` 时，输出会被放置在 `.muon/run/assets/main/foo/` 位置；如果 `muon.json` 中没有 `browser.startPage`，那么就会打开 `asset://main/foo/index.html`。
- 如果不存在 Vite 或 muon 插件，那么问题可以通过 `--assets` 选项、`muon.json` 中的 `asset.sourcePath`、以及 `assets/` 来逐步解决。
  在 `asset://main/index.html` 的情况下，请注意参考 `assets/main/index.html`。URL 中的主机名部分会被视为一个子目录。
- 如果 `vite.config.*` 中仅含一个 muon Vite 插件，`muon run` 会读取 `muonPath`、`cefPath`、`stagePath`、`enableDebugger`、`allowInsecureLocalhost` 和 `build.configPath`。
- 如果 CLI 选项中指定了相同的参数，那么 CLI 侧的设置将优先被应用。此时，`open` 参数将在 `muon run` 参数面前被忽略。
  在 `build: false` 使用 `--assets` 进行省略式的 Vite-backed 方式启动时，会导致错误；而如果使用 `--assets` 进行明确指定，那么就会按照传统方式来启动指定的资源。
- `allowInsecureLocalhost` 的优先级顺序为：`--allow-insecure-localhost`、明确的 Vite 插件选项，`muon.json` 的 `network.localAccess.allowInsecureLocalhost`、`false`。
  仅通过启用 CLI 选项，就不会出现负方向的 CLI 格式。
- 要禁用 muon DevTools 中的回收键绑定，以及 CDP 的默认设置，请指定 `--no-debugger`。
- 要忽略 localhost 开发环境下的 HTTPS 证书错误，请指定 `--allow-insecure-localhost`。
  如果直接将这个 raw 标志传递给用于分发的 muon-launcher 程序，那么该程序在启动之前仍然会被拒绝运行。
  如果分发版本需要此功能，请设置 `muon.json` 中的 `network.localAccess.allowInsecureLocalhost` 选项。
- `muon run` 在启动之前需要准备好 CEF 组件。如果定义了 Node.js 服务，那么也需要准备 Node.js 环境，并且需要使用位于舞台内的 `runtimes/node/bin/node`（在 Windows 系统中为 `node.exe`）。

与使用 Vite 插件的情况不同，这里可以自然地根据资产宿主名称来划分页面管理区域。
例如，`asset://main/index.html` 和 `asset://sub/index.html` 会被 CEF 视为不同的源。
如果需要实施高度的安全隔离措施，或者想要利用 muon 白名单来进行过滤，那么这个方法同样可以发挥作用。
如需了解详细信息，请参考“本地资源的权限”相关章节。

> 注：即使使用了 Vite 插件，资产宿主名称的分离功能仍然有效。不过，默认情况下，Vite 生成的内容文件都会被放置到 `main/` 目录下。因此，如果需要使用不同的资产宿主名称，就需要手动调整 Vite 的构建过程或进行相应配置。

## 构建发行版

用于分发的构建文件生成功能，也可以通过 `muon` CLI 来执行。

```bash
npx muon build
```

如果 `vite.config.*` 中包含 muon 和 Vite 插件，那么 `muon build` 将会读取 `muon({ ... })` 中的参数，并使用与 `vite build` 相同的构建配置。
不过，如果指定了 CLI 选项，那么这些参数就会被覆盖。

如果未安装 muon 和 Vite 插件，那么 `muon build` 将不会自动执行用于内容构建的 npm 脚本或 `vite build` 操作。此时，现有的资产会被合并到用于分发资源的目录中。
在这种情况下，资源分配的顺序依次为：`--assets`、`muon.json` 的 `asset.sourcePath`、`assets/`（与 `muon run` 的情况相同）。

`asset.sourcePath` 被视为从配置文件所在目录指向的相对路径，或者作为绝对路径来处理。
如果资源文件位于目录中，则将其打包到 `assets.zip` 中；如果文件是 ZIP 格式，则直接将文件复制到分发地址 `assets.zip` 处，并对其进行签名处理。
此外，如果为 `package.json` 中的 `files` 指定了如 `README.md` 或 `LICENSE` 之类的普通文件，那么符合条件的文件将会被复制到分发目录的相应目录下。
如果 muon Vite 插件中指定了 `build.distributionFiles` 参数，那么将会使用该列表中的文件，而不是 `package.json` 中的 `files` 字段。

当在桌面应用程序中定义 Node.js 服务时，`muon build` 和 `muon pack` 会分别包含服务的代码以及运行时所需的依赖包。用于部署的启动器会在启动时确保所使用的 Node.js 版本符合各个服务的版本要求。更新信息会在下一次启动时自动应用。

如果需要指定目标，请使用 `--target linux-amd64` 的方式进行指定；如果希望生成所有相关的目标，则可以使用 `--all`。
如果不存在 muon 或 Vite 插件，那么 `muon build` 中未指定的目标将指向当前运行中的主机目标。

在构建过程中，可以指定用于生成的 muon 应用程序二进制文件的名称、图标等选项。以下是一些具体的示例

```bash
npx muon build --icon icons/app.png --windows-version 1.2.3
npx muon build --icon icons/app.png --linux-name "My App"
```

- `--icon` 指的是 muon 应用程序的静态图标设置。该设置将作为 Windows PE/NSIS、Linux 桌面环境以及启动时标题栏图标的共享来源。
- 在 Windows 目标系统中，可以在 `--windows-icon`、`--windows-product-name`、`--windows-file-description`、`--windows-company-name`、`--windows-version`、`--windows-copyright` 这些位置覆盖启动器以及 NSIS 安装程序的 Windows 资源元数据。
  `--windows-icon` 是专用于 Windows 目标系统的图标覆盖功能。
  相同的数值也可以通过在 `muon.json` 文件的 `windows.resource` 字段中指定。
- 在进行 Windows 代码签名时，需要指定 `--windows-sign-command`，以及可以重复使用的 `--windows-sign-arg`、`--windows-sign-target`。
  在 `--windows-sign-arg` 中，需要用到 `{path}` 来替换目标文件中的内容；同时，也可以同时使用 `{target}` 和 `{kind}`。
  如果指定了 `--no-windows-code-signing`，那么 `muon.json` 中的 `windows.codeSigning` 将被失效。
- 在 Linux 目标系统中，可以通过 `--linux-desktop-id`、`--linux-name`、`--linux-comment`、`--linux-icon`、`--linux-categories`、`--linux-startup-notify` 这些路径来覆盖桌面条目元数据。
  `--linux-icon` 是专用于 Linux 目标系统的图标覆盖选项。
  相同的数值也可以通过在 `muon.json` 文件的 `linux.desktop` 字段中指定。

> 注意：如果不使用 Vite 插件，而是直接通过 muon CLI 来导入生成的资产，那么 CLI 本身并不会处理虚拟模块的解包操作（即通过 `import` 指令来引用 muon 插件）。
## 创建和运行 AppImage

AppImage 是一种适用于 Linux 系统的单一文件格式，无需使用安装程序即可直接启动。可以根据不同的 CPU 类型使用以下命令来创建相应的 AppImage 文件。

```bash
npx muon pack --type appimage --target linux-amd64
npx muon pack --type appimage --target linux-armhf
npx muon pack --type appimage --target linux-arm64
```

生成格式为 `artifacts/<packageName>-<version>-<target>.AppImage`。即使省略了 `--type`，系统仍然会采用 Linux 系统的 AppImage 格式进行打包。不过，对于 Windows 和 Android 平台来说，无法选择这种打包方式。

创建该环境需要 Linux 操作系统、Node.js，以及 `binutils` 目录下的 `readelf` 和 `file` 工具。此外，还需要普通的 shell 环境以及 coreutils 工具集。在 Debian 和 Ubuntu 系统中，可以使用 `apt-get install binutils file` 命令来安装缺失的组件。也可以从 amd64 主机上生成适用于 ARM 架构的版本。固定不变的 appimagetool 以及针对目标 CPU 的启动程序，都需要在第一次打包过程中获取，并且会进行 SHA-256 校验。以后使用 `$XDG_CACHE_HOME/muon/appimage` 型号；如果未指定型号，则使用 `~/.cache/muon/appimage` 型号。 可以在 `MUON_APPIMAGE_TOOLS_DIR` 中指定另一个保存位置。 [appimagetool](https://github.com/AppImage/appimagetool/tree/1.9.1) [启动程序](https://github.com/AppImage/type2-runtime/tree/20251108)

请分发与执行 CPU 兼容的文件，并授予其执行权限后予以启动。

```bash
chmod +x ./my-app-1.0.0-linux-amd64.AppImage
./my-app-1.0.0-linux-amd64.AppImage
```

CEF 不会被捆绑在一起使用。在首次启动时，现有的启动器会自动获取 CEF，而使用 Node.js 服务的应用程序则还会自动获取所需的 Node.js 版本。CEF 的选择策略与 deb 系统相同，除了 `tested` 之外，其他选项也可以直接被使用。已经准备好的运行时以及有效的缓存数据会被重复使用；但如果需要选择尚未获得的版本，或者缺少某些必要的目录信息，那么就需要进行通信操作了。 这不是一种能够确保从第一次启动开始就能实现离线运行的模式。

获取归档文件的共享缓存位置为 `$XDG_CACHE_HOME/muon/`；如果未指定存储位置，则保存至 `~/.cache/muon/`。可以通过 `MUON_CACHE_DIR` 指定其他存储路径。

AppImage 的内容仅适用于读取用途。关于 CEF、Node.js 等相关设置的初始化工作，请参考 `$XDG_STATE_HOME/<appId>/runtime/` 中的说明；如果未指定具体设置，则使用 `~/.local/state/<appId>/runtime/`。应用程序的配置文件将遵循应用程序的 `browser.profilePath` 设置。将 AppImage 移动到新位置后，需要直接重新启动应用程序，这样就能更新菜单以及有效的自动启动注册信息。请避免再次激活自动启动功能。 [在保存之前，请先删除相关记录](./package-install-location-advanced-topics.md)

通常情况下，要正常启动该程序，需要内核的 FUSE 功能以及相应的权限。由于 muon 所使用的启动程序会静态包含 FUSE 的用户空间库，因此无需额外引入 `libfuse2` 组件。在无法使用 FUSE 的环境中，请使用部署执行方式来启动程序。 [type2-runtime 的配置](https://github.com/AppImage/type2-runtime/blob/20251108/README.md) [开始执行](https://docs.appimage.org/user-guide/troubleshooting/fuse.html)

```bash
./my-app-1.0.0-linux-amd64.AppImage --appimage-extract-and-run
```

在菜单或自动启动选项中，需要指定原始 AppImage 文件的路径，而该参数则不需要被保存。如果是在无法使用 FUSE 的会话中通过注册方式来启动程序，请务必设置会话的环境变量 `APPIMAGE_EXTRACT_AND_RUN=1`。CEF 沙箱中的 setuid 方式仅适用于 deb 格式的文件；如果为 AppImage 指定了 `--linux-sandbox=setuid`，那么在打包过程中将会出现错误。 [沙盒的限制](./limitation.md#在-linux-上启用-cef-沙箱的限制)

### Linux 运行环境

这些二进制文件的构建标准适用于 Debian 12 操作系统。运行这些程序需要 GTK 3、GLib 2.74 及以上版本，同时还需要相应的输入方法、图像加载器以及配置数据。这些组件应以操作系统包的形式进行安装。GLib 的最低版本要求是使用 muon 所提供的 [异步创建符号链接的 API](https://docs.gtk.org/gio/method.File.make_symbolic_link_async.html) 版本。

GTK、GLib 及其相关模块使用的是系统提供的组件。输入方法和主题也会根据执行环境的设置来进行处理。amd64、arm64、armhf 版本的二进制文件需要安装版本为 2.34 或更高版本的 glibc 库。此外，还需要 C++运行时、NSS、ALSA、X11 与 Wayland、GPU 驱动程序、GBM、CA 证书，以及 `curl` 等工具。 例如，在最小配置的容器中，如果只放置了 AppImage，那么就无法获得运行所需的所有库文件。

最低要求是通过构建 muon 模块时使用的 CEF 工具，以及最终生成的所有原生组件来计算得出。具体信息可以在 NPM 分发文件中的 `dist/runtime/<target>/linux-dependencies.json.txt`，以及同一目录下的 `linux-dependencies.json` 中找到。在 deb 文件中，会包含这些信息，以及从应用程序的原生组件中推导出的依赖条件。仅仅满足 GTK 或 GLib 的版本要求，并不保证应用程序能够在任何发行版上正常运行。

即使在执行过程中选择了未来的 CEF 版本，仍然会使用构建时指定的参考 CEF 所确定的需求来进行处理。该 CEF 特有的附加需求不会再次被考虑。如果原生插件需要更多的新库资源，那么也需要根据目标环境来重新构建插件。 [CEF 的 Linux 运行环境](https://chromiumembedded.github.io/cef/branches_and_building.html)
