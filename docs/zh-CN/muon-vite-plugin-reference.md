# muon Vite 插件参考

在 Android 系统中，需要指定 `build.targets: ['android']`。在 simple 模式下使用 `pluginAccess: false`，而在 validate 模式下则需设置允许导入的模块和函数。关于 `build.android` 与虚拟模块之间的对应关系，请参考 [构建和分发 Android 应用](./android.md) 的说明。以下关于开发服务器和 CEF 的描述适用于桌面版。

muon Vite 插件的 `options` 参数可省略。省略时，开发启动和发行构建均采用默认行为。

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({  // muon Vite 插件的选项设置
      build: {
        targets: ['linux-amd64', 'windows-amd64'],
        outputRoot: 'release',
        appName: 'my-app',
      },
    }),
  ],
});
```

## root 键

| 键 | 类型 | 默认值 | 概述 |
| :--------------- | :-------------------- | :-------------------------- | :------------------------------------------------------------------- |
| `muonPath` | `string` | 随附的 muon 运行时 | 这是用于启动开发过程中 muon-core 运行时目录的路径。 |
| `cefPath` | `string` | 自动获取 muon-builder 的相关信息 | 用于启动开发的 CEF 目录，或者 CEF 归档的根目录。 |
| `stagePath` | `string` | `".muon/<public-target>"` | 这是用于放置 muon 运行时文件的目录，以便启动开发过程。 |
| `enableDebugger` | `boolean` | `true` | 在启动开发时，会启用 CDP、`F12` 键对应的 muon 模式、DevTools 功能，以及 `Ctrl+F12` 键对应的回收站功能。 |
| `allowInsecureLocalhost` | `boolean` | 先 `muon.json`，再 `false` | 在启动开发过程时，可以覆盖默认设置，使得系统能够忽略由 localhost 导致的无效 HTTPS 证书错误。 |
| `exitWithServer` | `boolean` | `true` | 是否会在 muon-core 结束或启动失败时同时关闭 Vite 开发服务器。 |
| `dev` | `object` | `{}` | 这只是适用于 Vite 开发过程中启动的 muon 进程的覆盖设置。 |
| `pluginAccess` | `false \| object` | `muon.json` 中的 `plugin` 设置 | 关于插件 API 的显示方式，以及虚拟模块导入的覆盖设置。 |
| `build` | `boolean \| object` | `true` | `vite build` 是否之后需要生成分发目录，或者生成目录时的相关选项。 |

- `muonPath`、`cefPath`、`stagePath`、`open`、`enableDebugger`、`allowInsecureLocalhost`、`exitWithServer` 都会对 `vite dev` 产生影响。
  `muon run` 会读取 `muonPath`、`cefPath`、`stagePath`、`enableDebugger`、`allowInsecureLocalhost` 以及 `build.configPath` 的值；而 `open` 和 `exitWithServer` 则被忽略。
  `vite build` 在这种情况下，这些用于启动开发的选项将被忽略。
- `build: false` 在省略了 `--assets` 的情况下，`muon run` 的 Vite-backed 启动方式会引发错误。
  如果明确指定了 `--assets`，则不会使用 Vite-backed 启动方式，而是继续按照传统方式来启动指定的资源。
- 当为 `muonPath`、 `cefPath`、 `stagePath` 指定了相对路径时，这些路径将会被视为从 Vite 项目根目录开始的相对路径来进行处理。
- 如果省略了 `muonPath`，则将使用已安装中的 muon 软件包中所包含的 `runtime/<public-target>`。
- 如果省略了 `cefPath` 部分，那么 muon-builder 将会根据 `muonPath` 中的运行时信息，下载并缓存已经经过测试的 CEF 工件。
- 当在桌面应用程序中定义 Node.js 服务时，`vite dev` 会与 CEF 一起，为该服务准备所需的 Node.js 运行时环境。
- 如果省略了 `stagePath`，那么将会使用位于 Vite 项目根目录下的 `.muon/<public-target>`。
- 启用 `enableDebugger` 后，开发环境的覆盖设置会开启 CDP。此时可按 `F12` 打开 muon DevTools，按 `Ctrl+F12` 重启 muon。
  要在发行构建中启用 muon DevTools，请配置 `muon.json` 中的 `cdp` 或 `browser.keybind`，而非 Vite 插件参数。
- 如果指定了 `allowInsecureLocalhost`，那么该值将被写入到开发用配置文件的 `network.localAccess.allowInsecureLocalhost` 中，而该配置文件会在项目中的 `muon.json` 之后被加载。
  在 `vite dev` 中，优先级排序的顺序是：先考虑明确的 Vite 插件选项，然后是 `muon.json`、`false`。
  `muon run` 在这种情况下，`--allow-insecure-localhost` 会优先于 Vite 插件选项被处理。
  `vite build` 会忽略 Vite 插件选项，在分发版本中则会使用从 `muon.json` 中嵌入的值。
- 如果省略了 `exitWithServer` 或者将其替换为 `true`，那么当 muon-core 正常终止时，Vite 开发服务器也会随之关闭。
  在 muon 的回收重启过程中，Vite 开发服务器并不会关闭。
- 如果 muon-core 的启动失败，或者出现除终止码 88 之外的其他非零终止情况，或者因信号导致程序终止，那么 Vite 的日志中会显示终止原因。如果程序能够成功启动，那么还会显示执行的路径，以及标准输出和标准错误的内容。可存储的调试信息总大小限制为 64 KiB。
  根据预定安排，Vite 也会随之终止，而 CLI 的终止代码将变为 1。如果已经设置了非零的终止代码，那么将继续保留该值。
- 在 `exitWithServer: false` 的情况下，也会显示异常终止的诊断信息。不过，Vite 会继续运行，CLI 的终止代码则不会发生变化。
  如果从 Vite 侧停止，那么 muon 也会随之停止，会被视为一次正常的停止操作。

## dev 键

`dev.config` 会将应用程序 `config` 的值传递给在 `vite dev` 中启动的 muon 进程。
这些数值会被写入到在项目 `muon.json` 之后加载的开发相关配置文件中。
因此，相同的密钥会被覆盖在项目设置中，而其他密钥则会被添加进来。

```ts
import { defineConfig } from "vite";
import muon from "muon-ui/vite";

