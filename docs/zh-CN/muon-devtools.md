# muon DevTools

在桌面端，可以按以下步骤打开 muon DevTools，像在 Chromium 或 Chrome 中一样进行调试和性能测量。
要检查 Android 的调试用 WebView，请通过 ADB 连接设备，然后在 Chrome 中打开 `chrome://inspect/`。 [远程调试 WebView](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)

当通过 `vite dev` 从 Vite 中启动应用程序时，`F12` 键的 muon 功能以及 `Ctrl+F12` 键的回收功能会自动被激活。不过，在发布后的应用中，默认情况下是无法使用 muon 功能来打开 DevTools 的。

在 `muon.json` 中明确添加以下定义后，即使在构建后的 muon 应用程序中，仍然可以显示 muon 版本的 DevTools。

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

这是将 `F12` 键分配给 DevTools 显示的示例。也可以指定其他键，或者像 `shift+f12` 那样组合使用多个键。

DevTools 也可以通过其他方法来实现显示功能。
通过使用 CDP（Chrome DevTools Protocol）这一远程调试功能，可以利用 Chromium 或 Chrome 浏览器来远程打开 DevTools。

不过，这个功能在默认情况下也是被禁用的。同样，我们需要在 `muon.json` 中添加以下定义

```json
{
  "cdp": {
    "enable": true
  },
}
```

在启动 muon 应用程序后，可以通过 Chromium 或 Chrome 浏览器访问 `chrome://inspect/` 页面。

![chrome://inspect/](../../images/inspect.png)

在这里，点击“Remote Target”中显示的 muon 实例的 `inspect` 链接，就可以与该 muon 实例建立连接，并查看远程的 DevTools 界面。

muon 可以自行打开 DevTools，因此没有必要特意使用 CDP 来打开远程的 DevTools。不过，如果可以使用 CDP 的话，那么就可以同时使用其他调试工具了。

例如，可以在 VS Code 的配置文件 `.vscode/launch.json` 中添加以下定义，从而在 VS Code 中启动调试会话

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "chrome",
      "request": "attach",
      "name": "Attach to muon",
      "port": 9222,
      "webRoot": "${workspaceFolder}"
    }
  ]
}
```

在 `port` 中，应指定与 `muon.json` 的 `cdp.port` 相同的值。默认值为 `9222`。
