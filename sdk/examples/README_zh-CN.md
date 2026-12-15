# 独立插件和应用示例

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · 简体中文

可以将此目录复制到 muon-ui 仓库外使用。在 `application` 下运行 `npm install`，再用 `npx muon-plugin doctor --target linux-amd64` 检查环境是否满足要求。要试用尚未发布的 SDK 和 muon-ui，请通过 `npm install -D /path/to/muon-plugin-sdk.tgz /path/to/muon-ui.tgz` 指定这两个包的 tgz 文件。

| 目录            | 示例说明                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| `local`         | 使用标准 Make 和 pkg-config 构建的应用专用 C++20 插件，采用 cardio。                                      |
| `vendor-plugin` | 使用 CMake 引入其他目录中的库的 C99 插件。                                                                |
| `vendor-source` | 模拟外部依赖的小型独立 C 库示例，不依赖 muon 或 SDK。                                                     |
| `application`   | 将上述两个插件作为本地源码引用的 Vite 应用。点击按钮即可调用这两个插件。                                  |
| `npm-package`   | 用于通过 npm 发布 `local` 构建产物的 package.json。                                                       |
| `services`      | 包括 C99 回显服务、QuickJS 回显、事件和原生插件调用服务、Node.js 文件读写服务，以及 TypeScript 类型声明。 |

请结合[服务指南](https://github.com/kekyo/muon-ui/blob/main/docs/zh-CN/services.md)使用服务示例。将 `native-echo.c` 复制到用 `init --kind service --language c` 生成的 `service.c`，覆盖原文件，并将 TypeScript 文件指定为服务的 `entry`。使用 `quickjs-native.ts` 需要通过常规的 `init --name counter` 创建并构建插件，还要授予调用 `muon.counter.increment` 的权限。

`node-files.ts` 是面向 CEF 的 Node.js 服务。将它和 `node-greeting.txt` 一起复制到含有 `package.json` 的服务项目中，设置 `runtime: "node"`、`project` 和 `entry`。服务使用资源文件的内容响应 `greet`，并在异步关闭时将最后一个名字保存到服务专用的数据区。

在 `application` 下运行 `npm run dev` 启动开发用应用。构建 Linux 版用 `npm run build`，Windows 版用 `npx muon build --target windows-amd64`，Android 版用 `npx muon build --target android`。请事先准备好相应平台的应用开发环境。

使用实际的第三方库或子模块时，请根据外部项目调整 `vendor-plugin/muon-plugin.build.json` 中的 `VENDOR_SOURCE_DIR` 和 CMake 的链接目标。保留外部源码不变，将对接代码放在 `vendor-plugin` 中。构建产物应输出到 SDK 指定的目录。

要试用 npm 分发方式，请在 `application` 下运行以下命令。打包前请为每个所需的目标平台分别执行构建命令。

```bash
npx muon-plugin build ../local/muon-plugin.build.json --target linux-amd64 --out ../npm-package
npx muon-plugin verify ../npm-package/muon-plugin.json --target linux-amd64
cd ../npm-package
npm pack
```

用 `npm install` 将这个 tgz 文件安装到应用中，再把 counter 的引用改为 `"native": { "package": "muon-example-counter" }`，即可试用预编译的 npm 包。也可以用相同的方法打包 `vendor_counter`。如果应用的所有插件都来自预编译包，就可以从开发依赖中移除 SDK。

有关分发依赖的 .so/.dll 文件和公共类型、设置访问权限以及配置自定义构建的说明，请参阅[指南](https://github.com/kekyo/muon-ui/blob/main/docs/zh-CN/muon-plugin-sdk.md)。