export default defineConfig({
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
      },
    },
  },
  plugins: [
    muon({
      dev: {
        config: {
          apiBaseUrl: "/api",
        },
      },
    }),
  ],
});
```

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com"
  }
}
```

应用程序代码会获取在 `muon.environments.getConfigValues()` 中选择的数值。
`dev.config` 在 `vite build`、`muon run`、分发文件以及安装后的软件包中会被忽略。在这些启动形式中，通常会使用常规的 `muon.json` 值。
`dev.config` 中的所有值都是字符串格式，可以通过 renderer 代码进行引用。因此，请不要包含任何敏感信息。

## 仅启动 Vite 服务器

如果不需要启动 muon，而只需要运行普通的 Vite 开发服务器，那么可以将 `--no-muon` 指定为表示 Vite 参数末尾的位置，即 `--` 之后的位置。

```console
vite dev -- --no-muon
```

诸如端口之类的 Vite 选项应优先于 `--` 进行指定。而位于 `--` 之后的参数则不会被视作 Vite 选项。

```console
vite dev --port 3000 -- --no-muon
```

`--no-muon` 只会禁用 `vite dev` 中的开发相关运行时配置以及 muon 的启动功能，其优先级高于 `muon({ open: true })`。不过，“virtual module”、监控设置、muon 相关配置等 “muon Vite 插件” 的其他功能仍然保持有效状态，`.gitignore` 中的 muon 输出项也会得到更新。这一过程不会影响到 `vite build` 的功能运行。

当 `package.json` 中的脚本与 `"dev": "vite dev"` 中的脚本相匹配时，通过 npm 可以将参数也传递给 Vite，因此执行结果如下

```console
npm run dev -- -- --no-muon
```

如果只启动 Vite 服务器，可以创建一个脚本，该脚本的参数列表的末尾可以包含 script 这一项。

```json
{
  "scripts": {
    "dev:vite": "vite dev --"
  }
}
```

```console
npm run dev:vite -- --no-muon
```

## pluginAccess 键

