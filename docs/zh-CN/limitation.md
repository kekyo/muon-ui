# 限制

## Windows 长路径

Windows 版的 `muon.fs` 能够以常规方式处理超过传统 `MAX_PATH` 长度（包括终止字符，总计 260 个字符）的本地路径。对于较长的路径，无需管理员权限、修改 `LongPathsEnabled` 设置或重新启动系统。对于通过 builder 进行获取、部署和复制操作的情况，也采用相同的策略。路径长度以 UTF-16 编码单位来计算。例如，大多数日语字符占用 1 个编码单位，而大多数表情符号则占用 2 个编码单位。

在这种应对方式下，仍然存在以下布局上的限制。

| 对象 | 使用条件 |
| --- | --- |
| 执行 CEF 的运行时环境、配置文件以及临时目录。 | 请使用较短的常规路径。同时，还需要有足够的空间来添加内部文件名称。能够访问较长的数据路径，并不能保证可以同样从同一个位置启动 CEF 程序。 |
| `browser.profilePath` | 如果解决后的路径长度超过 260，或者路径以 `\\?\` 开头，则系统将拒绝启动该程序。系统不会自动将保存位置改为其他位置。 |
| 启动器的运行时间、`muon.executor` 中的 `cwd`、Node.js 服务的项目 | 用作 Windows 工作目录的路径，应指定为长度不超过 260 个 UTF-16 字符的字符串。如果需要在服务中使用深层嵌套的模块，则可以通过短项目路径来引用这些模块。 |
| NSIS 与快捷方式 | 安装路径的长度应包含随文件一起提供的名称。请参考 [关于安装位置的说明](./package-install-location-advanced-topics.md) 中的说明。 |
| 自动启动 | 包含引用符的 Run 键的注册命令总长度必须控制在 260 以内。 |

CEF 的布局条件由保留在参考 Chromium 中的 [执行位置的固定长度处理](https://github.com/chromium/chromium/blob/147.0.7727.138/base/base_paths_win.cc) 和 [临时目录等的处理](https://github.com/chromium/chromium/blob/147.0.7727.138/base/files/file_util_win.cc) 来决定。关于工作目录与进程启动的关系，请参考 [Windows 的系统规范](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory)；而自动启动的最大数量则取决于 [Run 注册表项规范](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys) 的规定。

在文件系统中，每个路径元素的长度以及整个路径的最大长度都是有规定的。muon 不会通过压缩文件名的方式来继续处理文件。以 `\\?\` 开头的扩展长度表示方式，其解析规则也有所不同，因此请不要将文件 I/O 相关的表示方式一概应用于 CEF 设置、shell 命令、URI 以及外部进程的参数中。 [Windows 的路径长度与解析规则](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

## Wayland 和 Vulkan

目前的 CEF (`147.0.14+g76d2442`)在 Linux+Wayland 环境下并未完全支持与 Vulkan 的联合使用。通常来说，这种组合会导致一些问题。因此，在 muon 中，当 Linux 显示后端被判定为使用 Wayland 时，CEF 相关的 Vulkan 功能会被自动禁用。
例如，当检测到 `XDG_SESSION_TYPE=wayland`、`WAYLAND_DISPLAY` 或 `--ozone-platform=wayland` 时，就属于这种情况。
另一方面，如果像 `--ozone-platform=x11` 这样的配置中明确提到了 X11 后端，那么就不会执行这种无效化处理。

此外，在那些没有明确指定 GL/ANGLE 后端环境的 Wayland 环境中，为了避免使用 Vulkan 提供的 ANGLE 功能，CEF 会调整其使用 ANGLE 的 OpenGL 后端。

## 虚拟模块导入过滤

请注意，muon 插件中的虚拟模块导入过滤功能并不能完全排除供应链攻击的风险。
在执行过程中，如果需要向 muon 代码发起请求，可以使用 Vite 生成的随机能力标识符来过滤函数调用。
这个 ID 是一个难以被猜测的值。但是，如果通过动态分析已加载的 bundle 文件，或者在同一页面上执行了恶意代码来识别该 ID 的话，那么就有可能突破过滤机制。

另一方面，页面 URL 的过滤功能（在 `validate` 模式下为自动过滤，在 `simple` 模式下为手动过滤）能够彻底阻止 JavaScript 对 muon 对象本身的访问。
因此，请务必注意不要暴露那些不必要的插件函数。

## Android WebView 后端

关于如何使用 CLI 创建 APK 以及验证相关环境的详细信息，请参考 [构建和分发 Android 应用](./android.md) 文档。Android 应用程序可以包含 [QuickJS 服务](services.md) 组件。不过，FCM 目前尚未被支持。

Android 中的 WebView 后端并不使用 muon 来全面拦截 WebView 通常使用的网络通信。在 CEF 版本中，`network.allow`、`network.authorizedOrigin`、`network.localAccess` 这些参数可以保留到共同的 `muon.json` 中。不过在 Android 系统中，这些参数不会作为允许或拒绝 WebView 通信的条件来应用；而是在进行明确设置时才会产生警告。

在 Android 系统中，Manifest 文件中的 `INTERNET` 字段会根据设备类型和 API 级别来设定本地网络的权限。而 Network Security Config 则作为对应用程序的整体限制而发挥作用，其限制范围比 muon 更为严格。此外，诸如 CORS 和 CSP 等 Web 平台相关的限制也会像往常一样被应用。 在已授予了 `INTERNET` 权限的环境中，即使没有为 muon 设置接收方的允许列表，也可以从 WebView 发起外部通信。请相信这一点即可。

muon 插件 RPC 仅接受来自可信 HTTPS 资源所在主机的主机端发起的请求。来自外部主机、外部 iframe 以及同一资源域内的 iframe 发起的 RPC 请求将被拒绝。不过，无法保证能够将所有请求都隔离到同一资源域内的 iframe 中，从而确保能够访问父页面的对象。 无法按来源文件分别验证同一页面内的 JavaScript。在 simple 模式下可以调用公开的 API，在 validate 模式下可以调用已获取的有效 capability 所授权的函数。请结合使用 CSP 和依赖管理。 [WebMessageListener 提供的来源信息](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener)

在 validate 模式下，`sources`・`packages` 用于检测通过 Vite 进行的直接导入。在原生代码中，会检查能力标识符和允许的函数。`plugin.pages` 可以省略；空数组、`asset://main/**`、`https://main.asset.muon.invalid/**` 则会被拒绝。空数组会导致桥接中断。由于 origin 规则并不包含对完整 URL 的过滤功能，因此无法与 CEF 的页面 URL 模式完全兼容。 [WebViewCompat 的注入规则](https://developer.android.com/reference/androidx/webkit/WebViewCompat)

