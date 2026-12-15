# muon

使用 Web 技术开发原生应用的跨平台框架

![muon](./images/muon-120.png)

[![Project Status: WIP – Initial development is in progress, but there has not yet been a stable, usable release suitable for the public.](https://www.repostatus.org/badges/latest/wip.svg)](https://www.repostatus.org/#wip)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/muon-ui.svg)](https://www.npmjs.com/package/muon-ui)

---

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · 简体中文

> 本文由[日语原文](./README_ja.md)机器翻译而成，可能存在错误。欢迎提交拉取请求进行更正。

## 什么是 muon？

你是否也想过，把一款界面陈旧的原生应用改造成现代应用？
替换整个应用相当复杂，一直让我们很头疼。

原因多种多样，很难找到一种能轻松解决所有问题的方法。
即便如此，大家还是希望尽量降低改造成本。

muon（/ˈmjuːɒn/）是一个跨平台的图形界面应用框架，在 Linux 和 Windows 上使用 CEF（Chromium Embedded Framework），在 Android 上使用 WebView。
你可能已经听说过 [Electron](https://www.electronjs.org/) 等同类项目。

大体上，muon 和它们的定位相同。
借助 muon，可以按开发 Web 应用的方式实现本地运行的图形界面应用。

这样，你就可以使用 React、Vue 等成熟且广泛使用的 Web 界面框架来开发原生应用。

![vscode](./images/vscode.png)

那么，muon 和已有的框架有什么区别？

muon 专注于本地图形界面应用的开发。
桌面版通过允许列表限制对外部 Web 资源的访问。

你也许会觉得，既然用了 CEF，却不能随意访问世界各地的网站，实在有些可惜。
但我们认为，正是这种不受限制的访问，让现有方案变得复杂而难用。

> 在 Android 上，WebView 对外通信时遵循 Android 权限和应用的网络安全配置。 [Android 版的限制](./docs/zh-CN/limitation.md#android-webview-后端)

muon 还内置了完全异步的插件系统，方便应用调用原生库。
插件功能需要预先配置才能使用，应用无需使用的功能不会对外开放。

WebGL、WebGPU、WebAssembly、Web Workers 和本地存储等功能都可以像在 CEF 或 WebView 中一样使用。
桌面版可以打开 DevTools，还支持 CDP（Chrome DevTools Protocol）。你可以用 VS Code 调试，也可以连接 Playwright 操作应用。
在 Chromium 或 Chrome 中打开 `chrome://inspect/` 还可以远程使用 DevTools。

这种设计消除了将 GTK、Qt、Windows 等原生应用迁移到 Web 时的一大障碍，让你能利用 Web 技术生态开发现代化的本地图形界面应用。

我们还尽量精简了开发步骤，让你更容易上手 muon。
对于采用最简配置的桌面应用，只需安装一个 npm 包，再往配置文件中添加一行代码，就能运行第一个 muon 应用。

应用可以部署到 Linux、Windows 和 Android。

![android](./images/get-started-android.png)

> Android 构建功能仍处于实验阶段，我们正在继续完善。

Linux 版可以生成 deb 软件包、AppImage 或 tar 归档文件。Windows 版可以生成基于 NSIS（Nullsoft Scriptable Install System）的安装程序或 ZIP 文件。

### 主要特性

- 桌面版可以通过允许列表限制对外部 Web 资源的访问。
- 安装 npm 包即可把 Web 应用项目改造成原生图形界面应用，无需复杂的配置或修改。
- Linux 和 Windows 版使用 CEF 渲染，Android 版使用 WebView。
- 提供 Vite 插件。开发桌面版时，可以使用 Vite 的模块热替换（HMR）实时更新预览。
- 支持生成 Linux（deb、AppImage）和 Windows（NSIS）软件包，也可以制作便携版应用。
- 支持构建 Android 应用（实验性功能）。
- 桌面版可以打开 DevTools，也可以通过 CDP 远程调试。
- 内置插件系统，可通过允许列表限制可用的插件功能。
- 可通过独立 SDK 开发 C/C++ 插件，并以预编译 npm 包的形式分发和使用。
- 内置插件可以访问本地文件。桌面版还支持打开文件选择对话框、启动子进程、移动窗口以及调整窗口大小。

### 环境要求

- 支持的架构
  - Linux: amd64, armhf, arm64
  - Windows: i686, amd64
  - Android: arm64-v8a, x86_64
- 构建环境
  - Node.js 20 或更高版本
  - Vite 5 或更高版本

---

## 快速上手 muon

本节介绍 Linux 和 Windows 上的操作步骤。
如需准备 Android SDK 和 JDK、配置 Vite、生成 APK 并签名，请参阅[构建和分发 Android 应用](./docs/zh-CN/android.md)。

下面来创建第一个 muon 应用。
像平常一样，使用 [Vite 模板](https://vite.dev/guide/) 创建“my-muon-app”项目。

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

示例选择了 React 和 TypeScript。你也可以选用其他模板，但请务必启用 TypeScript。
接着安装依赖并启动开发服务器。

```bash
cd my-muon-app
npm install
npm run dev
```

Vite 开发服务器启动后，点击显示的链接即可在浏览器中查看页面。

现在为项目安装 muon。

```bash
npm install -D muon-ui
```

npm 包不包含 CEF 二进制文件。muon 会在需要时从官方 CDN 下载。

要使用 Vite 构建 muon 应用，请在 `vite.config.ts` 中添加 muon 插件。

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

准备工作已完成。现在启动 muon。

```bash
npm run dev
```

这时应该能看到 muon 窗口，里面显示的是 Vite 模板项目的页面。

![Get started](./images/get-started.png)

如果点击“Explore Vite”之类的按钮，新窗口会显示下面这个可能让你有些失望的页面。

![Forbidden](./images/forbidden.png)

这正说明 muon 的网络访问过滤器生效了。允许列表阻止了对其他网站内容的访问。

按 `F12` 可以打开 muon DevTools。

![muon DevTools](./images/devtools.png)

CDP（Chrome DevTools Protocol）也已启用。你可以用 Playwright 操作应用，或在 VS Code 中调试。详情请参阅 DevTools 章节。

打包 muon 应用只需运行以下命令。

```bash
npx muon pack
```

Linux 和 Windows 的发行文件会生成在 `artifacts/` 下。对于 Linux，每种 CPU 架构只需分发一个 AppImage 文件。制作方法和运行环境要求请参阅 [muon CLI](./docs/zh-CN/muon-cli-advanced-topics.md#创建和运行-appimage)。

---

## 文档

如需深入了解 muon，请参阅以下文档。

### 用户指南

- [开始使用 muon](./docs/zh-CN/getting-started.md)
- [构建和分发 Android 应用](./docs/zh-CN/android.md)
- [下载和更新 CEF](./docs/zh-CN/cef-download-and-update.md)
- [muon DevTools](./docs/zh-CN/muon-devtools.md)
- [配置本地资源](./docs/zh-CN/local-assets.md)
- [使用 muon 插件](./docs/zh-CN/muon-plugins.md)
- [后台服务](./docs/zh-CN/services.md)
- [使用 QuickJS 创建笔记服务](./docs/zh-CN/quickjs-service-tutorial.md)
- [本地 HTTP 和 WebSocket 服务器](./docs/zh-CN/local-server.md)
- [访问外部网络](./docs/zh-CN/external-network.md)

### 进阶主题

- [muon CLI](./docs/zh-CN/muon-cli-advanced-topics.md)
- [软件包安装位置](./docs/zh-CN/package-install-location-advanced-topics.md)
- [CEF 版本与 CEF API 版本](./docs/zh-CN/cef-version-and-cef-api-version-advanced-topics.md)
- [CEF 二进制文件更新详解](./docs/zh-CN/cef-binary-update-details-advanced-topics.md)
- [窗口间通信的限制](./docs/zh-CN/window-communication-limitations-advanced-topics.md)
- [本地资源权限](./docs/zh-CN/local-asset-permissions-advanced-topics.md)
- [打包本地资源](./docs/zh-CN/local-asset-packing-advanced-topics.md)
- [基于来源的访问权限](./docs/zh-CN/origin-based-permissions-advanced-topics.md)

### 参考手册

- [muon.json 参考](./docs/zh-CN/muon-json-reference.md)
- [muon Vite 插件参考](./docs/zh-CN/muon-vite-plugin-reference.md)
- [muon 内置插件参考](./docs/zh-CN/muon-built-in-plugin-reference.md)

### 实现 muon 插件

- [开发 muon 插件](./docs/zh-CN/muon-plugin-develop.md)
- [使用独立 SDK 开发外部插件并通过 npm 分发](./docs/zh-CN/muon-plugin-sdk.md)

### 其他

- [从源码构建 muon-ui](./docs/zh-CN/muon-ui-self-build-advanced-topic.md)
- [限制](./docs/zh-CN/limitation.md)

---

## 许可证

本项目采用 MIT 许可证。
