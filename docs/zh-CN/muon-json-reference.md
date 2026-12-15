# muon.json 参考

`android` 关于各个节的详细内容、通用设置的适用范围以及签名方式的指定，请参考 [构建和分发 Android 应用](./android.md) 部分。CEF 的设置将适用于桌面版。

`muon.json` 这个文件负责决定 muon 的行为，某些功能只能通过这个文件来配置。
特别是，允许执行某些操作的白名单是无法被程序化修改的。

配置文件会按照 `muon.json5`、`muon.jsonc`、`muon.json` 的顺序进行查找。

> 注：无论文件的扩展名是什么，所有这些文件都会被解析为 JSON5 格式。

通过 muon Vite 插件启动时（`vite dev`），如果配置文件不存在或无法解析，系统会显示警告，并使用所有项目设置的默认值启动。
`muon run` 如果不存在配置文件的话，系统只会使用开发时生成的设置来启动程序。但如果存在文件但无法读取或解析的话，就会引发错误。

另一方面，在 `muon build` 中，如果不存在配置文件，则会将所有设置视为默认值。但是，如果存在的文件无法被读取或解析，那么就会引发构建错误。
如果不存在在 `--config` 中明确指定的配置文件，那么也会产生错误。

以下是桌面版 `muon.json` 的示例。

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

## 顶层键

| 键 | 类型 | 默认值 | 概述 |
| :--------- | :---------------- | :--------------- | :------------------------------------------------------------------- |
| `iconPath` | `string` | muon 图标 | 这是用于作为静态图标使用的 PNG 文件。 |
| `config` | `readonly object` | `{}` | 这些是从 renderer 代码中可以获取的应用程序用到的字符串键值对配置。 |
| `notifications` | `object` | `{ "enabled": false }` | 这是适用于 Android 和 CEF 系统的本地通知设置。 |
| `android` | `object` | 无 | [Android 的构建与显示设置](./android.md) 而已。 |
| `services` | `object` | `{}` | 这是一系列可以独立于画面而运行的服务的列表。 |

- `iconPath` 仅接受 `.png` 作为路径。相对路径则从包含 `muon.json` 的目录开始解析。
- `iconPath` 是适用于 Windows PE/NSIS、Linux 桌面环境，以及启动时标题栏图标的共享资源。
  在内部，它会被放置在 `asset://main/.muon/app-icon.png"` 位置。因此，如果现有的资产中也存在相同的条目，就会导致构建错误。
- 如果只想为 Windows 或 Linux 系统分别设置不同的图标，可以分别指定 `windows.resource.iconPath` 和 `linux.desktop.iconPath` 作为覆盖选项。
- 如果在执行过程中只是需要更改普通浏览器窗口的标题栏图标，那么可以使用 `window.muon.browser.setTitleBarIcon()`。

## services 键

将服务 ID 作为密钥，并指定以下值。ID 应由 64 个以内的字母、数字、`_`、`.` 或 `-` 组成，且必须以字母开头。路径将以相对于此配置文件的方式来解析。

| 键 | 类型 | 默认值和条件 | 说明 |
| --- | --- | --- | --- |
| `runtime` | `"native" \| "quickjs" \| "node"` | 必填 | 服务的运行方式。`node` 可以在桌面环境中使用。 |
| `artifact` | `string` | native 必填 | 在 SDK 中生成的服务成果物中的 `muon-plugin.json` |
| `project` | `string` | Node.js 必填 | 该目录包含服务 `package.json` 的相关内容。相对路径的基准是 `muon.json`。 |
| `entry` | `string` | 必须使用 QuickJS 和 Node.js 来实现该功能。 | 将 `defineService()` 作为默认导出的 JS/TS 文件。在 Node.js 中，`project` 表示相对路径。 |
| `autostart` | `boolean` | `false` | 在没有任何用户进行覆盖操作的情况下，可以设置为持续运行状态。 |
| `config` | `object` | `{}` | 传递给服务的字符串中的键和值。不得包含 NUL 字符。 |
| `plugins` | `object` | 仅限 QuickJS | 针对每个名为“native”的插件，分别设置 `native`、`allow` 以及任意数量的 `config` |
| `android` | `object` | 适用于 Android 系统的必备组件 | `foregroundServiceType` 和 `notification`。在 specialUse 选项中，还需要包含 `specialUseSubtype`。 |

关于具体实现方式、Android 的应用场景与通知功能、自动启动设置，以及与屏幕的通信方式，请参考 [服务指南](services.md) 部分说明。而关于对服务的操作权限，则需要单独在 `plugin` 部分进行指定。

## config 键

`config` 以键值对的形式存储应用程序的相关配置。键和值都必须是字符串格式，而 muon 并不解释这些字符串所代表的意义。
muon 应用程序通过 `muon.environments.getConfigValues()` 获取有效值对象。

