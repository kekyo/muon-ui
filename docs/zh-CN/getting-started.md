# 开始使用 muon

本章介绍 Linux 和 Windows 的操作步骤。有关 Android 配置和 APK 构建，请参阅[构建和分发 Android 应用](./android.md)。

下面来创建第一个 muon 应用。
无论是开发新应用，还是将现有 Web 应用转换为 muon 应用，都很简单。

我们先创建一个普通的 Web 应用项目，看看具体怎么做。
像平常一样，使用 [Vite 模板](https://vite.dev/guide/) 创建“my-muon-app”项目。

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

这里选择了 React 和 TypeScript，也可以选择其他组合。
建议使用 TypeScript，原因稍后说明。

执行以下命令，安装所需的包并运行应用。

```bash
cd my-muon-app
npm install
npm run dev
```

Vite 开发服务器启动后，点击显示的链接即可在浏览器中查看页面。
目前这还是一个普通的 Vite 项目，尚未引入 muon。

将 muon 添加到项目只需两步。

1. 安装 muon 软件包
2. 配置 muon Vite 插件

仅此而已，两步都很简单。

## 安装 muon 软件包

muon 软件包（正式名称：`muon-ui`）将被安装到 `devDependencies` 中

```bash
npm install -D muon-ui
```

muon 包包含以下组件

- muon CLI
- muon Vite 插件
- muon 插件中的 TypeScript 类型定义
- 按平台分类的 muon 二进制数据集

当需要时，CEF 会从官方 CDN 中获取相关资源。如果在桌面应用程序中定义了 Node.js 服务，那么 muon 也会从官方分发网站获取 Node.js 运行时相关资源。

## 配置 muon Vite 插件

仅仅引入 muon 包就已经基本完成了准备工作。接下来，需要激活 muon 的 Vite 插件，这样就可以使用 HMR（热模块替换）来构建 muon 应用程序了。

对于那些不了解 HMR 的人来说，简单来说就是：在开发过程中，Vite 可以充当一种虚拟服务器，使得网页能够直接显示在浏览器中。而且，当对网页进行编辑时，页面内容几乎可以实时得到更新。
也就是说，这是一个非常实用的功能，可以自动预览编辑后的结果。

muon 的 Vite 插件支持 HMR 功能，它可以替代浏览器来运行 muon 应用程序，从而在 muon 应用程序上实现 HMR 功能。
为了激活这个功能，请在 `vite.config.ts` 中添加以下代码

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // React 插件
    muon(),   // 在这里添加 muon 插件
  ],
})
```

`defineConfig()` 请在参数 `plugins` 数组中添加 `muon()` 这一项。这样，muon 和 Vite 插件就都会被激活了。现在，准备工作已经完成了。

终于可以启动 muon 了

```bash
npm run dev
```

那么，应该会看到 muon 的窗口以及您的页面吧！

![Get started](../../images/get-started.png)

请修改页面的源代码，然后尝试在浏览器中查看结果。确保 HMR 功能能够正常工作。
例如，如果我们将 `src/App.tsx` 文件中与 `<h1>Get started</h1>` 相关的行替换为 `<h1>Get started with muon!</h1>`，然后保存文件，那么无需重新启动程序，muon 窗口的显示内容也会立即随之更新。

点击页面中央的“Count is 0”按钮，确认计数值增加。
这样看来，Vite 模板中的 React 功能已经能够正常运作了。

如果点击“Explore Vite”之类的按钮，新窗口会显示下面这个可能让你有些失望的页面。

![Forbidden](../../images/forbidden.png)

而这一点，正是 muon 的特点之一——网络访问的白名单过滤功能确实在发挥作用。
这个按钮试图打开 Vite 的官方网站(`https://vite.dev/`)。不过，根据 muon 的默认设置，只有本地资源才能被访问，因此其他网站的内容是无法被访问到的。
关于如何创建此白名单的详细方法，将在另一章节中说明。

按 `F12` 可以打开 muon DevTools。

