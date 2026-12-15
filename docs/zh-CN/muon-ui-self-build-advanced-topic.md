# 从源码构建 muon-ui

请安装所需的软件包。

```bash
apt-get update
apt-get install -y \
  build-essential ca-certificates cmake curl dbus file g++-mingw-w64 \
  git libasound2-dev libdrm-dev libgbm-dev libgtk-3-dev \
  libnss3-dev libxss-dev ninja-build wine xvfb
apt-get install -y \
  nodejs npm
```

- Node.js 已经在版本 24 中得到验证。也可以从 [nvm](https://github.com/nvm-sh/nvm) 版本开始引入使用。

在包含 Android 组件的 muon 主程序的构建以及整体测试过程中，还需要使用 JDK 17 至 25 版本，同时也需要具备 Android SDK。已在 JDK 25.0.3 版本中进行验证。在执行 [准备安卓应用程序](./android.md#环境要求) 操作之后，还需要添加用于创建设备原生组件的 NDK 和 CMake 工具。对于通常使用 muon 应用程序的用户来说，这个附加功能是不必要的。

```bash
android --sdk="$ANDROID_HOME" sdk install ndk/29.0.14206865 cmake/4.1.2
```

## 源码布局

在运行时，相关功能被放在了 `core/` 中；而与 CLI 或 Vite 的集成功能，以及应用程序的构建和分发功能则被放在了 `ui/` 中。各个 `common/` 模块负责共同处理任务，而 `cef/` 和 `android/` 则负责后端特有的处理工作。至于测试功能，则被放在了与实现层相同的 `common-test/`、`cef-test/`、`android-test/` 中。

在 `builder/` 中包含了用于构建本地的工具；而在 `node/` 中则存储了用于运行 Node.js 服务的代码。针对用户的 npm 包 `muon-ui` 的源代码位于 `ui/` 中。

## 构建与测试

```bash
npm install
npm run build
npm run test
```

在调试页面中启动 muon 模块。

```bash
npm run dev
```

## 在 Android 设备上测试

全体测试包括 APK 的构建以及静态检查环节。在终端设备上进行的验证则可以通过连接 ADB 后执行以下命令来完成。仿真器将测试 API 37、x86_64 架构，内存占用为 16 KiB；而 Pixel 6 则测试 API 37、arm64-v8a 架构，内存占用为 4 KiB。

```bash
ANDROID_SERIAL=emulator-5556 npm run test:android --workspace muon-android-tester
ANDROID_SERIAL=your-pixel6-serial npm run test:android:pixel6 --workspace muon-android-tester
```

仅使用 npm 包件的独立应用程序，需要验证的内容包括：公开的 CLI/Vite 工具、签名、保存、重启功能，以及更新后数据的保留情况。终端上的专用测试应用程序 `dev.muon.e2e.publicconsumer` 将会被重新创建，以便进行验证工作。

```bash
npm run build --workspace muon-ui
mkdir -p .run/android-e2e
npm pack --workspace muon-ui --pack-destination .run/android-e2e
ANDROID_SERIAL=your-device-serial node ui/android-test/test-packaged-application.mjs .run/android-e2e/muon-ui-0.0.1.tgz
```

请将 tgz 文件名改为实际版本。指定 `--plugins` 时，请先用 `npm test --workspace muon-android-tester` 生成测试插件。构建产物位于 `core/android-test/.build/plugins/<abi>/`。同时指定 `--validate` 还会检查 validate 模式的权限。CI 也会在 16 KiB 模拟器上验证同一个独立应用。

## Windows 二进制文件的端到端测试

进行 Windows 二进制文件的 e2e 测试时，需要一台运行 Windows 11（amd64）系统的机器，并且该机器上必须能够启动 [agent-rover](https://github.com/kekyo/agent-rover/) 远程代理。也可以使用虚拟机器。连接时，路径中也需要包含 Node.js 的目录。测试使用的是 Node.js 24 版本。安装完成后，请重新启动 agent-rover，以确保新路径得到正确应用。

连接时，请使用 agent-rover 0.11.0 的标准配置。按照 [公式用户手册中的连接设置章节](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#接続設定ファイル) 中的说明，将连接地址注册到进行测试的用户的主目录下的 `~/.agent-rover` 文件中。如果已经注册过了，则无需将主机地址或令牌复制到环境变量中。

请为 Windows 端的代理程序也准备 0.11.0 版本。从 0.10.0 版本开始，需要在 Windows 系统中终止代理程序，然后重新启动系统，并替换掉原有的分发文件。请参考 [官方更新说明](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#windows-エージェントの更新) 中的说明。

这是配置文件的一个示例。

```ini
[win11]
test-agent.example.com=<access-token>
```

使用常规的 `npm test` 命令，还可以对 Windows i686・amd64 版本进行屏幕测试以及安装程序的实际运行测试。仅执行实际运行测试的命令如下

```bash
npm run test:windows-e2e --workspace muon-core-tester
npm run test:windows-nsis-e2e --workspace muon-ui
```

默认情况下，会使用 `win11` 这个模块。如果希望使用其他模块，请在命令中指定 `MUON_E2E_AGENT_SECTION=vm` 等参数。至于连接目标的选择以及重试机制，则由 SDK 负责处理。由于 SDK 会优先使用位于执行目录下的 `.agent-rover` 文件，因此如果在 npm 工作区中创建了同名文件，需要注意设置中的优先级问题。

当没有配置文件时，或者 SDK 无法建立连接的情况下，系统会显示原因提示，并跳过实际设备的测试环节。在连接成功后出现的编译、传输或验证错误，将被视为测试失败。在本地编译过程中以及各个版本结束之后，系统会释放对实际设备的连接。

在实际机器上，工作目录可以通过 `MUON_E2E_REMOTE_WORK_DIR` 进行更改。如果机器上的 PATH 中没有 Node.js，可以通过 `MUON_E2E_REMOTE_NODE_PATH` 指定用于测试辅助过程的可执行文件。屏幕测试会自动检测适用于 CDP 和 HTTP 的 IPv4 通信路径。对于需要额外指定返回地址的网络环境，可以使用 `MUON_E2E_REMOTE_HTTP_HOST`。

## 生成软件包

```bash
# Prerequisities
sudo apt-get install -y podman
sudo podman run --rm --privileged docker.io/multiarch/qemu-user-static --reset -p yes

# Verify QEMU is working:
podman run --rm --platform linux/arm64 docker.io/library/debian:trixie-slim uname -m
# Should output: aarch64
```

在生成包件之前，需要先准备用于构建的容器镜像。通过这一步骤，就可以进行原生构建了。
为了将用于平台测试所需的依赖关系引入到各个 Podman 镜像中，因此需要在每次生成软件包时都进行这样的操作。
这样可以减少在各个集装箱中安装 apt 包所需的时间。

```bash
# Build prerequisite images
./prereq.sh
```

之后，使用以下命令来构建所有平台版本的可执行文件，并生成 NPM 包。

```bash
npm run pack
```

包材生成的入口是 `build_package.sh`。如果您希望直接传递生成选项，请执行 `build_package.sh` 操作。

- 为所有被支持的操作系统构建并测试原生代码需要相当长的时间（可能需要 30 分钟以上）。

### Linux 基准构建与依赖信息

这些 Linux 发行版是通过 `prereq.sh` 所开发的 Debian 12 容器来构建的。系统使用了 GCC 12，以及用于定义共享库环境的 `scripts/linux-baseline.Containerfile`。GTK 和 GLib 被链接到容器的系统包中，在运行时则会使用发行版提供的系统库。这些发行版并未添加任何与 GTK 相关的共享库、输入模块、图像加载器或配置数据到发行版中。

如果更新了 CEF 或基础环境，请重新创建镜像和相关文件。如果仅需要检查 amd64 版本，可以在这两个命令前加上 `--arch amd64`。

```bash
bash prereq.sh --force
bash build_package.sh --target dist
```

会将每个项目的 `core/cef/dist-linux-*/linux-dependencies.json` 中，与构建过程相关的 CEF 信息、所需库文件、基准环境设置以及 deb 文件中的依赖关系都保存下来。同一位置下的 `.json.txt` 文件为可读版本。如果在构建过程中无法解决相关的需求符号或所需的库文件，那么就会报告失败。

这些依赖信息会被存储在 `ui/dist/runtime/<target>/` 中。在打包应用程序时，无需重新获取 CEF 资源，因为此时会结合这些记录与应用程序自身的原生组件来生成所需的数据。即使更改运行时 CEF 的选择策略，解析输入时的 CEF 仍然保持不变。

在 NPM 分发之前，可以通过以下命令进行检查，以及从独立应用程序生成 AppImage、deb 或 tar.gz 格式的文件。在针对单个目标的构建完成后，请在检查命令的末尾指定 `linux-amd64`。

```bash
npm run verify:package-runtime --workspace muon-ui
mkdir -p .run/linux-package-check
npm pack --workspace muon-ui --ignore-scripts --pack-destination .run/linux-package-check
node ui/cef-test/test-packaged-appimage.mts .run/linux-package-check/muon-ui-0.0.1.tgz linux-amd64 linux-armhf linux-arm64
```

请使用与实际版本相对应的 tgz 文件名。此检查会将 NPM 打包的文件安装到临时目录中，然后从公开的 CLI 生成三种格式的文件。同时，会确认打包文件是否包含许可证、依赖信息以及 CEF 文件。AppImage 生成工具会验证哈希值并进行缓存处理。在 CI 环境中，也会执行相同的检查，并基于 amd64 标准版本进行构建。 通常的 `npm test` 还会对开发版本进行检查，因此请在创建 NPM 之前，先完成用于分发的临时版本的制作工作。
