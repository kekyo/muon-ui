# muon-plugin-sdk

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · 简体中文

借助此 SDK，可以为 Linux 和 Windows 上使用 CEF 的 muon-ui 应用以及 Android 应用开发 C/C++ 原生插件和服务。SDK 还提供 QuickJS 服务的 TypeScript API。无需下载 muon-ui 的源码或搭建其构建环境，即可使用公共头文件和各目标平台的链接库。

运行 `npx muon-plugin init native/worker --kind service --name worker` 生成服务模板。要定义 TypeScript 服务，请使用 `muon-plugin-sdk/services` 中的 `defineService()`。有关获取和释放引用、自动启动、与页面通信以及从 QuickJS 调用原生代码的说明，请参阅[服务指南](https://github.com/kekyo/muon-ui/blob/main/docs/zh-CN/services.md)。

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

默认使用 C++20、cardio、Make 和 pkg-config。使用 `--language c` 选择 C99，使用 `--build-system cmake` 选择自定义 CMake 模板。现有的构建系统也可以使用 SDK 的环境和产物格式。

`doctor` 会检查所需工具、NDK、目标平台的库及 SDK 文件，列出缺少的项目并说明安装方法。使用预编译插件的应用无需安装插件开发 SDK 或原生编译器。

请参阅[开发、安装和 npm 分发指南](https://github.com/kekyo/muon-ui/blob/main/docs/zh-CN/muon-plugin-sdk.md)和[独立示例](examples/README_zh-CN.md)。SDK 与 muon-ui 应使用同一发行版本。支持的目标平台包括 Linux（amd64、armhf、arm64）、Windows（i686、amd64）和 Android（arm64-v8a、x86_64）。