![muon DevTools](../../images/devtools.png)

CDP（Chrome DevTools Protocol）也已启用。你可以用 Playwright 操作应用，或在 VS Code 中调试。详情请参阅 DevTools 章节。

`Ctrl+F12` 可以使用密钥来重新启动 muon 模块。这种重新启动方式适用于那些在 HMR 中无法实现的更新操作，比如对 `muon.json` 的修改等。

## 构建发行版

当 muon 应用程序的实现已经基本完成之后，接下来就要考虑如何将这些应用程序分发给用户了。这个问题确实值得思考。
如果使用 muon 工具的话，那么生成用于分发的文件就相当简单了。不过在此之前，还需要添加应用程序的名称以及相关的署名信息等细节。

这些做法遵循了 NPM 包件的惯例，如果将这些内容写入 `package.json` 中，那么它们就会被正确地反映出来。
例如

```json
{
  "name": "my-muon-app",
  "version": "0.1.0",
  "description": "First time muon app.",
  "files": [
    "README.md",
    "LICENSE",
    "dist"
  ],
  // :
  // :
}
```

通过这样描述的方式，可以反映出 muon 应用程序的名称、版本以及简介信息。

如果为 `files` 指定了普通文件，那么符合条件的文件会被复制到分发目录下。
在上面的例子中，包含了 `README.md` 和 `LICENSE` 这两个元素。
如 `dist` 所示，作为资产源解决的路径将被排除在复制对象之外。

当准备就绪后，执行 `npm run build` 命令。这样，在完成 Vite 的常规构建之后，也会生成用于部署 muon 的目录。

```bash
npm run build
```

> 注释：这是在 `package.json` 的 `scripts` 中定义的 `vite build` 的另一个名称。

在 Vite 的 `build.outDir` 部分输出的文件会被合并到 `assets.zip` 中。
当定义了 Node.js 服务时，服务的代码以及依赖包会被放置在分发目录中。在分发目标设备上进行首次运行时，muon 启动器会确保每台服务器上运行的 Node.js 版本符合相关版本要求。
根据设定，所有桌面目标都会被构建出来，并输出到 `dist-muon/` 目录下。

```text
dist-muon/
├── linux-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-arm64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-armhf/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── windows-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project.exe
└── windows-i686/
    ├── assets.zip
    ├── :
    └── vite-project.exe
```

