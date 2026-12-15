# 配置本地资源

muon 的一个特色功能就是其本地资源功能。
在桌面版中，会通过 `asset://` 来访问本地资源。而在安卓版中，则通过 `https://main.asset.muon.invalid/` 来加载已包含在 APK 中的资源文件。 [安卓系统的资源设置](./android.md#配置与-muon-api)

如果使用的是 muon 的 Vite 插件，那么就不必太关心这方面的细节了。不过，最好还是了解一下 muon 应用程序是如何展示页面的。
在桌面版中，根据启动方式的不同，资源的引用位置也会发生变化。

1. `npm run dev` 在运行时，muon 会从 Vite 的开发服务器上读取相关内容。`http://localhost:5173/index.html`
2. 在 `npx muon run` 中运行 muon 应用程序后，muon 可以直接将 `dist/` 中的内容作为 `asset://main/` 进行引用。最终，`asset://main/index.html` 就会被引用到。
3. 如果运行了在 `npm run build` 中生成的 muon 应用程序（如 `dist-muon/linux-amd64/` 等），那么资源文件群可以直接作为 `asset://main/` 进行引用。最终，`asset://main/index.html` 会被作为引用对象。此时，资源文件群并不是从 `dist/` 中获取，而是从打包后的 `assets.zip` 中获取。

第一种方式方便利用 Vite 的 HMR 进行调试。只有通过 Vite 启动开发环境时，URL 的源才是 Vite 服务器（`http://localhost:5173/`）。第二种和第三种方式接近应用发布后的状态，URL 的源是 `asset://main/`。

因此，在实现 muon 应用程序时，需要注意 URL 来源的变化。
例如，如果编写了这样的代码：始终将当前 URL 视为来自 `http://localhost:5173/` 的地址，那么当 muon 应用程序被构建时，就会引发错误行为。
对于那些经常使用 Vite 的开发人员来说，部署后 URL 地址发生变化的情况其实是很常见的，因此他们可能不会觉得有什么不妥。
