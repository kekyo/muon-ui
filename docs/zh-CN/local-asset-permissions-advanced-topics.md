# 本地资源权限

在桌面版中，`asset://` URL 格式被当作一个独立的、可信的来源来处理，除非该证书不存在。具体情况与 `https://` 类似。
这一点可能会影响 CORS 和 CSRF 机制的正常运作，因此在进行严格的设计时，必须考虑这一点。

顺便说一下，本地资源需要被放置在某些子目录中。
按照既定方案，资产群将被放置在 `main/` 子目录中，具体位置如 `assets/main/` 所示。

这个名为 `main` 的标识符，类似于 `asset://main/` 中的做法，可以用于表示 URL 的域名部分。而当像 `assets/sub/` 那样进行目录划分时，就可以将其视为不同的来源。
在桌面版中，`main` 这个名称并没有特殊的含义。而 Android 版的资源则仅限于 `https://main.asset.muon.invalid` 这一个原始位置。

结合这一功能，以及之前提到的 CORS、CSRF 控制机制，再加上 `plugin.pages` 和 `browser.allowUnsafeJavaScriptParentAccess`，我们可以在 muon 平台上对页面权限进行更精细的调控。以下是默认的定义

```json
{
  "plugin": {
    // 默认使用 validate 模式
    "mode": "validate",
    // muon 插件函数仅能在 `asset://main/` 页面中使用
    // 例如，在 `asset://sub/` 页面中无法引用 muon 插件接口
    "pages": ["asset://main/**"]
  }
}
```
