# 构建和分发 Android 应用

使用 muon-ui 的 npm 包可以生成内置 Web 资源的 Android APK。通过 Vite 构建和公开的 CLI 即可完成，无需编辑 Gradle 或 JNI 源码。发布的 APK 无需开发服务器即可运行。

通过 CLI 可以创建包含调试版本的 APK 和已签名发布的 APK。在 [后台服务](services.md) 中，可以使用支持 C/C++或 QuickJS 的 JavaScript/TypeScript 代码。而 FCM 和 CLI 则无法生成 AAB 格式的文件。

## 环境要求

| 项目 | 条件 |
| --- | --- |
| 构建用计算机 | Linux x64 |
| Node.js/npm | 已在 Node.js 24 上验证。需满足 Vite 等依赖包的运行要求 |
| JDK | 17 至 25。已在 21.0.12.1 和 25.0.3 上验证运行 |
| Android SDK | Platform `platforms/android-37.0`、Build Tools `build-tools/36.0.0` |
| Gradle/AGP | 通过随附的 Gradle Wrapper 使用 Gradle 9.4.1 和 AGP 9.2.1 |
| 应用 ABI | `arm64-v8a` 和 `x86_64`。默认情况下，两者都会被包含在内。 |
| 设备 | 真机为 Pixel 6（API 37）。x86_64 模拟器已验证 API 33、35、36、37。16 KiB 内存页已在 API 36 和 37 上验证 |

常规应用构建无需 NDK、CMake 或 muon 源码。npm 包以预编译的 AAR 形式提供 muon 的 Java 和原生组件。首次下载 Gradle、AndroidX 等依赖时需要联网。构建时无需安装 Android Studio 或连接设备。

