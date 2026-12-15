# 访问外部网络

在桌面版（Linux/Windows 系统）中，可以通过以下白名单来限制网页的访问目标地址。
在 Android 版本中，对 WebView 的通信过程会应用 Android 系统的权限控制以及网络安全设置。 [Android 版的限制](./limitation.md#android-webview-后端)

`muon.json` 可以通过在“许可列表”中添加以下内容，使得系统能够访问外部网络

```json
{
  "network": {
    "allow": [
      "asset://main/**"
    ]
  },
}
```

将 URL 列表添加到 `network.allow` 后，即可访问列表中的 URL。
在省略的情况下，默认值为 `["asset://**", "data:image/**"]`。这一设置允许对所有的本地资产以及内联图像数据进行访问。
如果指定了 `network.allow`，那么将会进行替换操作，而不是将其添加到默认的列表中。

例如，如果故意将某个字段设置为空列表(`network.allow: []`)，那么包含该字段的所有网络访问都会失效，从而无法显示任何内容。
不过，实际上，当在 `npm run dev` 处启动 Vite 服务器和 muon 时，应该能够正常显示相关内容吧。
这是因为，当执行 `npm run dev` 操作时，这个 `network.allow` 列表中会临时添加 Vite 服务器的 URL。
如果直接执行构建操作，将会生成无效的 muon 应用程序，请务必注意这一点。

- 注意：像 `data:...` 这样的内联数据 URL 也属于 `network.allow` 的范畴。
  只有那些符合 `data:image/**` 条件的图像数据才被允许使用预设值。如果仍然需要内联图像，即使已经明确设置了 `network.allow`，也请将该选项添加到配置列表中。

如果您所实现的页面需要引用外部服务器上的数据，例如，只有 `<img>` 标签下的图片数据需要引用外部服务器上的 `https://img.example.com/images/...`，那么应该这样处理

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ]
  },
}
```

就像这样，我们会添加有效的 URL 地址。这样，就可以只引用本地资源以及外部服务器上的资源了。

- 不仅仅是图片，所有需要网络访问的功能（如访问 CSS 文件、使用 `iframe` 标签或 `fetch`API 进行访问，以及通过 WebSocket 等方式进行访问）都需要被包括在内。因此，需要将所有相关的 URL 添加到列表中。
- 在该 URL 中，可以使用类似的 glob 格式。`*` 不会超出 `:`、`/`、`?`、`#` 这些分隔符的范围，而 `**` 则可以匹配所有后续字符。

## 访问本地网络

Chromium 在向 loopback 接口或本地网络发送请求时，会要求具备“本地网络访问”权限。
请在 `network.allow` 中添加目标 URL，并将请求源地址指定为 `network.localAccess`。

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "http://localhost:5171/**"
    ],
    "localAccess": {
      "loopbackOrigins": [
        { "scheme": "asset", "domain": "main" }
      ],
      "localNetworkOrigins": []
    }
  }
}
```

`loopbackOrigins` 适用于 localhost 或回环地址；`localNetworkOrigins` 则适用于局域网中的主机。
这两种情况都需要完全匹配页面上的原始内容，不能使用特殊标记。
未明确指定的权限请求将被明确拒绝。

`network.localAccess.allowInsecureLocalhost` 是一种与这些权限以及 `network.allow` 独立的设置。
仅对 localhost 地址下的无效 HTTPS 证书的处理方式进行修改。
