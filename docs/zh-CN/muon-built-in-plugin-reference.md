# muon 内置插件参考

在本章中，为了便于理解插件名称空间以及函数路径的表示方式，我们采用了 `window.muon.*` 这种格式来标注 API 接口。
这同时也是在 `plugin.mode: "simple"` 处实际被公开的对象层次结构。
在默认的 `validate` 模式下，可以通过相应的虚拟模块导入并使用相关函数。

Android WebView 的后端接口只会公开本章中提到的部分桌面 API 功能。关于在 Android 平台上可用的函数以及各平台特有的行为，请参考 [Android WebView 后端的限制](./limitation.md#android-webview-后端) 和 [安卓指南](./android.md#配置与-muon-api)。那些不会被公开使用的函数，是不会被替换成“no-op”实现的。

例如，`window.muon.executor.spawn` 可以通过 `plugin.plugins[].imports` 或 Vite 的 `pluginAccess.plugins[].imports` 来授权使用 `muon.executor.spawn`。之后，就可以从 `muon:executor` 中导入 `spawn` 功能了。

```ts
import { spawn } from "muon:executor";
```

## CEF 版的 HTTP 和 WebSocket 服务器

`window.muon.server.createServer(options)` 将创建一个属于原始创建页面的回环服务器。在 validate 模式下进行导入时，需要使用的源是 `muon:server`，而所需的权限则包括 `muon.server.createServer`。对于 HTTP 请求，采用 Fetch 方式处理；而对于 WebSocket 请求，则通过连接处理器来处理。用户可以指定任意类型的 Bearer 认证方式，该机制也可以用于 MCP 的公开访问。不过，该机制并不支持 Android 平台。 [启动流程、认证机制、生命周期管理以及 MCP 之间的协作关系](./local-server.md)

## 通知和 Android 特有功能

在 Android、Windows 和 Linux 系统中，本地通知的操作可以通过 `muon.notifications` 进行。对于 Android 系统，系统栏、通知权限与频道设置，以及操作系统设置页面都可以在 `muon.android` 中找到。而 CEF 版本则不会提供 `muon.android` 功能。

| simple 模式下的命名空间 | 处于 validate 模式的导入源 | 用途 |
| --- | --- | --- |
| `window.muon.notifications` | `muon:notifications` | 通知的发布、撤销以及相关操作事件 |
| `window.muon.android.systemBars` | `muon:android.systemBars` | 系统栏和安全区域 |
| `window.muon.android.notifications` | `muon:android.notifications` | Android 通知权限与渠道 |
| `window.muon.android.settings` | `muon:android.settings` | 与应用程序相关的操作系统设置界面 |

仅那些在 `notifications.enabled: true` 环境中构建的应用程序才会被包含进通知 API 中。同时，还需要获得相关函数的授权。在 validate 模式下，例如可以将 `muon.notifications.post` 指定为 `imports[].allow`。而对于那些会禁用通知功能的构建过程，则还需要删除与通知功能相关的函数导入语句以及相关授权设置。 [通知的构建设置](./muon-json-reference.md#notifications-键)

### 通用通知 API

| 函数 | 返回值 | 行为 |
| --- | --- | --- |
| `post(options)` | `Promise<void>` | 在同一个应用程序内，指定 `id` 来进行投稿或更新操作。 |
| `cancel(id)` | `Promise<void>` | 取消指定的通知。即使是不存在的 ID 也能成功执行。 |
| `getCapabilities()` | `Promise<MuonNotificationCapabilities>` | 获取环境所对应的功能及其背后的原因。 |
| `getStatus(category?)` | `Promise<MuonNotificationStatus>` | 现在可以获取是否允许发布内容的信息。 |
| `watchEvents(listener)` | `Promise<MuonNotificationWatcher>` | 在此页面上，您可以订阅新收到的操作指南。 |
| `getPendingEvents()` | `Promise<readonly MuonNotificationEvent[]>` | 按时间顺序获取那些尚未被接收的事件。仅获取这些事件并不会导致它们被删除。 |
| `acknowledgeEvent(eventId)` | `Promise<void>` | 确认已接收所有处理完毕的事件，并从未接收事件的列表中删除这些事件。 |

在 `post()` 中，必填项包括字符串中的 `id`、`title` 和 `body`。`category` 是一个用于标识用途的标识符，如果省略的话，可以使用 `notifications.defaultCategory`。在 Android 系统中，该字段会与已注册频道进行关联。而在 CEF 中，可以指定任意的用途分类，因此无需为 Android 版本设置专门的频道配置。

```ts
import { getCapabilities, post } from "muon:notifications";

const capabilities = await getCapabilities();
await post({
  id: "order-42",
  title: "Order ready",
  body: "Your order is ready to collect.",
  category: "orders",
  data: { orderId: 42 },
  ...(capabilities.actions.state === "supported"
    ? { actions: [{ id: "view", title: "View order" }] }
    : {}),
});
```

`id` 和 `category` 的最大数量分别为 128 个，`title` 的最大数量为 1024 个，`body` 的最大数量为 4096 个 UTF-16 编码单位。`body` 可以是空字符串。`data` 可以传入用 JSON 格式表示的值。上限是 UTF-8 编码下 16 KiB 的容量，深度为 64 个单位。当某些字段被省略时，对应的事件数据存储在 `null` 中。无法保存函数或循环引用之类的结构。 `actions` 最多可设置 3 个条目；每个 `id` 和 `title` 则可以是不超过 128 个字符的字符串。操作 ID 在通知中不能重复。

`post()` 不会隐式申请权限。如果检测到通知已禁用、在 Android 上指定了未注册的类别，或指定了不支持的额外按钮等，Promise 会被拒绝。成功仅表示已向操作系统提交发布请求，不保证横幅会显示或用户会看到通知。操作系统的通知抑制与保留策略仍然适用。 [安卓系统的通知权限设置](https://developer.android.com/develop/ui/views/notifications/notification-permission) [Linux 通知规范](https://specifications.freedesktop.org/notification/latest/)

`getCapabilities()` 中的各项内容分别对应于 `{ state, reason }`。`state` 可以是 `supported`、`unsupported` 或 `unknown` 中的任何一个；而无需进一步说明的 `reason` 则对应 `null`。

| 项目 | 确认功能 |
| --- | --- |
| `interaction` | 将通知操作发送给正在运行的应用程序 |
| `launch` | 已结束的应用程序的启动与操作处理 |
| `persistence` | 在常规流程结束后，会保留相关通知信息。 |
| `actions` | 命名后添加按钮 |
| `appStatus` | 获取整个应用程序的投稿权限信息 |
| `categoryStatus` | 根据用途进行分类的 OS 设置获取方式 |

功能上的支持与当前是否允许发布是分开考虑的。`getStatus()` 会返回 `app` 和 `category`，而关于是否允许发布的 `state` 则取决于 `enabled`、`disabled` 和 `unknown`。 当省略某些参数时，`category` 就会替代 `null`。默认情况下，不会主动查询默认分类。如果指定了分类信息，那么也会返回相应的 `id`。在 Linux 系统中，无法获取整体或按类别划分的统计数据；而在 Windows 系统中，则无法获取按类别划分的统计数据，有时会显示为 `unknown`。请不要将 `unknown` 视为允许的值。

### 通知事件与接收确认

该事件编号为 `{ eventId, id, type, actionId, data }`。对于常规的通知操作，会返回操作 ID`type: "activate"` 和 `actionId: null`；而对于添加新内容的操作，则会返回操作 ID`type: "action"`。此外，操作 ID`"default"` 也可以与常规点击操作区分开来。`data` 则代表操作执行时帖子所包含的值。

在开始订阅后，请阅读未接收的订单列表，并使用 `eventId` 来去除重复项。即使回调函数正常完成，系统也不会自动进行接收确认。在应用程序处理完所有事务后，会调用 `acknowledgeEvent(eventId)`。如果应用程序在处理和确认接收之间终止，则订单将再次被发送。因此，对于不能避免重复执行的操作，比如订单确认等，就需要使用保存好的 `eventId` 来进行应用程序层面的重复处理机制。

`watchEvents()` 不会重新发送现有的事件通知，只会通知新的操作信息。监听器会按照订阅的顺序被依次调用。可以通过返回值中的 `close()` 来取消订阅，同时页面关闭也能使订阅失效。即使取消了订阅，仍然会保留通知以及未接收到的事件信息。有时同一事件可能会发送到多个页面，而接收确认则会对整个应用程序生效。已经启动的回调函数不会被取消。

保存名额是有上限的。未处理的投稿和未接收的事件总共只有 256 个名额，当名额用尽后，系统会拒绝新的投稿请求。未处理的投稿在投稿后 30 天内仍然有效，而未接收的事件则在接收后 30 天内失效。仅因为操作系统或用户取消了通知，并不会释放这些名额，因此，不再需要的账户请通过 `cancel()` 进行取消操作。对于同一账户的更新操作，未处理的旧投稿会被视为无效，而已接收的事件则会被保留下来。 对于旧帖子的延迟操作，不会产生新的事件。

在 Linux 系统中，在更新过程中可能会出现新旧通知同时显示的情况。向操作系统发送通知与在本地保存数据并非同一个原子操作。在 Android 的 APK 更新过程中，操作系统可能会删除现有的通知，因此不会进行自动重新发送通知。对于保持相同应用标识和数据的更新操作，可以获取已保存但尚未被处理的事件信息。而卸载或数据清除则不会包含在更新过程中。 [更改 Android 的软件包信息，并删除相关通知](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

关于 CEF 的启动条件以及更新、删除的操作流程，请参考 [分发时注册通知](./package-install-location-advanced-topics.md#分发时注册通知) 中的说明。

### Android 系统栏和安全区域

| 函数 | 返回值 | 行为 |
| --- | --- | --- |
| `configure(options)` | `Promise<void>` | 需要指定上下栏的显示方式、图标颜色以及内容的布局。 |
| `getState()` | `Promise<MuonAndroidSystemBarsState>` | 获取要求值 `requested` 以及操作系统报告的值 `actual` |
| `getInsets()` | `Promise<MuonAndroidSystemBarsInsets>` | 等待初始界面信息的显示，然后获取当前的空白区域。 |
| `watchInsets(listener)` | `Promise<MuonAndroidInsetsWatcher>` | 订阅关于首次会议及之后所有会议时间的变动信息。可以在 `close()` 处取消订阅。 |

`configure()` 属于部分更新操作。在 `statusBar` 和 `navigationBar` 这两个位置上分别指定了 `visible` 和 `icons: "light" | "dark"` 的值，而省略的值则会被保留不变。`contentLayout` 的值则可以是 `safe-area` 或 `edge-to-edge`。不符合要求的项或无效的值将被拒绝，整个规则仅对部分内容适用。在 API 24 和 25 中，无法指定导航栏中的深色图标。

`requested` 是应用程序所要求的数值，不会因为用户通过滑动操作而发生的临时显示情况而改变。`actual` 则是 Android 的公开 API 所报告的数值。在初始化之前，各个栏的 `visible` 和 `icons` 都会等于 `null`。这里所呈现的数值并非屏幕上的实际绘制情况，而是用于描述临时显示状态是否为“不可见”的情况。在 API 29 之前，该数值还包含了基于 AndroidX 中的 Insets 信息所得到的近似值。 [WindowInsets.isVisible](https://developer.android.com/reference/android/view/WindowInsets#isVisible(int)) [Android 的 InsetsController](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/InsetsController.java)

`browser.enterFullscreen()` 会使上下部分不可见，而 `exitFullscreen()` 则会将上下部分显示出来。这两种操作都不会改变图标的颜色或布局方式。`configure()` 的完成意味着该请求已经生效，但并不意味着操作系统动画的结束。

“Insets”表示距离屏幕边缘的距离，分别用 CSS 像素来表示 `top`、`right`、`bottom`、`left`。`systemBars` 表示当前显示的滚动条区域，`displayCutout` 表示有缺口的区域，如窗口的边界等，`systemGestures` 表示用于手势识别的区域，`ime` 则表示软件键盘的位置。 `safeArea` 表示的是各个区间的最大值。键盘输入区和手势操作区域不会自动合并计算。

在 `safe-area` 模式下，原生端会确保安全区域的预留空间，而 Web 端所需的额外空白空间 `contentSafeArea` 则会被设置为 0。在 `edge-to-edge` 模式下，这些元素会被放置在网页的边缘位置。CSS 变量 `--muon-safe-area-top`、`--muon-safe-area-right`、`--muon-safe-area-bottom`、`--muon-safe-area-left` 与 `contentSafeArea` 兼容，这些变量会在旋转或缩放操作时得到更新。 在 Android 版本中，请不要使用 CSS 的 `env(safe-area-inset-*)` 标签来添加与这个变量相同的间距值。

```css
.app-controls {
  padding: var(--muon-safe-area-top, 0px)
    var(--muon-safe-area-right, 0px)
    var(--muon-safe-area-bottom, 0px)
    var(--muon-safe-area-left, 0px);
}
```

关于启动时的布局和栏位设置，请参考 [安卓指南](./android.md#系统栏和安全区域) 文档。

### Android 通知权限与渠道

| 函数 | 行为 |
| --- | --- |
| `getCapabilities()` | 获取 Android 系统上 `channels` 功能的支持情况 |
| `ensureChannel(options)` | 注册频道后，会返回保存在操作系统中的设置信息。 |
| `getChannel(id)` | 返回当前的频道设置。如果尚未注册，则显示 `null` |

查询和请求通知权限的功能分别通过 `muon.permissions.getState("notifications")` 和 `muon.permissions.request("notifications")` 进行。在 API 版本低于 33 的情况下，这两个功能的返回值均为 `"not-required"`。如果操作系统设置了禁止通知的功能，那么就需要检查 `muon.notifications.getStatus()` 中的 `app.state` 来确定是否可以发送通知。 [安卓系统的通知权限设置](https://developer.android.com/develop/ui/views/notifications/notification-permission)

该频道可以在 API 26 及以上版本中使用。注册时，需要指定 `id`、`name`、`importance: "min" | "low" | "default" | "high"`，而 `description` 则可以省略。对于已存在的频道，其用户设置不会被覆盖。返回值为 `{ id, name, description, importance, enabled }`，而无效的重要度则表示为 `none`。在 API 24 和 25 版本中，频道操作会被拒绝，只有那些在构建过程中明确指定的用途分类下的内容才能被发布。 [Android 频道规格说明](https://developer.android.com/develop/ui/views/notifications/channels)

### Android 系统设置界面

`isAvailable(target)` 返回的是该屏幕本身是否可以使用的信息。`open(target, options?)` 如果从前面的 Activity 打开该屏幕，则返回 `{ requestedTarget, target, fallbackUsed }` 的值。这不是一个用于修改设置的 API。请在恢复后重新获取权限或状态信息。

`target` 可指定为 `"app-details"`、`"notifications"` 或 `{ type: "notification-channel", channelId }`。频道页面要求 API 26 或更高版本和已注册的 ID。没有专用通知页面时，只有显式指定 `{ fallback: "app-details" }` 才会转到应用信息页。API 24 和 25 不支持专用通知页面。若 Activity 不可用或找不到目标页面，Promise 会被拒绝。 [安卓系统设置界面中的操作选项](https://developer.android.com/reference/android/provider/Settings)

## muon.services 命名空间

`window.muon.services` 可以操作已注册在 `muon.json` 中的服务。在 `validate` 模式下，可以通过 `muon:services` 进行导入操作。使用此功能需要获得 `muon.services.*` 等相关的许可。

| 函数 | 返回值 | 说明 |
| --- | --- | --- |
| `acquire(id)` | `Promise<MuonServiceHandle>` | 等待程序启动后，获取该页面所拥有的所有引用信息。 |
| `getState(id)` | `Promise<MuonServiceState>` | 无需增加参考项，即可获取设置和执行状态的信息。 |
| `watchState(id, listener)` | `Promise<MuonServiceWatcher>` | 无需增加参考项，只需持续监控状态即可。将在 `close()` 处结束监控过程。 |
| `setAutostart(id, enabled)` | `Promise<void>` | 保存用户的设置，并更改主机的永久引用方式。其他页面的引用则保持不变。 |

手柄分别拥有 `call(method, args, options?)`、`subscribe(event, listener)`、`release()` 这些属性。每次获取时，它们都会成为独立的引用对象；在页面被销毁时，这些引用对象也会被回收。关于参数的类型、回调函数的生命周期、事件处理机制以及关闭后的行为，请参考 [服务指南](services.md) 部分的描述。

## muon.browser 命名空间

`window.muon.browser` 可以操作当前处于状态的 muon 浏览器窗口以及页面显示内容。

| 函数 | 参数 | 返回值 | 说明 |
| :-------------------- | :------------------ | :-------------- | :--------------------------------------------------------------- |
| `reload()` | 无 | `Promise<void>` | 当前页面将重新加载。 |
| `hardReload()` | 无 | `Promise<void>` | 忽略当前现金余额的情况，重新加载当前页面。 |
| `toggleFullscreen()` | 无 | `Promise<void>` | 请切换至全屏模式。 |
| `enterFullscreen()` | 无 | `Promise<void>` | 请设置为全屏模式。 |
| `exitFullscreen()` | 无 | `Promise<void>` | 解除全屏模式。 |
| `zoomIn()` | 无 | `Promise<void>` | 将页面的缩放级别调高。 |
| `zoomOut()` | 无 | `Promise<void>` | 将页面的缩放级别降低。 |
| `resetZoom()` | 无 | `Promise<void>` | 将页面的缩放级别恢复至初始值。 |
| `show()` | 无 | `Promise<void>` | 将显示当前窗口的内容。 |
| `hide()` | 无 | `Promise<void>` | 现在将当前窗口设置为不可见状态。 |
| `focus()` | 无 | `Promise<void>` | 现在将焦点停留在当前窗口上。 |
| `blur()` | 无 | `Promise<void>` | 现在，将当前窗口的焦点移开。 |
| `minimize()` | 无 | `Promise<void>` | 现在将当前窗口最小化。 |
| `maximize()` | 无 | `Promise<void>` | 现在将当前窗口最大化。 |
| `restore()` | 无 | `Promise<void>` | 将已最小化或最大化的窗口恢复到正常状态。 |
| `getWindowBounds()` | 无 | `Promise<MuonWindowBounds>` | 现在获取当前顶级窗口区域的信息。 |
| `setWindowBounds(bounds)` | `bounds: MuonWindowBounds` | `Promise<void>` | 请更改当前顶级窗口的显示区域。 |
| `setContextMenuItems(items, handler?)` | `items: MuonBrowserContextMenuItem[]`, `handler?: (command) => void` | `Promise<void>` | 请注册这些自定义项，以便将它们添加到原生上下文菜单中。 |
| `clearContextMenuItems()` | 无 | `Promise<void>` | 解除已注册的自定义上下文菜单项。 |
| `createTray(options, handler?)` | `options: MuonBrowserTrayOptions`, `handler?: (event) => void` | `Promise<string>` | 将创建由浏览器所拥有的系统托盘项。 |
| `setTrayMenu(id, items, handler?)` | `id: string`, `items: MuonBrowserTrayMenuItem[]`, `handler?: (event) => void` | `Promise<void>` | 它会替换系统托盘项目中的菜单和事件处理程序。 |
| `setTrayIcon(id, iconPath)` | `id: string`, `iconPath: string` | `Promise<void>` | 将会替换系统托盘项目中的 PNG 图标。 |
| `setTrayTooltip(id, tooltip)` | `id: string`, `tooltip: string \| null` | `Promise<void>` | 设置或取消系统托盘项中的工具提示。 |
| `removeTray(id)` | `id: string` | `Promise<void>` | 将“系统托盘”项删除。 |
| `setTitleBarVisibility(visible)` | `visible: boolean` | `Promise<void>` | 可以切换标题栏的显示/不显示状态。 |
| `setTitleBarIcon(path)` | `path: string \| null` | `Promise<void>` | 现在可以设置或取消当前窗口标题栏的图标。 |
| `close()` | 无 | `Promise<void>` | 现在将当前窗口关闭。 |
| `shutdown(exitCode?)` | `exitCode?: number` | `Promise<void>` | 将包括服务在内的整个应用程序关闭。如果省略了 `exitCode`，则变为 `0`。 |
| `recycle()` | 无 | `Promise<void>` | muon 进程已结束，如果启动程序支持自动重启功能，那么系统将会自动重新启动该进程。 |

- `reload()`、`hardReload()`、`close()`、`shutdown()`、`recycle()` 这些操作会伴随页面上下文的销毁以及进程的终止，因此，在能够检测到返回的 Promise 之前，JavaScript 端的执行环境可能会终止。
- `recycle()` 函数只会在这些启动进程能够处理回收结束信号的情况下自动重新启动，比如 `muon-launcher` 或 `muon run` 等进程。`shutdown(88)` 被拒绝，因为它是一个用于回收操作的终止代码。
- `close()` 会中断目标窗口所拥有的模态文件对话框的操作，然后关闭该窗口。
- `getWindowBounds()` 和 `setWindowBounds()` 的边界并不指向浏览器的显示区域，而是指包含 muon 自定义标题栏以及原生框架的顶级窗口区域。
  坐标和尺寸的单位与 CEF Views 中的 DIP 屏幕坐标相同。
  `setWindowBounds()` 中，`x`、`y`、`width`、`height` 需要指定 32 位有符号整数范围的安全整数值；而 `width` 和 `height` 则必须大于等于 1。
  在 Wayland 系统中，顶级窗口的布局是由复合器来管理的，因此关于位置或大小的请求可能会被忽略或进行调整。
  如果需要进行精确的位置控制，建议使用 X11 后端（例如：`--ozone-platform=x11`）。
- `setContextMenuItems()` 每个浏览器窗口都会保留一个注册信息，当再次调用该功能时，会替换之前的注册信息。
  主框架导航功能、浏览器关闭，以及通过 `clearContextMenuItems()` 进行的注册操作都将被取消。
  通常，项目可以指定为 `id`、`label`、`enabled`、`placement`、`when`，而分隔符则应该指定为 `type: "separator"`。
  `placement` 可以是 `"start"`、`"afterEdit"`、`"end"` 中的任何一个；如果省略的话，则使用 `"end"`。
  在 `when` 中，可以指定 `editable`、`selection`、`link`、`image`、`canCopy`、`canPaste` 这些布尔条件。
  `id` 不能包含空字符、控制字符，也不能以 `muon.` 或 `standard.` 开头。
- `createTray()` 会以浏览器窗口为单位保存托盘项，在主框架导航界面、浏览器关闭时，或者通过 `removeTray()` 删除这些项。
  在实时模式下，每个浏览器窗口最多可以创建 16 个托盘项，整个进程总共最多可以创建 64 个托盘项。如果创建数量超过这个上限，系统会拒绝该请求，直到分配足够的原生资源为止。
  如果省略 `options.id` 这个参数，那么 muon 将会被用作唯一的标识符来返回。
  `id` 不能包含空字符、控制字符，也不能以 `muon.` 或 `standard.` 开头。
  菜单项包括常规项目、`type: "separator"`、`type: "checkbox"`、`type: "radio"` 等。
- `setTitleBarVisibility()` 可以切换 muon 自定义标题栏的显示/隐藏状态。
  在 Linux X11 环境下，原生标题栏允许我们设置是否显示窗口管理器中的原生装饰效果。
  这个提示依赖于窗口管理器，在无法使用相应窗口管理器的情况下，该提示可能不会被显示。
- `setTitleBarIcon()` 通过接收图标形式的资源路径，`null` 可以解除当前窗口标题栏图标的显示。
  在 `path` 中，需要指定类似 `"asset://main/icons/app.png"` 这样的 `asset://main/`URL，或者类似 `"icons/app.png"` 这样的从 `main` 开始的相对资源路径。
  PNG 文件的编码数据大小不得超过 1 MiB，宽度与高度均不超过 256 像素，总像素数也不得超过 65,536。这些限制同样适用于由 `createTray()` 和 `setTrayIcon()` 定义的 PNG 格式文件。
  `"muon"` 标题栏中可以指定浏览器能够显示的图片格式，如 SVG 等。
  使用 `"native"` 标题栏时，指定 PNG 以外的格式会导致 Promise 被拒绝。

```js
await window.muon.browser.zoomIn();
await window.muon.browser.resetZoom();
const bounds = await window.muon.browser.getWindowBounds();
await window.muon.browser.setWindowBounds({
  ...bounds,
  width: 960,
  height: 640,
});
await window.muon.browser.setContextMenuItems(
  [
    {
      id: "app.searchSelection",
      label: "Search Selection",
      placement: "afterEdit",
      when: { selection: true },
    },
    { type: "separator", placement: "end" },
  ],
  (command) => {
    console.log(command.id, command.selectionText);
  },
);
const trayId = await window.muon.browser.createTray(
  {
    id: "main",
    icon: "icons/app.png",
    tooltip: "Ready",
    menu: [
      { id: "open", label: "Open" },
      { type: "separator" },
      { id: "quit", label: "Quit" },
    ],
  },
  async (event) => {
    if (event.type === "activate" || event.id === "open") {
      await window.muon.browser.show();
      return;
    }
    if (event.type === "menu" && event.id === "quit") {
      await window.muon.browser.shutdown(0);
    }
  },
);
await window.muon.browser.setTrayTooltip(trayId, "Running");
await window.muon.browser.setTitleBarVisibility(false);
await window.muon.browser.setTitleBarIcon("icons/app.png");
await window.muon.browser.shutdown(0);
await window.muon.browser.recycle();
```

## muon.launcher 命名空间

`window.muon.launcher` 负责处理在下次 `muon-launcher` 启动时使用的运行时目录更新设置。
这些设置会被保存在 runtime 目录下的 `muon-launcher.ini` 文件中，因此不会影响到当前正在运行的 CEF 或 Node.js 服务。

| 函数 | 参数 | 返回值 | 说明 |
| :---------------------- | :----------------------------------------------------------------------------- | :------------------------------- | :------------------------------------------------------------------- |
| `getSettings()` | 无 | `Promise<MuonLauncherSettings>` | 现在返回有效的启动器配置信息。 |
| `setSettings(settings)` | `MuonLauncherSettingsPatch` | `Promise<void>` | 它会保存下次启动时使用的 CEF 版本策略以及运行时目录的更新间隔。指定了 `null` 的项则会被删除，无需进行显式配置。 |
| `triggerUpdate()` | 无 | `Promise<void>` | 在下次启动 `muon-launcher` 时，系统会尝试更新相关 CEF 和 Node.js 的目录信息。 |

```js
await window.muon.launcher.setSettings({
  cefVersionPolicy: "compat-latest",
  catalogRefreshIntervalSeconds: 604800,
});
await window.muon.launcher.triggerUpdate();
```

- `cefVersionPolicy` 和 `cefExactVersion` 是专为 CEF 设计的。Node.js 的版本是在构建过程中从启动器中获取的 Node 运行环境要求中确定的，该 API 并不包含针对 Node.js 版本的配置选项。
- `catalogRefreshIntervalSeconds` 和 `triggerUpdate()` 会在下一次运行时准备阶段时被应用到相关的目录中。Node.js 目录仅适用于那些需要运行 Node.js 的应用程序。
- 目录的更新以及运行时环境的替换操作不会在运行过程中进行。当前的 CEF 以及所有 Node.js 服务都将保持正常运行，这些更改将在下次启动 launcher 时才会被应用。

## muon.environments 命名空间

`window.muon.environments` 负责处理 muon 进程的环境信息，以及用户在会话开始时是否显示 UI 界面的设置。服务的自动启动则由 `muon.services.setAutostart()` 来管理。如果某个服务处于自动启动状态，即使关闭了 UI 的自动显示功能，系统的启动注册仍然会被保留。

| 函数 | 参数 | 返回值 | 说明 |
| :---------------------- | :----------------- | :-------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `getVariables()` | 无 | `Promise<Record<string, string>>` | 返回当前进程环境中的变量值。 |
| `getConfigValues()` | 无 | `Promise<Record<string, string>>` | 返回顶级应用程序 `config` 的实际值。 |
| `getCommandLine()` | 无 | `Promise<string[]>` | 返回在 muon 启动时记录下来的命令行参数。如果有的话，还会包含 `argv[0]` 内容。 |
| `getProcessId()` | 无 | `Promise<number>` | 返回原生 muon 过程的 ID。 |
| `getRuntimeInfo()` | 无 | `Promise<MuonRuntimeInfo>` | 返回当前后端所对应的运行时信息。 |
| `getAutostart()` | 无 | `Promise<boolean \| undefined>` | 返回在用户会话开始时自动显示 UI 的设置。如果无法判断，则返回 `undefined`。 |
| `setAutostart(enabled)` | `enabled: boolean` | `Promise<void>` | 可以启用或禁用界面的自动显示功能。服务의 자동 시작 설정则不会发生变化。 |

- `getRuntimeInfo()` 会返回在 `backend` 处分叉的类型。
  在 `backend === "cef"` 的情况下，会返回传统的 muon-core 构建信息、相关的 CEF 信息以及正在执行的 CEF 信息。`muonCore` 中包含 `version`、`gitCommitHash`、`buildDate`、`gitCommitDate` 等元素，而日期则采用 ISO 8601 格式表示。
  当值为 `backend === "android-webview"` 时，会返回 Android 操作系统版本、API 级别、ABI、应用程序 ID/版本，以及 WebView 提供者的包名/版本等信息。不存在名为 CEF 的固有 field。
- 在 Android 的 WebView 后端中，用于展示 environment 函数的参数分别是 `getVariables()`、`getConfigValues()`、`getProcessId()`、`getRuntimeInfo()`。而 `getCommandLine()`、`getAutostart()`、`setAutostart()` 则不会被公开显示。
- 由于 Android 能够重新生成应用进程，因此请不要使用进程 ID 或运行时信息作为安装 ID 或持久性会话 ID。
- `getAutostart()` 和 `setAutostart()` 会根据启动时的启动源，使用相应的平台后端。
  在 POSIX 桌面环境中，会使用 XDG 自动启动功能；而在 Windows 系统中，则会使用当前用户的运行注册表项来进行启动操作。

在 Windows 上，注册的自动启动命令连同引号在内不能超过 260 个 UTF-16 代码单元。Windows 使用 UTF-16 表示字符串，其中大多数日文字符占 1 个代码单元，许多表情符号占 2 个。超过上限时，`setAutostart(true)` 会以 `Windows Run command is too long` 拒绝请求，不会创建自动启动项。 [Run 注册表项的限制](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys)

```js
const variables = await window.muon.environments.getVariables();
const config = await window.muon.environments.getConfigValues();
const processId = await window.muon.environments.getProcessId();
const runtimeInfo = await window.muon.environments.getRuntimeInfo();

if (runtimeInfo.backend === "android-webview") {
  console.log(runtimeInfo.apiLevel, runtimeInfo.webViewVersion);
} else {
  const commandLine = await window.muon.environments.getCommandLine();
  const autostart = await window.muon.environments.getAutostart();
  console.log(runtimeInfo.muonCore.version, runtimeInfo.cefRuntime.version);
  console.log(commandLine);
  if (autostart !== true) {
    await window.muon.environments.setAutostart(true);
  }
}
```

`validate` 在模式下，允许在导入语句中使用 `muon.environments.getConfigValues`，从而使用 `muon:environments` 虚拟模块

```ts
import { getConfigValues } from "muon:environments";

const config = await getConfigValues();
const baseUrl = config.apiBaseUrl;
```

## muon.executor 命名空间

`window.muon.executor` 包含了用于执行 muon 外部功能的相关功能。
例如，可以启动子进程，或者调用动态库中指定的函数。

这些功能非常强大，而且没有受到 muon 或 CEF 安全接口层的保护。
可以执行任何路径下的可执行文件，也可以无限制地运行任何动态库中的原生代码。

使用这些功能时需要格外小心。如果不需要这些功能的话，请避免将其添加到 `muon.json` 的白名单中。

| 函数 | 参数 | 返回值 | 说明 |
| :------------------ | :---------------------------------- | :----------------------------- | :----------------------------------------- |
| `spawn(options)` | `options: MuonExecutorSpawnOptions` | `Promise<MuonExecutorProcess>` | 启动子进程，并返回控制手柄的状态。 |
| `loadLibrary(path)` | `path: string` | `Promise<MuonAdhocLibrary>` | 读取 `.so` / `.dll` 的内容，并返回用于临时 FFI 的接口。 |

### 运行子进程

`MuonExecutorSpawnOptions`:

| 属性 | 类型 | 说明 |
| :--------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `command` | `string` | 执行文件的路径，或者从 `PATH` 中解析出的执行文件名称。这是必填项，不能使用空字符串或 NUL 字符。 |
| `args` | `readonly string[]` | 这些是命令行参数。不会进行 shell 解释，每个元素都会直接被传递给子进程。 |
| `cwd` | `string` | 这是子进程的工作目录。 |
| `env` | `Record<string, string>` | 这是环境变量的值覆盖后的结果。该值会与当前进程的环境变量合并。该键不能包含空字符串、`=` 以及 NUL 字符。 |
| `daemon` | `boolean` | 指定是否以守护进程的形式启动该程序。如果省略此选项，则默认为 `false`。 |
| `onStdout` | `(chunk: Uint8Array) => void` | 依次接收标准输出的数据块。如果指定了此选项，那么 `stdout` 将不会包含在 `wait()` 的结果中。 |
| `onStderr` | `(chunk: Uint8Array) => void` | 依次接收标准误差的块数据。如果指定了此选项，那么 `wait()` 的返回值将不包含 `stderr` 信息。 |

`MuonExecutorProcess`:

| 属性或函数 | 类型 | 说明 |
| :------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------------- |
| `processId` | `number` | 这是已启动的子进程的唯一标识符。 |
| `writeStdin(data)` | `(data: string \| BufferSource) => Promise<void>` | 数据会依次写入标准输入。字符串采用 UTF-8 编码，并按照调用顺序进行处理。 |
| `closeStdin()` | `() => Promise<void>` | 在处理完那些尚未完成的写入操作后，会关闭标准输入。 |
| `wait()` | `() => Promise<MuonExecutorSpawnResult>` | 等待路由过程的结束。将同一个 Promise 再次使用。 |
| `kill()` | `() => Promise<void>` | 请求正在连接的节点所管理的整个进程树结束。 |
| `release()` | `() => Promise<void>` | 将本地化处理的解锁。不同进程的处理方式可能会有所不同，具体取决于 `daemon` 的设置。 |

`MuonExecutorSpawnResult`:

| 属性 | 类型 | 说明 |
| :---------- | :----------- | :------------------------------------------------------------------- |
| `processId` | `number` | 这是已启动的子进程的唯一标识符。 |
| `exitCode` | `number` | 子进程的退出码。即使退出码非零，Promise 也会成功兑现。 |
| `stdout` | `Uint8Array` | `onStdout` 如果未指定该值，则标准输出会收集这些字节序列。 |
| `stderr` | `Uint8Array` | `onStderr` 如果未指定该值，则收集到的字节序列将被视为标准错误。 |

在 `daemon: false` 的情况下，muon 会拥有被启动的进程树。
在路由进程自然终止、`release()`、上下文释放，或者 muon 进程结束时，将会终止所有剩余的进程树。

在 `daemon: true` 的情况下，当 `release()` 条件满足时，或者当上下文被释放时，或者当 muon 操作结束时，不会发送任何信号，而是会挂起正在运行的进程树。
`wait()` 无论处于哪种模式，都会以根进程的结束作为结束标准，并自动释放相关手柄。
因此，在 `daemon: true` 中，即使根进程已经结束，仍然存在的子进程也会被剥离出来。
不过，在手柄连接状态下执行 `kill()` 命令时，无论处于哪种模式，都会终止整个进程树。

在释放手柄时，muon 侧的标准输出和回调函数也会被关闭。
被挂起的进程可能会观察到标准输入的 EOF 信号，以及标准输出和标准错误位置的写入失败情况。
无法重新连接到已经被解放的进程中。

在 Linux 系统中，启动时会将同一进程组内的进程视为一个进程树来对待。
如果整个过程本身从该群体中脱离出来，那么它就不再受管理范围了。
在 Windows 系统中，被管理的进程属于 Job Object 范畴。

在 Windows 系统中，可以将在 `command` 处指定较长的可执行文件路径。参数请分开填写，分别放在 `args` 中。如果参数只是简单的命令名称，那么仍然会按照传统方式进行搜索。在 `cwd` 处，请指定一个在解决后不会超过 260 个 UTF-16 字符的工作目录。子进程自身所接收的参数以及处理的文件数量，应遵循该程序的规范。 [Windows 系统中的进程启动以及工作目录的设置](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory)

```js
const child = await window.muon.executor.spawn({
  command: "node",
  args: ["script.js"],
  onStdout: (chunk) => console.log(new TextDecoder().decode(chunk)),
});

await child.writeStdin("input text");
await child.closeStdin();

const result = await child.wait();
console.log(result.exitCode);
```

例如，如果希望在 muon 操作结束后仍然继续运行该进程，那么需要指定 `daemon: true`。

```js
const service = await window.muon.executor.spawn({
  command: "node",
  args: ["service.js"],
  daemon: true,
});

await service.release();
```

### 加载和调用动态库

`loadLibrary()` 会加载指定的动态库，并使得可以调用库中的各个入口点。

可以使用返回来的手柄(`MuonAdhocLibrary`)来识别库中的函数入口点，从而获取对应的 JavaScript 函数对象。
通过这个函数对象，可以调用动态库中的各种功能。

`MuonAdhocLibrary`:

| 函数 | 类型 | 说明 |
| :-------------------------------- | :----------------------------------------------------------- | :---------------------------------------------------------------- |
| `getFunction(name, signature)` | `<T>(name: string, signature: MuonAdhocSignature) => Promise<T>` | 解决“native symbol”问题，并返回异步的 JavaScript 代理函数。 |
| `release()` | `() => Promise<void>` | 拒绝新的调用请求，在正在执行的调用完成之后释放内存。 |

需要用 `getFunction()` 中的参数来指定目标入口点的函数所期望的签名（即参数的类型以及返回值的类型）。
因此，无法调用那些不明的签名对应的入口点。

`MuonAdhocSignature` 对应于 `{ argTypes, returnType }`，而类型常量则可以指定 `voidType`、`boolType`、`int8Type`、`uint8Type`、`int16Type`、`uint16Type`、`int32Type`、`uint32Type`、`int64Type`、`uint64Type`、`float32Type`、`float64Type`、`stringType`、`pointerType`、`bufferViewType`、`usizeType`。
在 JSON 中，64 位整数与 `usize` 会被视为十进制字符串。在 JavaScript 方面，可以将这些值分别传递给 `number`、`bigint` 和 `string` 这些参数。

以下示例展示了如何在 `libc.so` 文件中调用 `malloc` 和 `free` 函数

```ts
import {
  loadLibrary,
  pointerType,
  usizeType,
  voidType,
} from "muon:executor";

type MallocType = (size: MuonAdhocIntegerValue) => Promise<MuonNativePointer>;
type FreeType = (p: MuonNativePointer) => Promise<void>;

// 加载 libc.so 模块
const library = await loadLibrary("libc.so");
try {
  // 获取用于调用 malloc 函数的函数对象
  const malloc = await library.getFunction<MallocType>("malloc", {
    argTypes: [usizeType],
    returnType: pointerType,
  });

  // 获取指向 free 的函数对象
  const free = await library.getFunction<FreeType>("free", {
    argTypes: [pointerType],
    returnType: voidType,
  });

  // 召唤出来
  const p = await malloc(123n);
  await free(p);
} finally {
  await library.release();
}
```

- 所有的入口点函数都预期返回一个通用的返回值，也就是同步返回值的类型。
  不过，在 JavaScript 层面，`getFunction()` 返回的函数对象一定会返回 `Promise<T>`。
  也就是说，在内部层面，我们会同步地调用入口函数。但在 JavaScript 层面，必须使用 `await` 来等待 `Promise<T>` 的完成。
- 由于入口点函数的调用是在临时工作线程中执行的，因此即使该函数长时间占用调用资源，muon 的正常运行也不会受到任何影响。
  但是，如果是在 `loadLibrary()` 处加载了库，然后在 `release()` 处释放该库，那么这些函数的 `Promise` 调用必须全部完成。如果未完成的话，`release()` 就会处于等待状态。

> 注释：该功能旨在实现非常简便且应急性的使用方式。
> 例如，返回值或参数的指针会被视为 `MuonNativePointer` 类型，而 muon 并不负责管理所有权。
> 此外，在 `getFunction()` 中定义的类型元数据中，无法定义具有任意结构的结构体等对象。
> 在处理复杂的回调权限机制、需要长期运行或需要严格管理的实例时，或者当需要使用结构体来传递数据时，建议将相关功能实现为普通的 muon 插件。

## muon.fs 命名空间

`window.muon.fs` 会操作本地文件系统。
各个函数的 `path`、`source`、`destination`、`target` 都是表示文件位置的字符串。
许多函数允许在最后一个参数中指定 `{ signal?: AbortSignal }`。
如果传递的是已经终止处理的信号，那么该信号将立即被拒绝；如果在处理过程中发生了终止情况，我们会尽可能取消原有的原生处理操作。

在 Linux 环境中，可以使用 GIO/GVfs 库。因此，在传递给普通 `muon.fs` 函数的文件路径参数中，可以指定本地路径或 URI。
在 GTK 文件对话框中，当显示 `gtk.localOnly: false` 时，如果 GVfs 返回的 URI 被作为选择结果，那么也可以将该 URI 传递给常规的 `muon.fs` 函数进行处理。
在 Linux 以外的环境中，普通的 `muon.fs` 函数通常用于处理本地文件系统中的路径。
目前，Android WebView 的后端实现仅支持 Android 操作系统允许使用的实际文件系统路径。`content://` 通过 URI 进行访问目前是被禁止的，直接指定路径的方式也尚未被实现。`muon.fs.dialogs` 在相关协议被正式实现之前，这些 URI 也无法被用于与 Android 系统的交互。

在 Windows 系统中，通常可以使用较长的路径来进行读写、列举、复制、移动、删除等操作。无需进行额外的管理员操作或调整操作系统设置即可使用长路径。相对路径则会根据现有的标准目录结构来自动确定。`symlink()` 中的相对目标路径会以相对方式存储在链接中。

`realpath()` 在可以表示相同目标的情况下，会返回常规的绝对路径。系统会保留用于准确表示输入中指定的 `\\?\` 名称，以及表示末尾空格、句号等符号所需的前缀。`readlink()` 返回的相对目标仍然保持相对状态。请不要在传递路径时手动删除前缀，而是将其传递给下一个 `muon.fs` 操作。同时，也请在不删除字符的情况下处理 `readdir()` 返回的名称。 [Windows 系统的布局限制与路径长度要求](./limitation.md#windows-长路径)

| 函数 | 参数 | 返回值 | 说明 |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readFile(path, options?)` | `path: string`, `options?: { position?: number, length?: number, signal?: AbortSignal }` | `Promise<ArrayBuffer>` | 正在读取二进制文件。`position` 表示读取开始的字节位置，`length` 表示所需的读取字节数。这两个参数都必须是非负整数。 |
| `writeFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { position?: number, signal?: AbortSignal }` | `Promise<void>` | 请写入二进制数据。当 `position` 参数被省略时，会替换整个文件内容；当该参数被明确指定时，则会在指定的字节位置处进行写入操作。 |
| `readTextFile(path, encoding, options?)` | `path: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<string>` | 系统将读取 UTF-8 格式的文本文件。该文件必须是有效的 UTF-8 格式，且不包含 NUL 字符；同时，文件的原始字节数需控制在设定的上限之内。 |
| `writeTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 将整个文件替换为 UTF-8 格式的文本。 |
| `stat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | 通过符号链接来返回元数据。如果路径不存在，则返回一个拒绝响应。 |
| `lstat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | 不直接跟踪符号链接，而是返回元数据。 |
| `exists(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<boolean>` | 如果路径存在且可以被检查，则返回 `true`。如果检查过程中出现文件系统错误，则返回 `false`。 |
| `access(path, options?)` | `path: string`, `options?: { mode?: readonly ("read" \| "write" \| "execute")[], signal?: AbortSignal }` | `Promise<boolean>` | 如果存在路径，并且指定的访问模式全部被允许，则返回 `true`。如果省略了 `mode`，则仅进行是否存在性的检查。 |
| `readdir(path, options?)` | `path: string`, `options?: { withFileTypes?: false, signal?: AbortSignal }` | `Promise<string[]>` | 返回目录条目名称。 |
| `readdir(path, options)` | `path: string`, `options: { withFileTypes: true, signal?: AbortSignal }` | `Promise<MuonFsDirent[]>` | 返回目录条目名称以及相关元数据。 |
| `mkdir(path, options?)` | `path: string`, `options?: { recursive?: boolean, signal?: AbortSignal }` | `Promise<void>` | 我们将创建一个目录。当省略 `recursive` 关键字时，结果为 `false`。 |
| `rm(path, options?)` | `path: string`, `options?: { recursive?: boolean, force?: boolean, signal?: AbortSignal }` | `Promise<void>` | 这将删除某个文件或目录。要删除整个目录结构，需要使用 `recursive: true`。`force: true` 可以用于避免路径不存在的错误。 |
| `unlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 将文件或符号链接删除。如果是目录的话，则将其拒绝删除。 |
| `rmdir(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 将空目录删除。 |
| `rename(oldPath, newPath, options?)` | `oldPath: string`, `newPath: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 请重新命名或移动该路径。 |
| `copyFile(source, destination, options?)` | `source: string`, `destination: string`, `options?: { overwrite?: boolean, signal?: AbortSignal }` | `Promise<void>` | 通常会复制原始文件。如果省略了 `overwrite` 项，则对应 `true` 项。 |
| `appendFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 将二进制数据添加到文件的末尾。如果文件不存在，则创建该文件。 |
| `appendTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 将 UTF-8 格式的文本添加到文件的末尾。如果文件尚不存在，则会创建该文件。 |
| `truncate(path, length?, options?)` | `path: string`, `length?: number`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 将文件转换为指定的字节长度，或者扩展文件大小。`length` 是一个非负安全整数。如果省略此参数，则默认为 `0`。 |
| `truncate(path, options)` | `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | 将 `options` 作为第二个参数传递，然后将文件压缩到 0 字节大小。 |
| `realpath(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | 返回经过规范化处理的绝对路径。如果路径或其组成部分不存在，则返回错误。 |
| `readlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | 返回符号链接的目标地址。 |
| `symlink(target, path, type?, options?)` | `target: string`, `path: string`, `type?: "file" \| "dir" \| "junction"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 我们将创建一个符号链接。当 `type` 被省略时，默认值为 `"file"`。`"dir"` 和 `"junction"` 会创建目录链接。 |
| `symlink(target, path, options)` | `target: string`, `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | 将 `options` 作为第三个参数传递，从而创建文件链接。 |
| `watch(path, listener, options?)` | `path: string`, `listener: (event: MuonFsWatchEvent) => void \| Promise<void>`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsWatcher>` | 它会监控指定路径下的目录，并会返回与该路径相关的所有项目。 |

- 原生层对 `readFile()` 的每次读取操作都设置了上限。默认值为 64 MiB（`67108864` 字节）。
  如果明确指定的 `length` 超过上限，那么在访问文件之前会拒绝 `Promise` 的访问请求。
- 如果省略了 `length`，那么从 `position` 到文件末尾的所有字节都必须处于上限范围内；当然，不会默认将文件大小压缩到上限。
  如果 `length` 的值在设定的上限之内，而 `position` 位于文件的末尾之后，那么将返回空的 `ArrayBuffer`。如果 `length: 0` 的情况也发生，那么同样不会访问文件，而是返回空的 `ArrayBuffer`。
- 原生层还为 `readTextFile()` 的每次读取操作单独限制原始字节数。默认值为 64 MiB（`67108864` 字节）。
  能够读取刚好达到上限的源数据，但对于超过上限的源数据，不会进行压缩处理。在进行 UTF-8/NUL 格式验证和字符串转换之前，会先使用 `Promise` 来拒绝这些超出上限的源数据。

上限值可以通过 `muon.json` 中的内置插件设置进行更改。JavaScript API 的签名不会发生变化。

```json
{
  "plugin": {
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        }
      }
    ]
  }
}
```

`fs.readFile.maxBytes` 和 `fs.readTextFile.maxBytes` 均为表示字节数的无符号十进制整数字符串。不接受空字符串、正负号、空白字符、小数点、指数表示法或单位后缀。取值必须在 `uint64_t` 范围内。允许前导零和 `"0"`。
当 `fs.readFile.maxBytes` 等于 `"0"` 时，只有空的范围对象会成功；而当 `fs.readTextFile.maxBytes` 等于 `"0"` 时，只有空的源对象会成功。非法的值不会被回退到默认值，而是会导致内置插件的初始化失败。
这两个上限是独立存在的，各自只适用于对应的函数。它们都不是通过合并多个操作来计算得出的配额。

`MuonFsStats`:

| 属性或方法 | 类型 | 说明 |
| :------------------ | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| `type` | `"file" \| "directory" \| "symlink" \| "blockDevice" \| "characterDevice" \| "fifo" \| "socket" \| "other"` | 这是条目类型。 |
| `size` | `number` | 通常是文件的字节大小。除此之外，还有 `0` 这种单位。 |
| `mtimeMs` | `number` | 这是最终更新时刻。以 Unix 纪年方式表示的毫秒为单位。 |
| `readonly` | `boolean` | 当没有设置任何写入权限位时，就会显示为 `true`。 |
| `isFile()` | `() => boolean` | 在 `type === "file"` 的情况下，会返回 `true`。 |
| `isDirectory()` | `() => boolean` | 在 `type === "directory"` 的情况下，会返回 `true`。 |
| `isSymbolicLink()` | `() => boolean` | 在 `type === "symlink"` 的情况下，会返回 `true`。 |

- `MuonFsDirent` 是一种将 `name: string` 添加到 `MuonFsStats` 上的类型。
- `name` 是指从读取到的目录中得到的相对路径名。

`MuonFsWatchEvent`:

| 属性 | 类型 | 说明 |
| :---------- | :-------------------------------- | :----------------------------------------------------------------- |
| `eventType` | `"rename" \| "change" \| "error"` | 这是通知的类型。创建和删除操作会被标记为 `"rename"` 进行通知。 |
| `filename` | `string \| null` | 这是被修改的条目名称。如果是对监控对象本身的修改，那么对应的代码是 `null`。 |
| `message` | `string` | 这是当发生 `eventType === "error"` 这种情况时的错误信息。 |

- 在安卓版本中，系统会等待从操作系统收到更改通知后才会继续监控。即使将监控目标通过相同的路径进行替换或删除后再重新创建，系统依然会持续监控。如果操作系统中有太多未处理的通知，系统会显示最后一次监控状态与当前状态之间的差异。如果无法继续监控，系统会通知 `error` 以终止监控过程。 [inotify 的通知与限制功能](https://man7.org/linux/man-pages/man7/inotify.7.html)
- 桌面版会定期检查路径的状态，并通知与上次相比的变更情况。
- `MuonFsWatcher` 拥有 `close(): Promise<void>`。
- `close()` 可以多次调用它，没有任何问题。
- 当 `watch()` 中的 `listener` 抛出异常或返回了被拒绝的 `Promise` 时，该错误将被忽略。
  如果在创建 watcher 之前发生中止，则 `watch()` 会被拒绝；如果在创建之后发生中止，则 watcher 将会被关闭。
- 桌面版每个 JavaScript 执行上下文、Android 版每个 WebView 最多可同时保留 16 个文件系统监视器。
  在桌面版本中，如果超过上限的话，`watch()` 会在首次快照开始之前被 `"Filesystem watcher limit exceeded"` 拒绝。

```js
await window.muon.fs.writeTextFile("/tmp/muon-note.txt", "hello\n", "utf8");
const text = await window.muon.fs.readTextFile("/tmp/muon-note.txt", "utf8");

const entries = await window.muon.fs.readdir("/tmp", { withFileTypes: true });
for (const entry of entries) {
  console.log(entry.name, entry.isDirectory() ? "dir" : entry.type);
}

const watcher = await window.muon.fs.watch("/tmp/muon-note.txt", (event) => {
  console.log(event.eventType, event.filename);
});
await watcher.close();
```

## muon.fs.dialogs 命名空间

`window.muon.fs.dialogs` 会弹出原生文件对话框。
这个命名空间中的函数不会创建或修改任何文件或目录，只是返回用户所选择的路径或 URI 而已。

在 Windows 系统中，所选的路径可能以 8.3 格式的形式出现，或者带有 `\\?\` 的路径。指定的初始文件夹所使用的字符编码可能与系统默认字符编码不同。请直接将返回的路径传递给 `muon.fs`。关于文件 I/O 以及 shell 路径的处理方式，则属于另外的约束条件。 [关于微软终端界面的说明](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

| 函数 | 参数 | 返回值 | 说明 |
| :---------------------------- | :---------------------------------- | :------------------------ | :---------------------------------------------------------------------------- |
| `selectFile(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | 将显示一个对话框，用于选择一个文件。如果想要取消选择的话，可以使用 `null` 按钮。 |
| `selectFiles(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | 会弹出一个对话框，允许用户选择多个文件。如果选择取消的话，则系统会返回一个空数组。 |
| `selectDirectory(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | 将显示一个用于选择目录的对话框。如果想要取消选择，可以使用 `null` 按钮。 |
| `selectDirectories(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | 将显示一个用于选择多个目录的对话框。如果选择取消，则返回一个空数组。 |
| `selectSaveFile(options?)` | `options?: MuonFsSaveDialogOptions` | `Promise<string \| null>` | 会显示一个用于选择保存文件的对话框。如果想要取消操作，则选择 `null` 选项。 |

通用选项

| 属性 | 类型 | 说明 |
| :------------ | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal` | `AbortSignal` | 这是一个用于中断对话操作的信号。 |
| `title` | `string` | 这是对话框的标题。 |
| `defaultPath` | `string` | 这是用于表示路径或 URI 的标识。在 GTK 中，当值为 `gtk.localOnly: false` 时，也会接受 GVfs URI。 |
| `buttonLabel` | `string` | 就是那个用于确定是否点击按钮的标签了。 |
| `modal` | `boolean` | 该选项用于决定是否在对话框显示时禁用调用源的浏览器视图。如果省略此选项，则设置为 `true`。当 `true` 被选中时，如果当前窗口关闭，那么对话框将会被中止。 |
| `showHidden` | `boolean` | 如果后端支持该功能，那么就会显示隐藏的文件。 |
| `filters` | `readonly { name: string, extensions: readonly string[] }[]` | 这是文件类型过滤器。`extensions` 可以指定为 `"png"`、`".png"`、`"*.png"`、`"*"` 等。每个过滤器都需要有一个非空的 `name`，并且至少包含一个扩展名。 |
| `gtk` | `MuonFsGtkDialogOptions` | 这是 GTK 系统自带的选项。 |
| `win32` | `MuonFsWin32DialogOptions` | 这是 Win32 系统固有的选项。 |

`MuonFsSaveDialogOptions` 除了共同选项之外，还可以指定以下内容。

| 属性 | 类型 | 说明 |
| :----------------- | :-------- | :------------------------------------------------------------- |
| `defaultName` | `string` | 这是用于显示在“保存”对话框中的初始文件名。 |
| `confirmOverwrite` | `boolean` | 在替换现有文件之前，请先确认一下。如果省略此步骤，则设置为 `true`。 |

GTK 固有选项

| 属性 | 类型 | 说明 |
| :-------------- | :------------------ | :--------------------------------------------------------------------------------------------------- |
| `localOnly` | `boolean` | 仅限本地文件使用。如果省略此选项，则使用 `false`；此时，URI 将从 GVfs 位置获取。 |
| `createFolders` | `boolean` | 在相应的保存/文件夹选择对话框中，允许创建文件夹。 |
| `mimeTypes` | `readonly string[]` | 这是额外的 MIME 类型过滤器。每个元素都是非空的字符串。 |

Win32 专有选项

| 属性 | 类型 | 说明 |
| :------------------- | :-------- | :--------------------------------------------------------------------- |
| `forceFilesystem` | `boolean` | 仅允许选择那些由文件系统支持的 shell 项。 |
| `noDereferenceLinks` | `boolean` | 返回的是链接项本身，而不是链接或短路径的指向目标地址。 |
| `dontAddToRecent` | `boolean` | 所选的位置不会被添加到最近使用的文档中。 |
| `noValidate` | `boolean` | 允许输入那些无法通过常规 shell 验证的路径。 |
| `strictFileTypes` | `boolean` | 将输入的文件名限制在已设置的文件类型范围内。 |
| `pathMustExist` | `boolean` | 请确认存在该选择路径。 |
| `fileMustExist` | `boolean` | 请确认所选文件确实存在。 |

```js
const path = await window.muon.fs.dialogs.selectFile({
  title: "Open image",
  filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg"] }],
});

if (path !== null) {
  const image = await window.muon.fs.readFile(path);
  console.log(image.byteLength);
}
```