当在启动 muon 应用程序时指定了多个配置文件，那么每个文件的 `config` 部分将会按照命令行中指定的顺序进行合并。
相同的键会被后面的值覆盖，而不会发生冲突的键则会被添加进来。
由于不存在表示删除的语法结构，因此无法通过后续的设置来删除之前的键值。

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com",
    "environmentName": "production"
  }
}
```

所有数据都可以从 muon 应用程序中获取，因此请不要将密码、令牌等敏感信息保存在 `config` 中。
`plugin.plugins[].config` 是另一个配置表，仅会在对应的原生插件初始化时被传递。

## notifications 键

`notifications` 是适用于 Android、Windows 和 Linux 系统的通用本地通知设置。

| 键 | 类型 | 默认值 | 用途 |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | 将通知 API 以及所需的分发信息包含在构建过程中。 |
| `defaultCategory` | `string` | 无 | 在 `post()` 中，如果省略了分类信息，则使用的 ID 为 |

```json
{
  "notifications": {
    "enabled": true,
    "defaultCategory": "orders"
  }
}
```

即使生效了，也不会隐式地要求操作系统授予相应的权限。请务必指定在 `plugin.plugins` 中允许使用的函数。在无效构建模式下，由于不会公开通知 API，因此也需要删除与通知函数相关的导入语句以及相关权限设置。

`defaultCategory` 是一个不超过 128 个 UTF-16 编码字符的字符串。在 Android 系统中，需要指定在 `android.notifications.channels` 中定义的 ID。而在 CEF 中，该字符串被视为一种任意的用途分类，因此不需要为 Android 系统提供专门的配置。关于通知小图标、频道设置以及系统栏的启动设置，请参考 [安卓指南](./android.md#本地通知和系统设置界面) 中的说明。

通过通知来启动应用程序时，还需要依赖操作系统相应的功能，并且用户也需要完成对应用程序的注册工作。仅使用 `enabled: true` 是无法确保应用程序能够正常启动的。 [通用通知 API](./muon-built-in-plugin-reference.md#通用通知-api) [分发时注册通知](./package-install-location-advanced-topics.md#分发时注册通知)

## browser 键

表的默认值是桌面版的设置。而 Android 版的启动页面默认是 `https://main.asset.muon.invalid/index.html`。 [安卓系统设置](./android.md#配置与-muon-api)

| 键 | 类型 | 默认值 | 概述 |
| :------------------------------------ | :---------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------- |
| `startPage` | `string` | `"asset://main/index.html"` | 这是系统在启动时首先要加载的 URL 地址。 |
| `userAgent` | `string` | `""`（CEF 的默认行为） | 请指定用于浏览器的 User-Agent 字符串全文本。 |
| `profile` | `string` | state profile | 这是用于保存铬配置文件的根目录。 |
| `initialWindowState` | `string` | `"normal"` | 这是程序启动时的窗口状态。 |
| `backgroundColor` | `string` | `"system"` | 这是指在页面加载之前，或者当页面没有指定背景颜色时，所显示的浏览器背景颜色。 |
| `titleBarType` | `string` | `"muon"` | 这通常是通过浏览器的标题栏来实现的。 |
| `contextMenu` | `object` | `{"mode":"standard"}` | 这是关于页面区域中的原生上下文菜单设置的配置。 |
| `initialTitleBarVisibility` | `boolean` | `true` | 是否会在启动时显示 muon 自定义标题栏。 |
| `keybind` | `object` | `{}` | 这是用于操作浏览器功能的键盘快捷键。 |
| `allowUnsafeJavaScriptParentAccess` | `readonly string[]` | `[]` | 这是允许从弹出窗口访问父页面的 JavaScript 访问路径列表。 |