`pluginAccess` 与 `muon.json` 中的 `plugin` 设置格式相同，是用于从 Vite 侧部分覆盖原有设置的配置。
如果省略了某个选项，则直接使用 `muon.json` 中的 `plugin` 设置；而 `plugin.mode` 选项在被省略的情况下，将被视为 `"validate"`。
在 `validate` 模式下，不会公开 `window.muon`，而是会导入被允许的虚拟模块并调用相应的函数。导入过程的检查在构建时完成，而原生代码则会检查相关的能力以及允许使用的函数。不过，同一页面内从其他代码获取能力后进行的调用仍然会被阻止。
Android 也可以使用 validate 模式。外部插件需要各 ABI 对应的库和元数据。Android 对页面条件和支持的函数有特定限制。 [安卓系统设置](./android.md#在-validate-模式下导入)

```ts
muon({
  pluginAccess: {
    mode: "validate",
    pages: ["asset://main/**"],
    plugins: [
      {
        name: "internal",
        imports: [
          {
            sources: ["src/native/**"],
            allow: ["muon.executor.spawn"],
          },
          {
            packages: ["@example/trusted-muon-helper"],
            allow: ["muon.executor.spawn"],
          },
        ],
      },
    ],
  },
});
```

| 键 | 类型 | 默认值 | 概述 |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `mode` | `"validate" \| "simple"` | `plugin.mode` | 关于插件命名空间以及函数的显示方式。 |
| `pages` | `readonly string[]` | `plugin.pages` | 这是一组可以从中引用插件名称空间以及各类函数的 URL 列表。 |
| `plugins` | `readonly object[]` | `plugin.plugins` | 这些是需要生效的插件列表，以及允许导入的组件列表。 |
| `plugins[].name` | `string` | 无 | 是需要进行激活的插件名称。 |
| `plugins[].allow` | `readonly string[]` | 无 | `simple` 在“模式”下公开的函数路径允许列表。 |
| `plugins[].imports` | `readonly object[]` | 无 | 在 `validate` 模式下按导入方指定的 capability import 允许列表。 |
| `plugins[].imports[].sources` | `readonly string[]` | 无 | 这是从 Vite 项目根目录开始的相对导入路径。 |
| `plugins[].imports[].packages` | `readonly string[]` | 无 | 这是属于导入者所关联的 NPM 包名的完全匹配列表。 |
| `plugins[].imports[].allow` | `readonly string[]` | 无 | 这就是允许该 importer 使用的插件函数路径“glob”。 |

- 各项参数的设置与 `muon.json` 中的 `plugin` 相同。对于未定义的值，将会使用 `muon.json` 中的相应参数作为默认值。

## build 键

当指定了 `build` 中的 `false` 时，系统将仅执行 Vite 的常规构建过程，而不会生成 muon 分发所需的目录。
在这种状态下，`muon build` 和 `muon pack` 也会产生错误，因此无法进行分发版本的构建过程。
在 `build` 处指定某个对象后，就可以在 `vite build` 之后的 muon 分发过程中传递额外的选项。
将 `build` 设为 `true` 或省略该选项，效果均等同于指定 `{}`。

当定义 Node.js 服务时，`muon build` 和 `muon pack` 分别包含了服务的代码以及运行时所需的依赖包。分发用的启动脚本会在启动时确保所使用的 Node.js 版本符合各个服务的版本要求。 [服务的设置/配置](./services.md)

| 键 | 类型 | 默认值 | 概述 |
| :----------------- | :------------------ | :----------------------------- | :------------------------------------------------------------------------------ |
| `targets` | `readonly string[]` | 全桌面目标群体 | 这些是作为构建目标的公开目标 ID 列表。 |
| `allTargets` | `boolean` | `targets` 在省略时，相当于 `true` | 指的是已安装的软件包是否能够构建所有相关的桌面目标版本。 |
| `appName` | `string` | `package.json` 中的 `name` | 这是应用程序启动器的文件名。 |
| `appId` | `string` | `package.json` 中的 `name` | 这是运行时应用程序标识符的 base ID。在 Windows 目标系统中，会嵌入 `<appId>.<arch>` 作为参数。 |
| `outputRoot` | `string` | `"."` | 这是一个用于创建类似 `dist-muon/linux-amd64/` 这样的按目标分类划分的输出目录的父目录。 |
| `configPath` | `string` | 自动探索 | 这些文件是用来嵌入到运行时和启动程序中的 muon 配置文件。 |
| `iconPath` | `string` | `muon.json` 或者选择默认的 muon 图标 | 这是用于作为静态图标使用的 PNG 文件。 |
| `distributionFiles` | `readonly string[]` | `package.json` 中的 `files` | 这是需要追加复制到相应目录下的文件列表。 |
| `windowsResource` | `object` | `windows.resource` | 这些就是需要嵌入到 Windows 启动程序以及 NSIS 安装/卸载程序中的资源元数据。 |
| `windowsCodeSigning` | `object \| false` | `windows.codeSigning` | 这是一个用于执行 Windows 可执行文件的外接代码签名命令。 |
| `linuxDesktop` | `object` | `linux.desktop` | 这是用于 Linux 桌面入口以及图标元数据的内容。 |
| `packageDirectory` | `string` | 已安装的 muon 软件包 | 这是包含 `runtime/` 和 `native/` 的 muon 软件包目录。 |

- 如果同时省略了 `targets` 和 `allTargets`，那么已经安装好的 muon 软件将会生成所有相应的桌面目标版本。
  当 `allTargets` 为 `true` 时，其优先级高于 `targets`。
  在 `targets` 中，可以指定 `linux-amd64`、`linux-armhf`、`linux-arm64`、`windows-i686`、`windows-amd64`、`android` 中的任意一项。
- 如果省略了 `appName` 部分，那么将会从 `package.json` 中的 `name` 部分进行生成。
  如果不存在 `name`，则使用 `muon-app`。
  带有 scope 的包名中，会去掉 scope 这个部分，只保留剩余的部分作为包名。而那些不能作为引导程序名称使用的字符，则会被标记为 `-`。
  在 Windows 目标系统中，会自动添加 `.exe` 这个参数。
- 即使省略了 `appId`，仍然可以从 `package.json` 中的 `name` 生成 base ID。
  `@scope/name` 变成了 `scope.name`，而其余无法使用的字符则被规范化为 `-`。
  在 Linux 目标系统中，生成的值会被直接作为 `launcher.appId` 存储在 `muon-core` 中，并嵌入到启动脚本中。
  在 Windows 目标系统中，将 `<appId>.amd64` 嵌入到 `windows-amd64` 中，将 `<appId>.i686` 嵌入到 `windows-i686` 中。
- 如果为 `outputRoot` 和 `configPath` 指定了相对路径，那么这些路径将会以 Vite 项目根目录为基准来解析。
  如果省略了 `configPath`，则会从 Vite 项目根目录开始，依次搜索 `muon.json5`、`muon.jsonc` 和 `muon.json` 这些目录。
  如果不存在配置文件的话，将会将其视为 `{}` 所对应的内容。
- `iconPath` 作为从 Vite 项目根目录指向的相对路径来被处理。
  `windowsResource.iconPath` 和 `linuxDesktop.iconPath` 都是仅适用于各自目标对象的覆盖选项。
- 如果省略了 `distributionFiles`，那么将使用 `package.json` 中的 `files` 作为候选列表。
  如果指定了此选项，那么 `files` 就会优先于 `package.json` 来处理。而空数组则会被视为没有附加文件的数组。
  候选路径仅接受相对路径，绝对路径则无法使用。
  通常，只有文件会被复制，复制的目标位置是目标分发目录下的 `basename`。
  目录、glob、以及 npm 的隐式包含/排除规则不会被展开。
  会排除解析为 `asset.sourcePath` 的路径下的内容、`node_modules`、`.git` 以及输出发行目录下的内容。
  如果有多个条目被复制到同一个 `basename` 中，将会出现错误。
- 通过 Vite 插件构建桌面版时，Vite 的 `build.outDir` 将被用作资源路径，而 ZIP 文件中的资源则会带有 `main/` 前缀。
  因此，构建完成后，这些资产可以通过 `asset://main/` 进行引用。
- `windowsResource` 会接收与 `muon.json` 的 `windows.resource` 相同的密钥，其优先级与 CLI 中的 `--windows-*` 选项相同。
- `windowsCodeSigning` 会接收与 `muon.json` 的 `windows.codeSigning` 相同的密钥；当指定 `false` 时，会使 `muon.json` 的签名设置失效。
- `linuxDesktop` 会接收与 `muon.json` 的 `linux.desktop` 相同的密钥，其优先级与 CLI 中的 `--linux-*` 选项相同。

> 注释：`packageDirectory` 是用于测试或包验证的参数。
> 关于解释的部分，我们就不详细说明了。

## 生成 AppImage

在 `vite build` 中，会生成一个用于分发的目录。如果生成的是适用于 Linux 系统的单执行文件 AppImage，那么请在项目的根目录下执行以下命令。

```bash
npx muon pack --type appimage --target linux-amd64
```

`muon pack` 会读取 `vite.config.*` 中的 muon 配置信息，并负责从 Vite 构建过程开始，直到生成 AppImage 文件的整个过程。无需事先进行 `vite build` 操作。分发格式可以通过 CLI 的 `--type` 选项来指定。而 Vite 插件并没有提供用于指定分发格式的 `type` 或 `pack` 选项。

如果要将脚本注册到 npm 中，请向 `package.json` 的 `scripts` 添加以下项目。

```json
{
  "scripts": {
    "pack:appimage": "muon pack --type appimage --target linux-amd64"
  }
}
```

可以在 `npm run pack:appimage` 中执行此操作。关于输出路径、针对 ARM 系统的特殊要求以及所需的工具，请参考 [创建和运行 AppImage](./muon-cli-advanced-topics.md#创建和运行-appimage) 文档。