公开的 APK 资源地址被固定为 `https://main.asset.muon.invalid`。这个地址由 muon 负责本地处理，不会将不存在的资源发送到外部网络。对于多个资源地址或自定义地址的更改，公开构建版本并不支持。有关过去的配置方案及验证过程的详细信息，请参考 [网络过滤器验证记录](../../filter-limitation.md)。

目前的 Android 版 `muon.fs` 仅能够处理 Android 操作系统允许使用的实际文件系统路径。直接指定 `content://` URI 的方式与 `muon.fs.dialogs` 组件不兼容。`muon.launcher` 和 `muon.executor` 也不会被公开。外部原生插件可以结合在 APK 中一起使用，并且可以在 simple 模式和 validate 模式下使用。不过，这些插件在安装后无法从 APK 外部进行额外添加或配置。 [外部插件设置](./android.md#预编译原生插件)

## 在 Linux 上启用 CEF 沙箱的限制

在常规的 muon 发行物中，CEF 沙箱功能是被禁用的。如果采用 setuid 方式，请使用 `muon pack --type deb --linux-sandbox=setuid` 生成的 deb 包通过 APT 进行安装。这种方式需要将程序安装在系统目录下，并且还需要一个由 root 用户拥有的沙箱辅助程序。 [CEF 沙箱环境的 Linux 配置](https://chromiumembedded.github.io/cef/sandbox_setup.html#linux)

AppImage 和 tar.gz 格式不支持 setuid 机制，因此在打包过程中会拒绝上述设置。AppImage 在启动时无法获取管理员权限，也无法更改宿主机的沙箱设置。