APK 的最低安装版本要求是 24。除了操作系统版本之外，还需要使用以下 WebView 功能。WebView 需要 `WEB_MESSAGE_LISTENER`、`WEB_MESSAGE_ARRAY_BUFFER`、`DOCUMENT_START_SCRIPT` 这些组件；如果缺少其中任何一个，系统会显示相应的错误信息。经过验证的 WebView 版本为 Pixel 6 的 153.0.8010.36，而模拟器的版本则为 149.0.7827.5。arm64 架构下 16 KiB 的配置文件已经通过了静态检查。 在 arm64 架构下，执行验证操作时，对于 Pixel 6 型号的设备，使用 4 KiB 的数据量进行验证；而在 x86_64 模拟器上，则分别使用 4 KiB 和 16 KiB 的数据量来进行验证。 [检测 WebView 功能](https://developer.android.com/reference/androidx/webkit/WebViewFeature) [支持 16 KiB 大小的页面格式](https://developer.android.com/guide/practices/page-sizes)

请准备好 JDK 和 [Android CLI](https://developer.android.com/tools/agents/android-cli)，在确认了 SDK 的许可条款后，再安装所需的 SDK 组件。

```bash
export JAVA_HOME=/path/to/jdk-21
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
android --sdk="$ANDROID_HOME" sdk install platforms/android-37.0 build-tools/36.0.0 platform-tools
```

SDK 和 JDK 的安装位置应根据具体环境进行配置。`platform-tools` 在将其安装到实际机器时会用到。而 muon 的 `prepare` 功能则可用于检测 SDK/JDK 的缺失或版本不兼容问题，并准备相应的固定版 Gradle。不过，这里不会进行 SDK/JDK 的安装以及许可协议的签署操作。

## 添加到 Vite 项目

在现有的 Vite 或 TypeScript 项目中，将 muon-ui 添加到依赖列表中，以便进行开发。

```bash
npm install -D muon-ui
```

我们将按照以下方式配置 `vite.config.ts` 中的 muon 插件。现有的 React 等插件可以继续使用。接下来是 simple 模式的示例。关于使用虚拟模块来指定导入源和许可函数的 validate 模式，我们将在后面详细说明。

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

在项目下的 `muon.json` 部分，可以填写应用程序的相关信息。`icons/app.png` 部分，可以选择使用自己的 PNG 图片，或者直接使用默认图标；如果选择使用默认图标，则无需填写 `icon` 部分。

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

我们将对 SDK/JDK 进行诊断检查，并准备 Gradle 的相关工作。

```bash
npx muon prepare --target android
```

`muon build` 通过使用上述的 Vite 配置，可以执行从构建 Web 资产到生成调试版 APK 的全过程。

```bash
npx muon build --target android
```

`vite build` 不过，仍然可以生成相同的调试版 APK。`muon build` 和 `vite build` 中，只要满足其中一个条件即可。

```bash
npx vite build
```

APK 文件的输出路径为 `dist-muon/android/com.example.notes-1-debug.apk`。同名的对象 `.json` 中会记录 variant 值、签名状态、ABI 信息、应用程序 ID，以及版本号。也可以通过 CLI 中的 `--json` 来获取结果。`.muon/android` 是将在下一个构建过程中被替换掉的生成区域，因此请不要直接编辑该区域。

在设置中，可以通过使用 `--target android` 或 Vite 来明确选择 Android 平台。既定的目标以及 `--all` 选项，都是针对桌面环境的。Vite 的开发服务器上具备自动启动 Android 应用的功能，以及 HMR 功能，但这些功能并不包含在本次的更新范围内。

在尚未配置 muon 的 Vite 插件的项目中，可以使用 `--assets` 来指定已经构建好的 Web 资产。

```bash
npx muon build --target android --assets ./dist
```

## 配置与 muon API

`android` 中的各项内容也可以通过在 Vite 的 `build.android` 中进行指定。优先级顺序为：先通过 Vite/API 进行明确指定，然后是 `muon.json`，最后是默认值。CLI 中的 `--app-id` 和 `--name` 会覆盖 `muon.json` 中的应用 ID 和标签信息。如果已经明确指定了 `build.android.applicationId` 和 `label`，那么将优先使用这些指定的值。

| 项目 | 含义与默认值 |
| --- | --- |
| `applicationId` | 安装与更新的标识符。如果省略的话，则会从包名中自动生成 `dev.muon.…`。 |
| `label` | 这是发射器的显示名称。默认情况下，显示为包名。 |
| `versionCode` | 1 到 2100000000 之间的整数。默认值为 1。每次发布时会逐渐增加数值。 |
| `versionName` | 表示版本号。默认值为 `package.json` 版本。 |
| `abis` | 要包含的 ABI，默认包含支持的两种 ABI。 |
| `minSdk` | 安装所需的最低 API 级别。可以指定从运行时的最低 API 级别（默认为 24）到目标 API 级别的整数值。 [Android 的 API 级别](https://developer.android.com/guide/topics/manifest/uses-sdk-element) |
| `features` | 对于每个功能，如果它是必需的，则指定 `true`；如果可选，则指定 `false`。例如，`{"android.hardware.usb.host": true}` 表示 USB 主机是必需的。默认值为空。 [Android 功能声明](https://developer.android.com/guide/topics/manifest/uses-feature-element) |
| `icon` | PNG 图片路径 |
| `libraries` | 用于将文件打包到 APK 中的 JAR 和 AAR 文件路径。AAR 中的清单文件和资源将被整合到应用程序中。而原生库则可以被指定为插件或其依赖项。 [安卓应用库](https://developer.android.com/studio/projects/android-library) |
| `permissions` | 应用程序所显示的权限的完整名称列表。默认值为空。 [构建时添加的权限与运行时授权](#构建时添加的权限与运行时授权) |
| `permissionTargets` | 从页面中查询或请求权限时使用的对象名称与 Android 权限名称的对应关系表。相应的权限也会被添加到 Manifest 文件中。 |
| `sdkPath` | SDK 位置。省略时通过 `ANDROID_HOME`、`ANDROID_SDK_ROOT` 或 PATH 中的 adb 检测 |
| `plugins` | 下文介绍的预编译插件。默认为空 |
| `systemBars` | 启动时的系统栏与内容布局 |
| `notifications` | 通知的小图标与静态频道 |
| `signing` | 后续会介绍关于发布签名设置的相关内容。 |
| `fcm`、`quickjs` | 未提供。仅接受省略形式或 false 值。 |

`muon.json` 中相对路径的基准是该文件的目录。从 Vite/API 传递的路径则以项目根目录为基准。如果需要在 `prepare` 处切换 SDK，请指定环境变量中的 `muon.json` 或 `--sdk-path` 值。

该页面的默认启动 URL 为 `https://main.asset.muon.invalid/index.html`。如果 Vite 的 `base` 中存在子路径，那么也会使用该子路径。对于打包后的页面，应指定 `asset://main/…` 作为 URL；而对于从服务器传输的页面，则应将 HTTPS URL 指定为 `browser.startPage`。只有以与启动 URL 相同的来源打开的主页，才能使用原生 API。

在 `android.web.resourceOrigins` 中，需要指定用于获取图片等内容的额外 HTTPS 源地址。如果需要从终端内的 HTTP 服务获取视频内容，则需要在 `android.web.loopbackResourcePaths` 中指定类似 `/video/` 这样的目录。如果希望给现有的 Web 应用程序添加启动时的处理逻辑，则需要在 `android.web.documentStartScript` 中指定 JavaScript 文件的路径。 muon 会将此文件打包成 APK 文件，并在被允许的主线程中，在 muonAPI 初始化完成后立即执行。

在使用自定义认证局时，需要在 `android.web.certificateAuthority` 处指定 PEM 或 DER 格式的公共 CA 证书。该证书所信任的域仅限于启动 URL 对应的主机。如果是在 Android 17 及以上版本系统中，想要连接到局域网上的启动页面，则需要在 `android.permissions` 处添加 `android.permission.ACCESS_LOCAL_NETWORK`。如果首次尝试时权限不足，可以通过错误页面中的“允许本地网络访问”选项来授权后重新尝试。 [Android 证书设置](https://developer.android.com/privacy-and-security/security-config) [访问局域网的权利](https://developer.android.com/privacy-and-security/local-network-permission)

在位置信息方面，我们使用的是 `navigator.geolocation`。在 `android.permissions` 中指定 `android.permission.ACCESS_COARSE_LOCATION`，而对于需要精确位置信息的应用程序，还需要指定 `android.permission.ACCESS_FINE_LOCATION`。当用户在屏幕上请求位置信息时，Android 系统会弹出授权窗口。

muon API 会在应用程序的 JavaScript 代码之前被初始化。无需使用专门的适配器进行导入。simple 模式下，可以使用 TypeScript 来调用该 API。

```ts
import type {} from 'muon-ui';

const runtime = await window.muon.environments.getRuntimeInfo();
const config = await window.muon.environments.getConfigValues();
await window.muon.fs.writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await window.muon.fs.readTextFile('note.txt', 'utf8');
```

在 simple 模式下，省略 `plugin.plugins` 会公开支持的内置函数。公开通知函数还需要 `notifications.enabled: true`。如果显式指定列表，则仅公开列表中指定的函数。列表为空或不含 `internal` 时，不公开任何内置函数。可以通过每个条目的 `allow` 限定函数。即使直接构造 RPC，原生端也会检查权限。

### 构建时添加的权限与运行时授权

muon 会根据应用程序在 `android.permissions` 中指定的权限，以及所使用的功能，再添加一些额外的权限。这些权限会被合并在一起，去除重复项后，最终被记录在 APK 的 Manifest 文件中。在配置文件中设置表的权限时，请在名称前加上 `android.permission.`。

| 应用功能与配置 | 在构建过程中，muon 会添加一些权限。 | 开发者指定或要求的内容 |
| --- | --- | --- |
| WebView 的外部通信功能 | 仅使用 WebView 并未实现任何扩展功能。 | `INTERNET` 被声明为可使用的功能。在安装过程中会赋予这些功能以相应的权限。 |
| 服务中的 `io.http.origins` 有连接地址，或者已指定了 `io.server.listen` | `INTERNET` | 无需重复提及相同的权限设置。如果使用明文 HTTP 通信，则需要将允许连接的源地址指定为 `http://` 中的 origin。在 muon 中，只有该主机才被允许在网络安全设置中启用明文通信。 |
| 包括 Android 服务在内 | `FOREGROUND_SERVICE`、与服务类型相对应的 `FOREGROUND_SERVICE_*`、`POST_NOTIFICATIONS`。`shortService` 中没有针对特定类型的权限设置。 | 在 `services.<id>.android` 中，需要指定与用途相匹配的 `foregroundServiceType`，以及正在执行的 `notification`。此外，`specialUse` 中还需要包含用于标识用途的 `specialUseSubtype`。 |
| 包含至少一个 native 或 QuickJS 服务。 | `RECEIVE_BOOT_COMPLETED` 还有 1 个接收器，用于接收终端启动完成的通知。即使所有服务的初始设置为关闭状态，该功能仍然会被启用。 | 无需手动注册权限和接收器。接收权限会在安装时自动授予。对于没有服务的 APK 文件，系统不会自动添加 muon 相关组件。 |
| 激活本地通知功能（`notifications.enabled: true`） | `POST_NOTIFICATIONS` | 从 Android 13 版本开始，要显示常规通知，需要在屏幕上的 `muon.permissions.request("notifications")` 处获取用户的许可。尽管没有这个许可，后台服务仍然可以运行。不过，在启动服务时，必须获得用户的许可才行。 |

在设备重新启动后自动启动服务时，请在安装完成后打开该应用程序一次。首次解锁时的设置与正常启动应用程序时相同。`services.<id>.autostart` 的初始值为关闭状态，如果用户进行了更改，则会优先使用保存的值。如果服务处于开启状态，那么只要满足 Android 系统的启动条件，服务就会在不打开屏幕的情况下自动启动。 [设备重启后自动启动](services.md#设备重启后自动启动) [Android 广播接收权限](https://developer.android.com/reference/android/Manifest.permission#RECEIVE_BOOT_COMPLETED)

例如，要从 WebView 连接到外部的 HTTPS 网站，可以按照以下方式进行指定。

```json
{
  "android": { "permissions": ["android.permission.INTERNET"] }
}
```

按照默认设置，会依次查找 `muon.json5`、`muon.jsonc`、`muon.json`，然后读取第一个找到的文件。如果指定了 Vite 的 `build.android.permissions`，那么该数组会优先于配置文件中的数组。在下面的例子中，`android.permission.INTERNET` 被包含在构建后的权限列表中。如果需要修改，请先编辑原始设置，然后再进行构建。 [Android SDK 中的 apkanalyzer](https://developer.android.com/tools/apkanalyzer)

```bash
npx muon build --target android
apkanalyzer manifest permissions dist-muon/android/com.example.notes-1-debug.apk
apkanalyzer manifest print dist-muon/android/com.example.notes-1-debug.apk
```

仅对 Manifest 进行声明是不够的，还需要在执行时打开许可对话框。例如，在位置信息服务中，除了 muon 所添加的 `FOREGROUND_SERVICE_LOCATION` 之外，应用开发者还需要声明 `ACCESS_COARSE_LOCATION` 或 `ACCESS_FINE_LOCATION`，以获得用户的许可。如果要从后台开始运行，还需要根据具体情况获得 `ACCESS_BACKGROUND_LOCATION` 的许可。通过界面可以按照以下步骤来请求已声明的权限。 [位置信息服务的要求](https://developer.android.com/develop/background-work/services/fgs/service-types#location) [安卓系统的通知权限设置](https://developer.android.com/develop/ui/compose/notifications/notification-permission) [网络安全设置](https://developer.android.com/privacy-and-security/security-config)

### Android 运行时权限

要从页面中使用权限，需要在 `android.permissionTargets` 中声明目标对象的名称以及对应的 Android 权限名称。例如，可以指定 `{ "mic": "android.permission.RECORD_AUDIO" }`，并将 `muon.permissions.mic.getState` 和 `muon.permissions.mic.request` 添加到内置函数权限列表中。这样，用户就可以通过 `muon.permissions.getState("mic")` 进行查询，并在前景的 Activity 中调用 `muon.permissions.request("mic")` 来获取权限。如果要使用其他对象，请同时授予该对象相应的操作权限。

返回的值可以是 `"granted"`（已获许可）、 `"denied"`（未获许可）或 `"not-required"`（此操作系统不需要此权限）。如果 OS 中断了请求，或者屏幕上没有可见的内容，那么 Promise 就会失败。 [Android 运行时权限](https://developer.android.com/training/permissions/requesting)

这些需要为每台设备单独获取许可的插件，会将其信息添加到现有的原生插件目录中，具体位置为 `muon.permissions.<target>.getState` 和 `muon.permissions.<target>.request`。这些插件会接收插件所颁发的连接 ID（以字符串形式），并基于该 ID 返回相应的权限状态。如果不需要指定设备，则可以直接无需参数即可注册这些插件。在收到操作系统返回的结果之前，这些请求会被暂存；当设备被移除时，对旧 ID 的请求将会以 `permission_target_gone` 的方式被失败处理。 在打开机器时，请确保插件已经获得了必要的许可。

例如，如果插件注册了名为 `attachments` 的对象，那么页面就会调用 `muon.permissions.request({ id: "attachments", resourceId: connectionId })`。在 `validate` 模式下，会从 `muon:permissions` 导入 `request`，并将 `muon.permissions.attachments.request` 权限授予调用该调用的组件。权限列表会记录在插件提供的项目列表中。如果需要使用 Android 特有的类或 Manifest 文件，那么可以将插件的 AAR 文件包含在 `android.libraries` 中。

### 在 validate 模式下导入

请取消 Vite 配置中的 `pluginAccess: false` 设置，并在 `muon.json` 文件中指定允许导入的模块以及相关的函数。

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

请在 `sources` 中指定从项目路径开始的源代码路径，在 `packages` 中指定允许使用的 npm 包名称。Vite 会直接进行导入检查，而原生代码则会验证生成的 capability ID 与函数的组合是否匹配。在 validate 模式下，`window.muon` 不会被公开。如果遇到不支持的函数名称，或者找不到匹配的函数，那么在构建过程中将会出现错误。 Android 和桌面版的 JS 代码，请分别指定目标平台后进行编译。

在省略 `plugin.pages` 的情况下，系统会从可信的资产起源主框架处接收 RPC 请求。可以指定的值为 `asset://main/**` 和 `https://main.asset.muon.invalid/**`。如果传入的数组为空，则会将桥接功能关闭；对于不符合要求的路径等条件，将在构建过程中被拒绝。

`sources`・`packages` 属于构建过程中的导入检查环节。在同一个页面内，能够获取有效能力的代码可以在允许的范围内进行 RPC 调用。不过，这种机制并不保证每个调用方的 JS 文件都能进行运行时认证，也不保证来自同一来源的子框架能够访问父页面。WebMessage 所通知的发送源信息仅包括来源地址和主框架信息，而不会包含 JS 文件的名称或文档的完整 URL。 [WebMessageListener 的规范](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener) [Android 版的限制](./limitation.md#android-webview-后端)

`muon.fs` 中的相对路径指的是应用程序专用的 files 目录。即使使用相同的应用程序 ID 和签名密钥，更新后仍然可以继续使用已保存的数据；不过需要注意的是，当应用程序被卸载时，这些文件也会被删除。`content://` 以及文件选择对话框功能并未提供。关于 API 的详细信息，请参考 [内置插件参考手册](./muon-built-in-plugin-reference.md) 部分说明。在 Android 平台上，那些尚未支持的函数不会被公开，有时也会被替换为无操作功能。

Android 版本不应用 CEF 版本的 `network.allow` 等所实现的地址限制功能。纯文本 HTTP 通信默认是无效的。而那些需要额外权限才能使用的通信功能，比如本地网络权限相关的功能，在公开路径中是无法使用的。 [构建时添加的权限与运行时授权](#构建时添加的权限与运行时授权) [Android 版的限制](./limitation.md#android-webview-后端) [Android 系统的本地网络权限](https://developer.android.com/privacy-and-security/local-network-permission)

## 系统栏和安全区域

Android 的状态栏和导航栏可以通过 `muon.android.systemBars` 进行独立控制。在启动时，可以通过 `muon.json` 的 `android.systemBars`，或者 Vite 的 `build.android.systemBars` 来指定相应的设置。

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

默认的配置为 `safe-area`。即使在操作系统能够绘制到按钮后面的环境中，muon 仍然会在 WebView 的边界之外留出一定的空白空间，以容纳按钮和导航栏的边界。在 `edge-to-edge` 配置中，WebView 会被完全放置在页面边缘，而页面端则可以通过使用 CSS 变量 `--muon-safe-area-top` 等方式来避免与控件发生重叠。这个变量在 Web 端仍然需要一定的空白空间，因此在 `safe-area` 配置中其值为 0。请不要在原生端和 CSS 端重复设置相同的空白空间值。

正在执行的 `configure()` 只会更新指定的项目。它会与现有的 fullscreen API 共享请求状态，在 Activity 重新生成时，会恢复正在执行的请求。如果重新启动进程，则会从构建时的设置开始执行。即使隐藏了上下条框，用户仍然可以通过操作系统中的滑动操作来暂时显示这些元素。`getState().actual` 是操作系统的报告值，不过并不能保证一定能检测到这种临时显示效果。

根据 Android 的版本以及是否支持多窗口功能，操作系统可能会调整显示方式的实现方式。请务必将请求值与观测值分开处理。在 API 24/25 版本中，无法指定导航栏中的深色图标。有关具体的 API 和 CSS 变量的详细信息，请参考 [内置插件参考手册](./muon-built-in-plugin-reference.md#android-系统栏和安全区域)；而关于操作系统层面的条件设置，请参考 [安卓系统的全屏模式](https://developer.android.com/develop/ui/views/layout/edge-to-edge)。

## 本地通知和系统设置界面

如果需要使用通知功能，请通过统一的 `notifications` 配置来实现。同时，为 Android 设备指定一个小的图标以及通知的用途分类，这些信息应包含在 `android.notifications` 配置项中。用途分类的 ID，同时也是 API 26 及更高版本操作系统中的通道 ID。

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

`smallIcon` 需要是一个尺寸为 24 至 1024 像素的正方形 PNG 图片，背景为透明状态，图片上绘有白色轮廓。请勿使用带有颜色的图片、完全不透明的图片，以及从其他图标中复制的图标。在构建过程中，会为每种屏幕密度生成相应的 24 dp 大小的图标。普通应用程序的图标则仍可以使用传统的指定方式，例如 `android.icon` 等。

在启动应用程序或发送通知时，不会自动弹出权限对话框。在启用了通知功能的版本中，请先向用户说明通知的用途，然后再请求其授权。而在禁用了通知功能的版本中，则不会公开通知相关的 API。 [构建时添加的权限与运行时授权](#构建时添加的权限与运行时授权)

当通知生效后，权限将适用于对象名称 `notifications`。要在 validate 模式下使用以下示例，请允许在页面上添加 `muon.permissions.notifications.request`、`muon.notifications.getStatus` 和 `muon.notifications.post` 这些元素。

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

静态通道会在应用启动时被注册。如果需要动态增加通道数量，则需要在发布之前调用 `ensureChannel()`。现有通道的重要性或用户设置不会被覆盖。由于 API 24 和 25 并不支持通道功能，因此在构建过程中会使用所声明的分类方式，而 `ensureChannel()` 和 `getChannel()` 则不会起作用。`defaultCategory` 则需要引用静态声明的 ID。 [安卓频道](https://developer.android.com/develop/ui/views/notifications/channels)

要打开操作系统设置界面，可以使用 `muon.android.settings.open()`。该功能适用于应用信息、通知设置以及已注册频道的相关设置。恢复后，请再次使用 `muon.permissions.getState("notifications")` 或 `getStatus()` 来进行相关设置。由于打开界面后，用户可能已经更改了设置，因此无法判断用户是否真的修改了这些设置。

即使应用程序已经关闭，通知操作仍然可以被接收。在页面初始化之前接收到的事件也会被保存下来。请结合订阅列表和未接收事件列表来使用，通过 `eventId` 过滤重复项后确认是否接收到了事件。如果由于 APK 更新导致操作系统上的通知被删除，但只要使用的是相同的应用 ID 和数据，仍然可以获取已保存的未接收事件。不会进行自动重新发布操作。 [事件数量与保存上限](./muon-built-in-plugin-reference.md#通知事件与接收确认) [在更新 Android 系统时，相关的通知处理流程](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

目前没有提供关于预约通知、FCM 以及通过通知直接完成操作的背景处理功能。点击通知按钮时，需要打开自己的应用程序并传递操作 ID。对于在屏幕关闭后仍然需要继续进行的操作，可以使用 [服务](services.md) 来实现。

## 为发布版 APK 签名

当使用上述 Vite 配置时，可以通过 `muon pack` 来完成 Web 资产的构建，进而生成、签名并验证 APK 文件。无需事先执行 `muon build` 或 `vite build` 操作。

请自行准备一个用于管理的密钥存储库，并将其保存在 Web Assets 或 Vite 的 `public` 目录下。接下来是创建新密钥的示例。请在 `keytool` 的对话界面中指定密码和证书信息。

```bash
mkdir -p "$HOME/.local/share/notes-signing"
keytool -genkeypair -keystore "$HOME/.local/share/notes-signing/release.p12" \
  -alias release -keyalg RSA -keysize 2048 -validity 10000
```

指定将密钥位置和密码传递给 `muon.json` 中的 `android.signing` 的环境变量名称。请在 `keystore` 处填写实际的路径。字符串中的 `$HOME` 不会被展开使用。

```json
{
  "keystore": "/home/me/.local/share/notes-signing/release.p12",
  "keyAlias": "release",
  "storePasswordEnv": "NOTES_STORE_PASSWORD",
  "keyPasswordEnv": "NOTES_KEY_PASSWORD"
}
```

如果密钥和密钥库的路径密码相同，那么可以省略 `keyPasswordEnv` 这一项。请不要直接在配置文件中设置密码。以下是一个在 Bash 中输入的示例。

```bash
read -rs -p 'Keystore password: ' NOTES_STORE_PASSWORD
export NOTES_STORE_PASSWORD
npx muon pack --target android --type apk
unset NOTES_STORE_PASSWORD
```

在上面的例子中，如果指定了 `NOTES_KEY_PASSWORD`，那么也需要同时配置该环境变量。在 CI 环境中，会将 CI 相关的敏感信息传递给相同的环境变量。

经过验证的 release APK 文件将存储于 `artifacts/apk/com.example.notes-1-release.apk` 中。系统中同名文件 `.json` 将会包含签名的 SHA-256 哈希值。机密信息不会被记录到成果文件中。如果签名设置不完整，或者使用了默认的调试密钥，则会导致错误。 [Android 应用签名](https://developer.android.com/studio/publish/app-signing)

在更新版本中，会保留 `applicationId` 作为签名密钥，同时增加 `versionCode` 的数量，然后再次执行 pack 操作。debug 版和 release 版的 APK 所使用的签名密钥通常是不同的，因此，在从 debug 版切换到 release 版时，需要先卸载当前安装的版本。通过这种操作，所有已保存的数据也会被一并删除。

## 安装与运行验证

请启用设备的 USB 调试或无线调试功能，然后使用 ADB 进行连接。如果有多台设备，请指定 `ANDROID_SERIAL`。

```bash
adb devices
export ANDROID_SERIAL=your-device-serial
adb install -r artifacts/apk/com.example.notes-1-release.apk
adb shell am start -W -n com.example.notes/dev.muon.runtime.MuonAppActivity
adb logcat -s MuonActivity AndroidRuntime chromium
```

如果启动失败，请查看屏幕上的诊断信息以及 Logcat 日志。如果是在构建过程中出现了问题，请检查 CLI 的输出结果以及 `.muon/android` 生成的文件。在重新生成 APK 时，也可以使用公开的 CLI 工具来进行操作。

## 预编译原生插件

请为所有选定的 ABI 版本准备相应的 `.so` 文件，并将它们注册到 `android.plugins` 中。权限以及插件特有的设置则记录在同名的 `plugin.plugins` 文件中。该工具不支持从源代码构建插件的功能。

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

本例使用 `import { add } from 'muon:calculator'` 进行调用。函数的 TypeScript 声明由插件提供者编写。如果还要使用内置 API，请添加 `internal` 条目。在 simple 模式下，直接在条目下指定 `allow`，无需使用 `imports`。

`metadata` 是提供者提供的 JSON 文件格式。其中的哈希值字符串已经被替换为经过处理后的各个库对应的 SHA-256 值，这些处理包括去除冗余信息等步骤。

```json
{
  "schemaVersion": 1,
  "functions": ["muon.calculator.add"],
  "sha256": {
    "arm64-v8a": "<64 位小写十六进制数>",
    "x86_64": "<64 位小写十六进制数>"
  }
}
```

在 validate 模式下，元数据是必需的。在构建过程中，会检查不同 ABI 下的哈希值，并将完整的插件名称与各个插件对应的函数列表进行匹配。在启动过程中，匹配的对象包括被允许使用的函数以及实际注册的结果。如果两者不一致，则会显示包含插件名称的错误信息。在 simple 模式下，可以省略元数据，但即使指定了元数据，也会执行相同的匹配操作。无需在服务器上运行针对 Android 平台的特殊二进制文件。

在构建之前，还会对注册名称、SONAME、ABI、`muon_init_plugin`、依赖库以及 16 KiB 大小的数组进行检查。插件特有的配置值是以字符串形式表示的。而通用配置中的 `signature` 和 `salt` 在 Android 平台上不会被接受，而是使用元数据中的 ABI별SHA-256 算法来进行处理。缓冲区、双向回调、返回函数的代理及其释放等操作则遵循通用的插件 ABI 规则。 [插件开发](./muon-plugin-develop.md)

## 服务和尚未支持的功能

根据服务类型以及通信设置的不同，APK 所需的权限也会有所不同。 [构建时添加的权限与运行时授权](#构建时添加的权限与运行时授权)

FCM 的通知发送和后台处理是后续步骤。这次的 APK 版本无需使用 Firebase 的设置即可正常运行。

QuickJS 服务会在开发电脑上将代码打包到单个 ESM 文件中，并保留那些被允许作为外部引用的原生模块。这些代码会被整合到 APK 文件中，并随应用程序一起进行更新。持久化数据则会被分离出来。我们并不提供与任何 npm 包之间的兼容性支持，也不支持与整个 Node.js 环境的集成，同时也不提供仅基于 JavaScript 的独立更新功能。有关配置和运行环境的详细信息，请参考 [服务指南](services.md) 文档。
