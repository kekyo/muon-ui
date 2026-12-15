# 基于来源的访问权限

在桌面版中，若需允许访问云服务，可能需要为 `network.allow` 指定多个 URL 模式。

例如，如果 `https://auth.example.com/**` 代表某个认证提供商的登录页面，而我们希望允许将 `network.allow` 也纳入认证范围，那么如果认证提供商的登录页面引用了与这个 URL 不同的源元素，那么这些 URL 也需要被逐一添加到列表中，否则访问将会失败。不过，要识别这些外部内容其实并不容易。

为了缓解这个问题，可以使用 `network.authorizedOrigin` 列表来表明是否能够信任指定的原始服务器。
只有当指定的服务器被当作原始服务器时，才允许访问那些不在 `network.allow` 中的 URL 地址。

以下是指定的示例

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ],
    // 当此服务器作为原始服务器时，允许访问外部网站
    "authorizedOrigin": [
      { "scheme": "https", "domain": "accounts.google.com" },
      { "scheme": "https", "domain": "login.live.com" },
    ]
  }
}
```

- 这是一种权限委托的方式，需要注意的是，被添加到此列表中的服务器都是无条件可信任的。
  例如，如果我们在 `authorizedOrigin` 处指定的外部服务器所引用的其他服务器的资产被恶意第三方入侵，那么这些服务器就有可能受到影响。
- `plugin.pages` 和 `plugin.mode` 所执行的过滤操作也必须被正确指定。这一点同样非常重要。
  即便那些被允许访问的原始页面，也仅仅只是允许网络访问而已。
  如果经过 `plugin.pages` 过滤处理，那么就无法访问 muon 插件了。
  此外，根据规定，`plugin.mode` 应该等于 `"validate"`。因此，即使是被允许访问的页面，如果没有获得 Bandler 所生成的 capability 导入许可，也是无法调用插件函数的。
  根据设定，`plugin.pages` 仅能访问本地资源（`asset://main/**`），因此 muon 插件不会暴露到外部服务器提供的页面上。