如果希望详细指定构建的目标和输出路径，可以使用 Vite 插件中的参数 `build` 来进行配置。

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({
      build: {  // 构建选项的设置
        targets: ['linux-amd64', 'windows-amd64'],
        iconPath: 'icons/app.png',
        distributionFiles: ['README.md', 'LICENSE'],
        linuxDesktop: {
          name: 'My App (linux)',
        },
        windowsResource: {
          productName: 'My App (windows)',
        }
      },
    }),
  ],
});
```

可以指定给 `build.targets` 的桌面目标包括以下几种。

- Linux 目标系统：`linux-amd64`、`linux-armhf`、`linux-arm64`
- Windows 目标系统：`windows-i686`、`windows-amd64`

根据规定，应用程序的可执行文件名称应从 `name` 生成，如果包名包含作用域信息，则应使用去掉作用域后的名称。具体格式为 `package.json`。
此外，如果将在 `build.iconPath` 位置放置一个作为图标的 PNG 格式图片，那么该图片就可以作为 muon 应用程序的图标使用。
如果指定了 `build.distributionFiles`，那么将会优先执行 `package.json` 中的 `files` 操作；如果指定了空数组，则不会进行复制操作。
如上例所示，我们还可以添加特定于 Linux 目标系统或 Windows 目标系统的配置项。

## 生成软件包

muon 还可以轻松生成用于分发安装程序或归档文件的包装包。

如果前一步中已经准备好了分发用的构建文件，那么只需执行 `muon pack` 命令即可

```bash
npx muon pack
```

> 备注：如果难以记住上述内容的话，您可以尝试在 `package.json` 的 `scripts` 处添加一条 `pack` 条目。我就是这样做的 :)

`muon pack` 使用与 `muon build` 相同的构建流程来生成分发目录，然后再将这些文件打包成指定的格式。

- 如果存在 muon Vite 插件，那么将执行 `vite build` 以生成 muon 应用程序。
- 如果不存在 muon/Vite 插件，则不会执行 `vite build`，而是使用已存在的资源。

之后，会根据指定的格式将最终输出内容发送到 `artifacts/` 中。
在生成软件包的过程中，诸如 `deb` 中的包树结构以及 `nsis` 中的 `.nsi` 脚本等文件都会被生成在 `.muon/pack/` 目录下。

在既定配置下运行 `muon pack` 时，会为所有桌面目标生成相应的软件包。
以下是一些选项指定的示例

```bash
npx muon pack --target windows
npx muon pack --target amd64
npx muon pack --type tgz
npx muon pack --type nsis
npx muon pack --type appimage --target linux-amd64
npx muon pack --target linux-amd64 --type tgz,deb
npx muon pack --target windows-amd64 --type nsis
```

- 目标可以指定为 `--target` 或 `--all`；如果未指定目标，则将使用 Vite 插件中的 `build` 设置作为目标。
  如果不存在 muon 或 Vite 插件，或者没有指定目标设备的话，那么所有的桌面目标设备都会被列为候选包。
  除了完整的目标名称外，还可以指定平台名称 `linux`、`windows`，以及架构名称 `amd64`、`arm64`、`armhf`、`i686`。
- `--type` 可以使用逗号分隔，或者指定多个值，例如 `zip`、`tgz`、`tar.gz`、`deb`、`appimage`、`nsis`。
  在省略操作时，会涉及到所有包含 `zip`、`tgz`、`deb`、`appimage`、`nsis` 的元素。
- `zip` 仅适用于 Windows 目标系统，是一种包含各个 `<packageName>/<target>` 目录的可移植 ZIP 文件。
- `tgz` 或 `tar.gz` 仅适用于 Linux 目标系统；这些是可移植的 gzip 压缩 tar 格式文件，包含各个 `<packageName>/<target>` 目录。
  `tgz` 是 `tar.gz` 的另一个名称，而输出文件的名称始终为 `*.tar.gz`。
  便携式分发物中不包含 CEF 二进制文件以及 Node.js 运行时程序。在首次启动时，CEF 会被复制到 `<packageName>/<target>` 目录下，而 Node.js 运行时则会根据需要被复制到 `runtimes/node/` 目录下。
  配置文件同样使用位于同一目录下的 `profile/` 文件。
- `appimage` 是一个适用于 Linux 目标系统的单执行文件。它会被输出到 `artifacts/<packageName>-<version>-<target>.AppImage` 中。
  CEF 在首次启动时会被获取。关于创建环境及启动方式的具体信息，请参考 [创建和运行 AppImage](./muon-cli-advanced-topics.md#创建和运行-appimage) 中的说明。
- `deb` 只能用于 Linux 目标系统，且需要在运行环境的 PATH 路径中包含 `dpkg-deb`。
  在 Debian/Ubuntu 系统中，可以通过 `sudo apt install dpkg-deb` 进行安装。
- `nsis` 只能用于 Windows 目标系统，且需要在运行环境的 PATH 路径中包含 `makensis`。
  在 Debian/Ubuntu 系统中，可以通过 `sudo apt install nsis` 进行安装。
  在 Windows 系统中，可以从 [Nullsoft Scriptable Install System](https://nsis.sourceforge.io/Main_Page) 下载该软件。
- 那些与指定格式和目标不兼容的组合将被跳过，只会生成有效的组合。
  例如，`muon pack --type nsis` 选项只会生成适用于 Windows 系统的 NSIS 脚本，而不会生成适用于 Linux 系统的版本。
- CLI 选项可以像 `--icon`、`--windows-icon`、`--linux-desktop-id` 等选项一样进行指定，具体参数可以在 `muon build` 中看到。
  `packageName`、`version`、`description`、`author` 这些参数可以使用 `package.json` 作为默认值，也可以通过 CLI 选项进行覆盖设置。
- `muon pack` 此外，`--package-version` 所指定的值也会被用作 Windows 资源版本的 `package.json.version` 备用方案。
  例如，在版本号从 [screw-up](https://github.com/kekyo/screw-up/) 开始的情况下，想要应用与 Git 相关的版本信息，可以像 `npx muon pack --package-version "$(screw-up format -e '{version}')"` 这样的格式来指定。

---

## 补充说明：muon 架构

通过以上的讲解，相信大家已经理解了实现 muon 应用程序的基本步骤。
阅读本文的读者可能也接触过 Electron，因此在这里我会简要说明两者在内部结构上的差异。

决定性的区别在于，开发者所编写的应用程序代码的起点，以及管理 UI 生命周期的层次结构。

- Electron 继承了 [Chromium 的多进程模型](https://www.electronjs.org/docs/latest/tutorial/process-model) 的功能。
  开发者所准备的入口点会在 Node.js 环境的 main process 中运行，在那里会创建 `BrowserWindow` 文件，然后将页面加载到 Chromium 的 renderer process 中。
  页面内的 JavaScript 通常通过 preload 脚本与 IPC API 进行交互，从而实现与主进程的连接。
- 在桌面版的 muon 中，muon-core 进程负责初始化 CEF 模块。
  CEF 的浏览器进程负责管理应用程序的生命周期、窗口以及 muon 插件的相关运行时逻辑。开发者所编写的应用程序的主要处理单元，就是那些被加载到 CEF 渲染进程中的页面内容。
  muon 插件中的函数会以异步 API 的形式被发布到页面上，这些 API 是通过 CEF IPC 机制进行通信的。
- 在桌面环境中，可以单独运行 [Node.js 服务](./services.md) 这个进程。从页面中调用服务所提供的相关方法。

Electron:

```mermaid
flowchart LR
  Main["Main process<br/>Node.js + Electron APIs"]
  Renderer["Chromium renderer process(es)<br/>Page JavaScript"]
  Main -->|"Create BrowserWindow<br/>and load pages"| Renderer
  Main <-->|"IPC, usually exposed through preload"| Renderer