- `userAgent` 在启动时会应用此设置，并且会在主界面和弹出窗口中共同使用。
  例如，指定 `"MyApp/1.0"` 后，加载页面和执行 `fetch` 时的 HTTP `User-Agent` 请求头以及 JavaScript 中的 `navigator.userAgent` 都会采用该字符串。
  这不是对已有字符串的附加修改，而是对整个字符串的替换操作。为了反映这一更改，需要重新启动应用程序。
  如果未指定或字符串为空，则使用 [CEF 默认的 User-Agent 行为设置](https://cef-builds.spotifycdn.com/docs/147.0/structcef__settings__t.html)。
  如果指定了多个配置文件，那么后面的 `userAgent` 会被优先处理；如果省略了某些文件，则仍然会保留前面的配置值。如果后面的文件中指定了空字符串，就可以取消对前面文件的覆盖效果。
  包含非文本字符（包括 `null`）或包含 CR/LF/NUL 字符的字符串会导致设置错误。
  此选项适用于用户代理字符串的设置，并不会单独配置用户代理客户端提示信息（如 `navigator.userAgentData` 或 `Sec-CH-UA` 系列的头信息）。
- 如果为 `profile` 指定了相对路径，那么就会将其视为从 `muon.json` 开始的相对路径来处理。
  如果未明确指定 `profile`，则将使用用户状态目录中的 `<appId>/profile/`。
- 在 `initialWindowState` 中，可以指定 `"normal"`、`"hidden"`、`"minimized"`、`"maximized"`、`"fullscreen"` 这些值。
  不过，最终的显示效果可能会因操作系统或窗口管理器而有所不同。
- 在 `backgroundColor` 中，可以指定 `"system"`，或者使用 RGB 十六进制表示的 `"RRGGBB"`/`"#RRGGBB"`。
  `"system"` 在能够获取操作系统亮度设置的情况下，会将其显示为黑色或白色；如果无法获取该设置，则会使用 CEF 的默认值。
- 在 `titleBarType` 中，可以指定 `"muon"` 或 `"native"`。
  `"muon"` 使用 libmuon-ui 提供的主题跟随式标题栏功能；`"native"` 则采用操作系统/窗口管理器提供的原生装饰效果。
  在 Linux 系统中，如果指定了 `"native"`，那么 X11 会将其窗口管理的装饰效果交给用户来决定。但如果判断无法使用 Wayland 等原生装饰效果时，系统会输出警告日志，并回退到 `"muon"` 对应的装饰效果。
  `"muon"` 在标题栏中，可以通过使用 CSS 来为页面中的任意元素指定 `-webkit-app-region: drag` 属性。然后，只需拖动该区域即可移动窗口位置。
  对于用于接收常规页面操作元素的链接、按钮、输入栏等，请使用 `-webkit-app-region: no-drag` 进行标识。
- 在 `contextMenu.mode` 中，可以指定 `"standard"`、`"disabled"`、`"custom"` 这些值。
  `"standard"` 会显示 CEF 标准中的复制/粘贴等菜单选项，并会添加已注册的 muon 自定义项。
  `"disabled"` 会同时显示标准项目和自定义项目，因此不会在原生上下文菜单中显示这些选项。
  `"custom"` 会删除 CEF 标准项，只显示已注册的 muon 自定义项。
- `initialTitleBarVisibility` 这个选项用于指定是否默认显示浏览器的标题栏。
  如果指定了 `false`，那么在程序启动后，标题栏将会隐藏起来。
- 在启动时，标题栏的图标会在分发版本时由 `iconPath` 生成。
  当页面指定了 favicon 时，muon 会依次尝试使用 CEF 提供的 favicon 链接，直到找到第一个成功获取并转换后的图片，然后将该图片作为标题栏图标显示出来。
  在页面跳转过程中，如果不存在 favicon，或者无法获取或转换 favicon 的话，系统会返回到已生成的初始标题栏图标，或者使用内置的 muon 图标作为替代。
  获取 favicon 的 URL 与普通的页面请求一样，同样受到网络限制的影响。
  Favicon 的响应大小限制为 1 MiB，无论图像格式如何。PNG 文件的宽度和高度必须分别小于 256 像素，总像素数则必须少于 65,536。如果某个候选文件超出这些限制，则不会使用该文件，而是会选择下一个候选文件或初始图标作为替代。
  这种限制仅适用于标题栏、应用程序栏以及托盘中应用程序的图标解码过程。页面上的其他普通内容，比如 `<img>` 等，则交由 CEF 进行图像处理。
  `"muon"` 标题栏可以使用 SVG 等浏览器能够显示的图片格式。不过，`"native"` 标题栏中只能使用以 PNG 格式存储的图片。
  在 Linux 系统中，当使用 `"native"` 时，与标题栏相关的设置可能无法正确被反映出来。
- `keybind` 中，可以指定 `devtools`、`reload`、`hardReload`、`fullscreen`、`zoomIn`、`zoomOut`、`resetZoom`、`recycle`。
  该值形如 `"ctrl+shift+i"`，是由修饰键与键以 `+` 的方式连接而成的字符串。
  修饰键可以使用 `shift`、`ctrl`/`control`、`alt`、`meta`/`cmd`/`command`/`super` 这些字符。
  在密钥中，可以使用从 `f1` 到 `f24`、从 `a` 到 `z`、从 `0` 到 `9`、`plus`、`equal`、`minus`、`backspace`、`tab`、`enter`/`return`、`escape`/`esc`、`space`、`insert`、`delete`/`del`、`home`、`end`、`pageup`、`pagedown`、`left`、`right`、`up`、`down` 这些值。
  仅指定空字符串或修饰键的情况，以及重复使用同一个快捷方式的行为，都会引发设置错误。
- `allowUnsafeJavaScriptParentAccess` 是一种会降低安全性的兼容设置。通常，不需要指定此选项。
  如果未指定或提供的数组为空，那么将无法从弹出窗口访问父页面中的 JavaScript 代码。
  在这种情况下，弹窗会以 `noopener` 级别的独立窗口形式打开，而 `window.open()` 则会返回 `null` 的值。
  如果在页面上指定了 `noopener` 或 `noreferrer`，那么无论许可列表中包含什么内容，`window.opener` 都将保持为 `null`。

## linux 键

`linux.desktop` 是适用于分发版本的 Linux 桌面系统的相关元数据。
这个配置仅在构建 `muon build` 和 `muon pack` 时生效，不会被嵌入到 `muon-core` 或启动器中使用的运行时配置中。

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

| 键 | 类型 | 默认值 | 概述 |
| :------------------------ | :--------- | :------------------------- | :------------------------------------------------------------------------- |
| `desktop.desktopId` | `string` | 从 `appId` 生成 | `.desktop` 文件名、`StartupWMClass`、Wayland 应用程序标识、X11 WM_CLASS 等参数。 |
| `desktop.name` | `string` | `package.json` 名称 | 这是显示在启动器中的应用程序名称。 |
| `desktop.comment` | `string` | `package.json.description` | 这是 desktop entry 的 `Comment`。 |
| `desktop.iconPath` | `string` | `iconPath` 或者选择默认的 muon 图标 | 这是仅用于 Linux 目标系统的 PNG 图标覆盖文件。 |
| `desktop.categories` | `string[]` | `["Utility"]` | 这是桌面菜单的类别。 |
| `desktop.startupNotify` | `boolean` | `true` | 这是 desktop entry 的 `StartupNotify`。 |

- `desktop.iconPath` 仅接受 `.png` 格式的文件。输入的 PNG 文件会在构建过程中进行规范化处理，并且会被放置在 Linux 系统的分发目录中，路径为 `muon-desktop-icon.png`。
- 如果省略 `desktopId` 的话，就会直接使用有效的 `appId` 作为 D-Bus 中的应用程序标识。其余部分则通过 `appId` 的哈希值来生成稳定的标识。如果希望启用通知并明确指定 `desktopId`，那么就需要使用有效的 D-Bus 应用程序标识值。
- 如果通过可移动分发文件（.tar.gz）来启动的话，`muon-launcher` 会将 CEF 文件复制到目标位置即 `<packageName>/<target>` 下，并将 CEF 配置文件放在同一目录下的 `profile/` 中，同时还会生成或更新 `~/.local/share/applications/<desktopId>.desktop` 文件。
  在这个 desktop entry 中，`Exec` 和 `TryExec` 分别表示文件存储的绝对路径。而 `Icon` 则通常是存储图片的绝对路径。如果启用了通知功能，那么图片会被保存到用户的图标主题目录下，此时会使用 `desktopId` 作为路径。
- 如果在相同的安装路径下重新启动，则会使用已经准备好的 CEF 文件。如果是从其他目录中启动的，那么会针对每个安装路径分别进行 CEF 的准备工作以及桌面环境的更新操作。
- AppImage 会将运行时文件复制到用户的状态目录中，并将原始 AppImage 文件注册到菜单以及有效的自动启动选项中。在重新移动或改名后，可以通过直接启动来更新注册信息。请参考 [创建与执行](./muon-cli-advanced-topics.md#创建和运行-appimage) 中的说明。
- `muon pack --type deb` 会生成 `/usr/share/applications/<desktopId>.desktop` 和 `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png`。
  通过 deb 方式安装的 runtime 文件中包含了 `muon-install.json`，而 `muon-launcher` 则不会在用户的 home 目录下创建新的桌面条目。
  只有当存在已注册的 muon-managed 用户桌面环境时，才会将更新信息发送到相应的 deb 安装位置。如果通知功能被禁用，则使用 `/usr/bin/<packageName>`；如果启用通知功能，则使用 `/usr/lib/<packageName>/<target>/<launcher>` 作为启动地址。此外，当通知功能启用时，还会通过 D-Bus 进行启动注册配置。 [分发时注册通知](./package-install-location-advanced-topics.md#分发时注册通知)
- 相对路径是从定义数值的文件的目录中解析出来的。
  CLI/Vite 选项适用于项目根目录，`muon.json` 则表示配置文件的目录位置。
- 解决 Linux 图标问题的顺序为：使用 CLI 命令执行 Vite 命令中的 `linuxDesktop.iconPath` 或 `--linux-icon` 选项；接着是 `muon.json` 中的 `linux.desktop.iconPath` 选项；然后是统一使用的 `iconPath` 选项；最后是 `project.json.iconPath` 选项，以及默认的 muon 图标。
- Linux 桌面环境的元数据处理顺序，按照各个字段来划分，可以通过 CLI 或 Vite 命令进行设置。默认情况下，这些顺序为：`muon.json` 中的 `linux.desktop`、`package.json` 以及默认值。

## windows 键

`windows.resource` 是适用于分发版本的 Windows PE/NSIS 资源元数据。
这个配置仅在构建 `muon build` 和 `muon pack` 时生效，不会被嵌入到 `muon-core` 或启动器中的运行时配置中。
`windows.codeSigning` 同样，这些选项仅在构建时使用，并不会被嵌入到运行时配置中。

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

| 键 | 类型 | 默认值 | 概述 |
| :--------------------- | :------- | :------------------------- | :----------------------------------------------------------------------- |
| `resource.iconPath` | `string` | `iconPath` 或者选择默认的 muon 图标 | 仅用于 Windows 目标系统的 PNG 图标覆盖文件。 |
| `resource.productName` | `string` | `package.json` 名称 | Windows 版本的资源中包含了 `ProductName` 部分。 |
| `resource.fileDescription` | `string` | `package.json.description` | Windows 版本的资源中包含了 `FileDescription` 部分。 |
| `resource.companyName` | `string` | `package.json.author` | Windows 版本的资源中包含了 `CompanyName` 部分。 |
| `resource.version` | `string` | `package.json.version` | 为 `FileVersion`/`ProductVersion`。固定值会被规范化为 4 个要素。 |
| `resource.copyright` | `string` | `package.json.copyright` | Windows 版本的资源中包含了 `LegalCopyright` 部分。 |
| `resource.language` | `number` | `1033` | 版本资源和图标资源的语言 ID。 |
| `resource.codePage` | `number` | `1200` | 这是 version resource 的编码页。 |
| `codeSigning.command` | `string` | 无 | 这是针对每个被指定的文件执行的外部签名命令。 |
| `codeSigning.args` | `string[]` | 无 | 这是签名命令的参数。其中，`{path}` 是必填项。 |
| `codeSigning.targets` | `string[]` | 所有署名对象 | 请从 `runtime`、`launcher`、`nsisInstaller`、`nsisUninstaller` 中选择一个。 |

- `resource.iconPath` 仅接受 `.png` 文件。在构建过程中，muon 会自动生成 Windows PE/NSIS 所需的 `.ico` 文件。
- 相对路径是从定义数值的文件的目录中解析出来的。
  CLI/Vite 选项适用于项目根目录；`muon.json` 表示设置文件的目录路径，`project.json` 则代表项目根目录。
- 解决 Windows 图标问题的顺序为：使用 CLI/Vite 命令中的 `windowsResource.iconPath` 或 `--windows-icon` 选项；接着是 `muon.json` 中的 `windows.resource.iconPath` 选项；然后是统一化的 `iconPath` 选项；最后使用 `project.json.iconPath` 选项，以及默认的 muon 图标。
- Windows 资源元数据的解除顺序，按照各个字段来依次执行：通过 CLI 或 Vite 命令进行设置；或者按照 `muon.json` 中的 `windows.resource`、`project.json`、`package.json` 这些默认值进行设置。
  但是，当在 `muon pack` 中指定了 `--package-version` 时，在 `resource.version` 中就会使用 `package.json.version` 位置上的 `--package-version` 值。
  `--windows-version`、`muon.json`、`project.json` 所指定的 Windows 资源版本仍然具有优先权，其优先级高于 `--package-version` 所指定的版本。
- 解决 Windows 代码注入问题的顺序为：使用 CLI/API 接口、使用 Vite 插件，以及执行 `build.windowsCodeSigning`、`muon.json` 中的 `windows.codeSigning` 步骤。
  `command` 并不是 muon 所实现的签名处理过程，而是由 CI 系统或开发环境提供的 `signtool` 以及签名相关的 wrapper 脚本。
  在 `args` 中，`{path}` 表示要签名的文件路径；`{target}` 则代表如 `windows-amd64` 这样的 muon 目标类型；`{kind}` 则替换为要签名的对象类型。
- 当 `version` 等于 `1.2.3` 时，PE 的固定值以及 NSIS 中的 `VIProductVersion` / `VIFileVersion` 将会变为 `1.2.3.0`。
  在文本版中的 `FileVersion` / `ProductVersion` 位置，会显示原始的 `1.2.3` 内容。
- `muon build` 在嵌入了启动器的配置文件之后，会通过 `muon-builder resource` 直接更新 PE 文件中的资源。
  在更新此 PE 之后，代码签名操作将会对 `runtime` 和 `launcher` 执行。
- `muon pack --type nsis` 会从相同的已解决 metadata 中输出 NSIS 脚本、`Icon`、`UninstallIcon`、`VIProductVersion`、`VIFileVersion`、`VIAddVersionKey`。
  为了使 setup 本体与 `Uninstall.exe` 中的显示信息保持一致，在 NSIS 的集成过程中，我们将使用 NSIS 指令来替代 PE 后处理机制。
  `nsisInstaller` 和 `nsisUninstaller` 的代码执行过程也是通过 NSIS 的 `!finalize` / `!uninstfinalize` 来完成的。
  NSIS 中的 `Name` / `DisplayName` / installer_path / uninstall_registry_key / state 这些路径的删除位置会根据 Windows 架构而有所不同。不过，诸如 `ProductName` 这样的 Windows 资源元数据以及相关文件名称则遵循相同的元数据规则。

## asset 键

以下是桌面版的资产配置说明。在 Android 版本中，需要指定一个目录，以便在构建过程中将资产打包到 APK 文件中。

| 键 | 类型 | 默认值 | 概述 |
| :---------- | :------- | :------- | :------------------------------------------------------------------- |
| `sourcePath` | `string` | `assets` | `asset://` 作为 URL 发布的资产目录或 ZIP 文件。 |

- 如果省略了 `sourcePath`，那么将会使用与执行文件相同的目录中的 `assets`。
  相对路径是以 `muon.json` 作为起始点来确定的。
  如果指定了目录，则可以使用该目录的内容；如果指定了 ZIP 文件，则可以使用 ZIP 文件内的内容，这些内容会被表示为 `asset://main/...`。

> 注释：这里没有列出的 `signature` 和 `salt` 这些值，会在 `muon build` 或 `muon pack` 时刻自动被计算并插入到结果中。
> 关于解释的部分，我们就不详细说明了。

## network 键

以下设置适用于桌面版网页的通信过程。如果您为 Android 设备指定了这些设置，那么在构建过程中会弹出警告窗口。WebView 的通信行为将受到 Android 系统的权限限制以及网络安全设置的约束。 [Android 版的限制](./limitation.md#android-webview-后端)

| 键 | 类型 | 默认值 | 概述 |
| :----------------- | :----------------- | :-------------- | :----------------------------------------------------------------------------------- |
| `allow` | `readonly string[]` | `["asset://**", "data:image/**"]` | 这是允许加载的 URL 模式的列表。 |
| `authorizedOrigin` | `readonly object[]` | `[]` | 允许从指定来源发出的请求获得额外的网络访问权限。 |
| `localAccess.allowInsecureLocalhost` | `boolean` | `false` | 忽略与 localhost 相关的无效 HTTPS 证书错误。 |
| `localAccess.loopbackOrigins` | `readonly object[]` | `[]` | 是授予访问回环网络权限的源设备。 |
| `localAccess.localNetworkOrigins` | `readonly object[]` | `[]` | 这是授予访问本地网络权限的源设备。 |

- `allow` 是白名单中的一项。
  如果指定了空数组，那么所有包含本地资源的网络访问都将被禁止。
  `data:` 该列表也包含了相关协议的 URL。默认情况下，`data:image/**` 会允许访问图像数据；不过，明确的 `allow` 数组可以替代默认设置。因此，如果仍然需要这种格式，请将其包含在该列表中。
  `data:**` 包含了 `data:text/html,...` 的内容，因此如果从不可信的源代码中生成了 HTML 文件，那么就有可能导致任意代码的执行、JavaScript 的恶意运行、用户界面被伪装，或者访问被允许的网络资源。
  在 URL 模式中，可以使用 `*` 和 `**` 作为参数。
  `*` 不会超过 `:`、`/`、`?`、`#` 这些字符的边界，而 `**` 则可以匹配所有后续的字符。
  模式中的大写字母与小写字母是会被区分开的。
- 在 `authorizedOrigin` 的各个元素中，必须指定 `scheme` 和 `domain`；只有在必要时才指定 `port`。
  - `scheme` 和 `domain` 会被规范化，变为小写形式。
  - 在 `domain` 中不能包含 `:`、`/`、`?`、`#`、`*` 这些元素。
  - 如果指定了 `port`，那么该整数必须在 `1` 到 `65535` 之间。
  - 这种设置类似于权限委托机制，因此请只指定那些可以被信任的认证提供者等、能够可靠处理请求的源节点。
- `localAccess.loopbackOrigins` 和 `localAccess.localNetworkOrigins` 的各个元素也采用相同的 `scheme`、`domain`、`port` 格式进行完全匹配。
  由于 CEF 仅控制了对页面请求的本地网络访问权限，因此实际的目标 URL 仍然需要被允许访问，即需要符合 `allow` 的条件。
  旧的 CEF 整合后的本地网络访问权限，仅适用于那些同时出现在两个列表中的相同源设备。
- `localAccess.allowInsecureLocalhost` 可以通过浏览器进程来启用针对 Chromium 的 localhost 端口的证书错误修复功能。
  `allow` 不会为接收方提供授权，也不会授予本地网络访问权限。
  除非需要使用无效的开发证书来连接 localhost 的 HTTPS 端点，否则请保持证书处于无效状态不变。
  与其他标量设置类似，后来加载的 config 值会覆盖之前的值。因此，在所有 config 选项中都省略了某些内容时，最终的有效值将是 `false`。
  `muon build` 会嵌入 `muon.json` 的值，因此这也适用于分发版本。

## plugin 键

该表的默认值是针对桌面版设置的。在 Android 版中，可以通过 APK 文件将外部插件整合进来，而通过 `pages` 允许的功能仅限于基于资产格式的主机系统。 [Android 插件设置](./android.md#在-validate-模式下导入)

| 键 | 类型 | 默认值 | 概述 |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `path` | `string` | `"./plugins"` | 这是用于查找外部插件文件的目录。 |
| `mode` | `"validate" \| "simple"` | `"validate"` | 关于插件命名空间以及函数的显示方式。 |
| `pages` | `readonly string[]` | `["asset://main/**"]` | 这是一组可以从中引用插件名称空间以及各类函数的 URL 列表。 |
| `plugins` | `readonly object[]` | `[]` | 这是需要生效的插件列表。 |
| `plugins[].name` | `string` | 无 | 是需要进行激活的插件名称。 |
| `plugins[].config` | `readonly object` | `{}` | 这是在插件初始化过程中传递的键值对配置信息。 |
| `plugins[name="internal"].config["fs.readFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readFile` 指定每次读取的最大值，以字节为单位。 |
| `plugins[name="internal"].config["fs.readTextFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readTextFile` 指定每次读取数据的最大字节数。 |
| `plugins[].allow` | `readonly string[]` | 无 | `simple` 在“模式”下公开的函数路径允许列表。 |
| `plugins[].imports` | `readonly object[]` | 无 | `validate` 在“模式”下使用的每个导入对象的允许列表。 |
| `plugins[].imports[].sources` | `readonly string[]` | 无 | 这是从项目路径出发的相对导入路径标识。 |
| `plugins[].imports[].packages` | `readonly string[]` | 无 | 这是属于导入者所关联的 NPM 包名的完全匹配列表。 |
| `plugins[].imports[].allow` | `readonly string[]` | 无 | 根据那个导入规则，被允许的插件函数路径就是 glob。 |

- 如果为 `path` 指定了相对路径，那么就会将其视为从 `muon.json` 开始的相对路径来处理。
- 当指定了 `mode` 中的 `"validate"` 时，只能从诸如 Vite 这样的框架生成的带有能力的虚拟模块导入中调用插件函数。
  `"simple"` 因此，仍然会将 `window.muon` 以及其下的命名空间对象公开在页面上。
- `pages` 只是控制是否需要在页面中插入插件 API 桥接模块而已。
  `"validate"` 这里指的是用于调用能力的非枚举桥接方式；`"simple"` 而 `window.muon` 层则是可以被注入的对象。
  在桌面版中加载页面或子资源时，还需要额外通过 `network.allow` 进行授权。
- 在桌面版中，如果省略了 `plugins`，那么相关的插件函数将不会被公开。而在 Android 版中的 `simple` 模式下，如果省略了该选项，则会公开相应的内置函数。如果指定了空数组，那么内置函数同样不会被公开。
  要启用内置插件，请在 `name` 处指定 `"internal"`。
  如果启用外部插件，请将文件名（不包括扩展名）指定为 `name`。
  例如，当使用 `muon_fs_dialogs_gtk3.so` 时，`name` 就相当于 `"muon_fs_dialogs_gtk3"`。
  `"internal"` 是预约的名称，不能用作外部插件的名称。
  不能多次指定相同的 `name`。
- `plugins[].config` 是那些在插件初始化时会被传递到的配置表。
  如果未指定，或者设置为 `{}`，则会被视为空设置。
  键不能为空字符串，且键和值都不能包含 NUL 字符。
  只能将字符串赋值给“value”这个字段。虽然可以设置包含空字符串或换行符的字符串，但是将对象、数组、数字、布尔值或 null 赋值给该字段会导致设置错误。
  多行数值的表示方式，以及 glob/正则表达式中的分隔符等，这些值的含义和解释应由各个插件来负责处理。
- 内置插件中的 `fs.readFile.maxBytes` 和 `fs.readTextFile.maxBytes` 分别定义了每次从 `muon.fs.readFile` 和 `muon.fs.readTextFile` 读取原始字节数的上限。
  值必须是仅含 ASCII 数字的无符号十进制整数字符串。整个字符串表示的数值须在 `uint64_t` 范围内。允许前导零。
  空字符串、符号、空格、小数点、指数表示法、单位后缀、溢出现象都是不合法的。
  在未指定的情况下，两种类型的容量均为 64 MiB（`67108864` 字节）。`"0"` 选项也是有效的；在 `readFile()` 模式下，只允许选择空的范围；而在 `readTextFile()` 模式下，则只允许选择空的数据源。
  如果价格偏离了既定值，那么相关的键名后面的 `must be an unsigned decimal byte count` 部分将会失败，导致内置插件的初始化过程无法完成。
  这些设置会在插件初始化时确定下来，在运行过程中不会发生变化。一旦进行更改，重新启动或回收资源后，这些设置才会被重新应用。
  这两种配置是分别适用于相应函数的，并不会将多个操作的结果合并成一个总量。`readTextFile()` 允许使用刚好达到上限的源数据；如果超过上限，则不会触发截断操作，而是会在进行 UTF-8/NUL 验证之前直接拒绝该数据。
- `plugins[].allow` 是一个白名单，用于在 `simple` 模式下将插件所拥有的函数路径公开到 `window` 层结构中。
  在 `simple` 模式下是必选项，而在 `validate` 模式下则不可指定。
  可以指定类似 `muon.fs.*` 这样的模式。
  `*` 不会超过 `.` 的边界，而 `**` 则适用于所有后续的字符。
  模式中的大写字母与小写字母是会被区分开的。
  为了让页面能够调用这些函数，还需要在 `plugin.pages` 处允许对目标页面进行 API 调用。
- `plugins[].imports` 是适用于 `validate` 模式的导入许可。
  在 `validate` 模式下，如果指定了插件项，则该项必须是必填项，且不能为空数组；而在 `simple` 模式下则无法指定此类项。
  `sources` 是相对于 Vite 项目根目录的导入路径的通配符表达式；`packages` 则是从导入路径中找到最近的 `package.json`，然后与得到的 `name` 进行完全匹配。
  项目路径下的 `package.json` 文件并不属于 `packages` 的管辖范围，而是被当作普通的源代码文件来处理。
  `sources` 和 `packages` 可以单独或同时指定。如果同时指定了这两个值，那么只要其中一个值与目标值匹配，就可以被允许。
  如果未指定这两种情况，那么这种导入规则就是错误的设置。
- `plugins[].imports[].allow` 在 `validate` 模式下，是指允许该导入源使用的函数路径。
  必须是数组，且数组元素不能为空。
  可以使用与 `plugins[].allow` 相同的通配符语法。在桌面环境中，运行时权限验证时会直接使用指定的通配符表达式。
  另一方面，当生成如 `muon:executor` 这样的虚拟模块的命名导出时，这些导出会在 Vite 层面被展开为具体的函数路径。
  内置插件中的函数列表是从 muon-ui 所拥有的目录中提取出来的。在桌面版中，对于外部插件来说，通配符的匹配方式是在 Vite 的 dev/build 阶段，由 `muon-plugin-inspector` 加载插件，并通过 `muon_init_plugin()` 方法从元数据中提取相关信息。
  Inspector 会使用 `plugins[].config` 以及 `signature`/`salt` 来进行初始化和签名验证操作，但是并不会调用那些公开函数的主体部分。
  如果无法将通配符展开为任何具体的命名导出语句，那么就会在 Vite 端产生错误。
  在 Android 系统中，外部插件提供者会提供以 JSON 格式表示的函数列表，以及基于 ABI 的 SHA-256 哈希值。这些哈希值被用来将各个插件的权限信息具体化为特定的函数路径。有关设置方法，请参考 [Android 的外部插件](./android.md#预编译原生插件) 文档。

> 注释：`capabilities` 是在构建过程中生成的值。在桌面环境中，`signature` 和 `salt` 也会在 `muon build` 或 `muon pack` 时刻被计算并插入到文件中。而在 Android 系统中，则不需要指定这两个值，而是使用不同的 ABI 版本的 SHA-256 算法来进行哈希处理。
> 关于解释的部分，我们就不详细说明了。

## log 键

| 键 | 类型 | 默认值 | 概述 |
| :------------------- | :------- | :--------- | :--------------------------------------------------------------- |
| `level` | `string` | `"info"` | 这是所有日志源的基本日志级别。 |
| `output.type` | `string` | `"stderr"` | 这是日志输出的位置。 |
| `output.path` | `string` | 无 | `output.type` 是当 `"file"` 为真时使用的输出文件路径。 |
| `sources.muon` | `string` | `"info"` | 这是 muon 本体的日志级别。 |
| `sources.cef` | `string` | `"warning"` | 这是 CEF/Chromium 内部日志的日志级别。 |
| `sources.console` | `string` | `"debug"` | 这是 JavaScript 控制台输出的日志级别。 |
| `sources.plugin` | `string` | `"info"` | 这是关于原生插件输出日志的级别设置。 |

- 日志级别可以设置为 `"debug"`、`"info"`、`"warning"`/`"warn"`、`"error"`、`"fatal"`、`"off"`。
如果指定了 `off` 这个参数，那么相关的日志就不会被输出。
- 如果指定了 `level` 这个值，那么所有日志源的基准级别都将设置为该值。
  此外，如果为 `sources` 指定了 `muon`、`cef`、`console`、`plugin`，那么就可以单独覆盖目标源文件了。
  `sources` 如果只指定了某个来源，那么未指定的来源将会被匹配到当前的 `level` 中，之后再分别进行覆盖处理。
  因此，如果您希望保持默认值 `cef: "warning"` 或 `console: "debug"`，请根据需要进行标注，使用 `sources` 来表示。
- 在 `output.type` 中，可以指定 `"stdout"`、`"stderr"`、`"file"` 这些值。
  在 POSIX 环境中，也可以使用 `"syslog"`。
  在 Windows 系统中，还可以使用 `"debug"` 和 `"eventlog"`。
- 当 `output.type` 等于 `"file"` 时，`output.path` 是必需的。
- 相对路径是以 `muon.json` 作为起始点来确定的，如果需要的话，也会相应地创建父目录。
  文件输出是在后续步骤中进行的。
- 当 `output.type` 不等于 `"file"` 时，如果指定了 `output.path`，则会导致设置错误。

## cdp 键

以下是桌面版的远程调试设置说明。在 Android 版本中，可以省略 `cdp.enable`，或者指定 `false` 来进行调试。

| 键 | 类型 | 默认值 | 概述 |
| :------- | :-------- | :----- | :----------------------------------------------- |
| `enable` | `boolean` | `false` | 启用 Chrome DevTools Protocol。 |
| `port` | `number` | `9222` | DevTools Protocol 的监听端口号。 |

- 将 `cdp.enable` 连接到 `true` 后，就可以从外部的 DevTools 或 CDP 客户端进行连接了。
  这些设置是用于开发和调试阶段的，请在分发版本中仅在必要时才启用这些设置。
- `port` 必须是 `1024` 到 `65535` 之间的整数。

## launcher 键

| 键 | 类型 | 默认值 | 概述 |
| :--------------------- | :------- | :--------- | :---------------------------------------------------------------------------------------------------- |
| `defaultVersionPolicy` | `string` | `"tested"` | 这是用于当 `versionPolicy` 没有保存到 `muon-launcher.ini` 时的 CEF 版本策略。 |

> 注释：这里没有列出的 `appId` 项，会在 `muon build` 或 `muon pack` 时刻自动被计算并插入到文本中。
> 在定义 Node.js 服务时，muon 会根据每个服务的 `engines.node` 以及 muon 的对应范围来生成 `launcher.nodeRuntime`。如果将该值指定为用户设置中的值，则会导致构建错误。
