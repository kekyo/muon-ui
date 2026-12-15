# 窗口间通信的限制

以下是桌面版的设置说明。在 Android 版中，可以省略 `browser.allowUnsafeJavaScriptParentAccess`，或者指定一个空的数组。

`browser.allowUnsafeJavaScriptParentAccess` 这个功能用于判断在从某一页面打开另一个页面时（例如在不同的窗口中），子页面是否能够访问父页面的对象。
该列表默认为空列表，所有页面都不允许访问父页面的对象。

这个过滤器是应用于那些被打开的子孙页面 URL 上的。
例如，子页面可以放置在 `asset://sub/` 以下的位置，并与 `main` 分离。如下所示，允许存在子页面

```json
{
  "browser": {
    "allowUnsafeJavaScriptParentAccess": [
      "asset://sub/**"  // 允许子页面引用父页面的内容
    ]
  }
}
```

首页 (`asset://main/index.html`)

```javascript
// 从子页面中引用的信息被保存在窗口中的例子
window.foobarText = "ABC";

// 打开子页面(`asset://sub/index.html`)
window.open("asset://sub/index.html", "sub-window");
```

子页面(`asset://sub/index.html`)

```javascript
// 可以从子页面访问父页面的信息
const parentFoobarText = window.opener.foobarText;
```

使用这种方法，即使源页面来自不同的来源，也能轻松地将信息传递给子页面。
这个设置仅负责决定是否允许通过 `window.opener` 来引用父页面。父窗口的操作权限以及父子窗口的生命周期都不会发生改变。
如果页面上指定了 `noopener` 或 `noreferrer`，那么即使匹配了此许可列表，`window.opener` 仍然会被断开连接。

顺便说一下，这个功能采用白名单形式，正是出于对风险的考虑。
通过首页中的对象，可以轻松访问 muon 插件中的函数：这存在一定的风险。

```javascript
// 如果首页上出现了 muon 插件，那么……
// 可以直接从子页面通过父页面进行调用 (!!)
await window.opener.muon.fs.writeTextFile(
  ".BABEL", "BABELBABELBABEL", "utf8");
```

因此，在使用此功能时必须格外小心。基本上，不建议使用这一功能。

- 在一般的 Web 应用程序开发中，建议不要依赖 `window.opener` 这样的引用方式，而是使用 [本地存储](https://developer.mozilla.org/en/docs/Web/API/Window/localStorage)，或者利用框架中的 [页面布局功能](https://reactrouter.com/) 来实现信息的传递。
- 此外，所谓的“模态对话框式窗口管理”方式也不够合适，设计的自由度也相对较差。
  除了数据处理的复杂性之外，管理 URL 历史记录以及避免异常页面跳转等操作也需要耗费大量精力。虽然这些看似简单的解决方案，但实际上会引发各种其他问题。
- 如果需要进行模态窗口的切换，可以使用 React MUI 中的 [模态组件](https://mui.com/material-ui/react-modal/) 组件；而在整个应用程序中，则可以通过 [SPA](https://dev.to/seyedahmaddv/how-to-build-a-single-page-application-spa-with-react-285) 来实现这一功能。