```

muon（Linux・Windows）

```mermaid
flowchart LR
  subgraph Browser["CEF browser process"]
    Core["muon core<br/>C++ / CEF"]
    Runtime["muon plugin runtime"]
    Core --- Runtime
  end
  subgraph Renderers["CEF renderer process(es)"]
    Page["Application page<br/>JavaScript"]
  end
  Core -->|"Create window and load page"| Page
  Page <-->|"CEF IPC / asynchronous facades"| Runtime
```

对于开发者来说，muon 应用的主要入口点就是已加载的页面，因此可以使用与常见的 Vite 或 React Web 应用程序相同的开发方法来进行开发。
在内部处理过程中，诸如配置设置、白名单管理、插件运行时等初始化操作会在窗口创建之前完成。不过，开发者并不需要将这些操作实现为用于主流程的 JavaScript 代码。
通过本页面上的示例，即使没有开发网页应用程序的经验，也能开始开发 muon 应用程序。

这并不意味着所有处理流程都必须通过页面中的 JavaScript 来实现。
例如，数据的获取和保存可以委托给远程 Web API、[服务](./services.md) 或外部程序、[muon 插件](./muon-plugin-develop.md) 来处理。

- 请考虑是将该功能实现为云服务的一部分，还是作为托管在虚拟机器上的 Web API 来提供。
- 在桌面版的 Node.js 服务中，可以使用 Node.js 的标准模块以及 npm 包。
- 使用 [`muon.executor` 插件](./muon-built-in-plugin-reference.md) 可以调用外部程序来进行处理。
- 如果希望将原生操作系统功能与某些功能紧密结合，那么还可以实现 muon 插件。
