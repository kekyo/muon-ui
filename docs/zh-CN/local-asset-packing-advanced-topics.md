# 打包本地资源

在 Android 版本中，需要指定资源的目录，然后将这些资源打包到 APK 文件中。
在桌面版中，本地资源可以被汇总到单个 `assets.zip` 中。
这样可以避免文件分散存放的情况发生，同时通过压缩来减少存储空间的需求，还能方便地进行损坏检测。
根据既定流程，在生成包件时，会自动将本地资源也包含进包件中。

行李打包的格式是 zip 文件格式，可以使用任何免费的 zip 压缩工具来进行行李打包工作。
请保持 zip 文件内的结构与 `assets/` 目录内的结构完全一致。
也就是说，可以按照以下方式进行布局

```text
assets.zip
├── main/
|   ├── index.html
|   ├── app.js
|   ├── style.css
|   └── images/
|       └── logo.png
└── sub/
    ├── index.html
    └── child.js
```

之后，请将那个文件指定到 `asset.sourcePath` 位置

```json
{
  "asset": {
    "sourcePath": "./assets.zip"
  }
}
```

`asset.sourcePath` 如果文件被标记为某种类型，那么就会将 muon 视为一个被打包起来的本地资源，从而进行访问操作。

此外，还可以对行李清单进行全面的检查

```json
{
  "asset": {
    "sourcePath": "./assets.zip",
    "signature": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "salt": "0d48cab58f2a45efa1f883c1f0c6f88c"
  }
}
```

- 可通过可选设置 `asset.signature` 固定 ZIP 文件的 SHA-256 摘要。只接受由 64 位十六进制数字组成的字符串。
  指定此值时，还必须将 `asset.salt` 设为位数为偶数的十六进制字节串。
  muon 先取 ZIP 文件的字节序列，再拼接从十六进制字符串 `asset.salt` 解码得到的字节序列，然后计算 `SHA-256(zip bytes || decoded salt bytes)` 并与指定值比较。
- `muon build` 或者，当 `muon pack` 生成了资产存档后，`salt` 和 `signature` 也会自动生成并被插入到最终配置中。
  如果直接使用预先打包好的 zip 文件，可以手动指定这些参数值；不过，建议使用 muon CLI 工具来进行操作。
- 所公开的 `salt` 信息，经过整合后形成的摘要，实际上是一种用于检测资产损坏情况的完整性验证工具。
  能够替换资产和设置值的攻击者，自然也能够重新计算摘要信息。因此，我们无法保证内容的真实性，也无法确保系统能够抵抗这类攻击者的篡改行为。
  如果需要这些保证，请在 muon 之外通过软件包管理系统、代码签名或可信的分发渠道等方式实现。

如果同时指定了 `asset.signature` 和 `asset.salt`，而这次验证仍然失败的话，那么就无法启动 muon 应用程序了。
