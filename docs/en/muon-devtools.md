# muon DevTools

## Desktop

On desktop, you can open muon DevTools as described below to debug and profile your app as you would in Chromium or Chrome.

When launched by Vite with `vite dev`, the `F12` muon DevTools keybind and the `Ctrl+F12` recycle keybind are automatically enabled.
After a distribution build, muon apps cannot open muon DevTools by default.

Add the following definition explicitly to `muon.json` to show muon DevTools in a built muon app:

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

This example assigns the `F12` key to show DevTools.
You can specify other keys or combinations such as `shift+f12`.

DevTools can also be shown in other ways.
With the remote debugging feature called CDP (Chrome DevTools Protocol), you can show DevTools remotely from Chromium or Chrome.

This feature is also disabled by default.
Add the following definition to `muon.json`:

```json
{
  "cdp": {
    "enable": true
  },
}
```

After launching the muon app with this configuration, open `chrome://inspect/` in Chromium or Chrome.

![chrome://inspect/](../../images/inspect.png)

Click the `inspect` link for the muon instance shown under "Remote Target" to connect to that muon instance with CDP and show remote DevTools.

Because muon can show DevTools on its own, using CDP only to show remote DevTools is usually unnecessary.
However, once CDP is available, other debuggers can also be used.

For example, add the following definition to VS Code's `.vscode/launch.json` to start a debugging session in VS Code:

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

Set `port` to the same value as `cdp.port` in `muon.json`.
The default value is `9222`.

## Android

While developing an Android app with Vite, press `d` and then Enter in the terminal to inspect the WebView.
By default, muon opens the DevTools frontend bundled with CEF (Chromium Embedded Framework). You can use it without installing Chrome or Chromium. Preparing CEF may take a while the first time.

The emulator's WebView appears on the left. In the Elements panel at the top right, you can see the `<p>` element that displays “Verified emulator”.
The Console at the bottom right shows the app's log message, `Android Inspector ready`.

![Android WebView on the left with Elements and Console on the right in the DevTools bundled with CEF](../../images/android-devtools-cef.png)

Each selected device gets its own window. Restarting the app closes its window. Press `d` and Enter again to reconnect.

Press `f` and Enter to [browse and transfer app files](android.md#transfer-app-files).
When you use Stop in Android Files, Vite defers installation of any APK rebuilt with `i` on that device until you click Start or press `a` and Enter.
To keep working with files after Vite exits, run `npx muon files --target android` in a separate terminal.

### Use an external browser

If a feature fails because the CEF and WebView versions differ, set `dev.android.devtools` to `"external"` in `vite.config.ts`.
The next time you press `d` and Enter, muon opens the DevTools version specified by WebView in an external browser.

```ts
muon({
  dev: {
    target: "android",
    android: { devtools: "external" },
  },
})
```

Set the `BROWSER` environment variable to the browser executable. The default is `google-chrome`.
If Chrome [requests permission to connect to this computer](https://developer.chrome.com/release-notes/147), check that the request comes from `chrome-devtools-frontend.appspot.com` before selecting Allow.

Here, DevTools in an external browser is connected to the same WebView. Select an element in the Elements panel on the right to see its applied styles in the Styles pane below.

![DevTools in an external browser showing the Android WebView and the styles applied to the selected element](../../images/android-devtools-external.png)

To switch back, set `dev.android.devtools` to `"cef"` or omit it. A launch failure does not switch frontends automatically.

You can also open `chrome://inspect/#devices` in Chrome and select the WebView. See [Remote debugging WebViews](https://developer.chrome.com/docs/devtools/remote-debugging/webviews).
Other Chrome DevTools Protocol (CDP) clients can use the URL printed next to `muon CDP` in the terminal. Use the new URL after restarting the app.
Setting `enableDebugger: false` disables CDP forwarding and the `d` shortcut.

