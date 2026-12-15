# CEF 二进制文件更新详解

这些信息详细介绍了 CEF 以及 Node.js 运行时相关的处理流程。不过，这些信息只是为了在出现问题时进行问题分析而提供的。
`muon-launcher.ini` 该设置并非用于手动配置，请务必注意这一点。

## CEF 版本策略

在 `muon-launcher.ini` 中的 `[cef]` 部分，`versionPolicy` 字段被指定了以下值

| 值 | 行为 |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `tested` | 在 muon-core 的构建过程中，会使用经过验证的嵌入式 CEF 伪影进行验证。这是默认设置。 |
| `same-major-latest` | `cefReference.version` 从与 CEF major 版本相同的稳定/最小化版本中，选择 CEF API 哈希值相符的最新版本进行使用。如果找不到合适的版本，则使用 `tested`。 |
| `compat-latest` | 从所有稳定/最小版本候选方案中，选择与 CEF API 哈希值匹配的最新版本进行使用。如果找不到合适的版本，则将采用 `tested` 版本。 |
| `exact` | 将使用在 `exactVersion` 中指定的 CEF 版本。与 `tested` 不同的版本时，必须确保 CEF API 的哈希值一致。 |

这些政策和 `exactVersion` 是专用于 CEF 的，不会影响 Node.js 版本的选择。

如果希望将 `muon.json` 文件嵌入到 `muon embed-config` 生成的执行文件中，那么为了在 `muon-launcher` 启动时也能生效 `launcher.defaultVersionPolicy` 配置，除了需要指定 `muon-core`，还需要指定最终会被执行的 `muon-launcher` 执行文件。

```bash
muon embed-config \
  --runtime-path ./dist/runtime/linux-amd64 \
  --launcher-path ./myapp \
  --config ./muon.json
```

## 目录、版本选择和缓存

CEF 目录将被保存在 `cef-catalog.json` 位置，而 Node.js 的官方发布索引则存储在 `node-catalog.json` 位置。这两个文件都会直接存储在 muon 缓存目录下。
`[runtime]` 中的 `catalogRefreshIntervalSeconds` 指的是每次启动时，需要自动更新相应的目录列表的间隔时间。
默认值为 7 天(`604800`)。如果指定了 `0`，则不会根据时间间隔进行自动更新。
即使更新失败，只要仍然存在可用的现有目录，我们就会将其作为备选方案来使用。

在 CEF 系统中，我们会根据相关政策，从官方 CEF 目录中选择相应的工件。
在使用 Node.js 服务时，请从适用于相关平台的官方版本中选择那些满足所有服务要求的 `engines.node`，并且与 muon 兼容的版本。 [Node.js 的官方版本列表](https://nodejs.org/dist/index.json)
所有服务都需要指定 `engines.node` 这一参数，否则将使用符合条件的最新版本 LTS 版本。如果不存在符合要求的 LTS 版本，那么准备工作将失败。
如果某个服务指定了 `engines.node`，那么将优先选择符合要求的最新版本 LTS 版本。如果没有符合要求的 LTS 版本，则会从所有可用版本中选取最新版本。

现金的分配情况如下

```text
<cache>/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── <CEF archive>
    └── node
        └── <version>
            └── <Node.js archive>
```

CEF 档案会依据外部 CEF 目录提供的 SHA1 哈希值以及文件大小来进行验证。
在 Node.js 归档文件中，每次发布时都会从官方提供的 `SHASUMS256.txt` 中获取与目标文件名相对应的一个值，然后利用 SHA-256 算法对其进行验证。
在插件、由 muon 生成的资产存档，以及启动器准备状态的验证过程中，同样使用了 SHA-256 算法。

如果同时需要 CEF 和 Node.js，那么相关的目录和文件准备工作会分别进行，互不干扰。
从并行处理中调用进度显示回调的部分，会被串行化处理。
如果无法使用串联方式处理，则无需进行并行处理，而是按顺序依次进行准备。

在测试或镜像部署过程中，可以通过 `MUON_CEF_CATALOG_URL` 环境变量来覆盖目录文件的 URL。artifact 的 URL 会根据与目录 URL 相同的目录进行解析。
在 Node.js 中，可以通过 `MUON_NODE_DIST_URL` 覆盖默认的 `https://nodejs.org/dist` 设置。`index.json`、各个版本的 `SHASUMS256.txt` 文件，其归档文件都将以这个 URL 为基准进行解析和处理。

## 启动器状态和更新请求

`muon-launcher.ini` 分为以下 4 个部分

```ini
[runtime]
catalogRefreshIntervalSeconds=604800

[cef]
versionPolicy=tested
lastCatalogUpdateUnix=0

[node]
lastCatalogUpdateUnix=0

[update]
requested=false
requestedAtUnix=0
```

`[cef]` 和 `[node]` 中的 `lastCatalogUpdateUnix` 部分，只有当相应的目录被实际替换后才会被更新。
当调用启动器插件中的 `triggerUpdate()` 时，`requested=true` 会被保存到共享的 `[update]` 中，下次 `muon-launcher` 启动时，相关的目录将会被更新。
对于那些不需要 Node.js 运行时环境的应用程序来说，Node.js 目录并不适用。
更新要求仅在所有受影响的目录在启动时能够被更新的情况下才会返回到 `requested=false` 状态。
如果采用现有的目录进行回退，那么这次更新就不被视为成功的更新，因此，相关请求仍然需要继续处理。

## 发布运行时的事务

在运行时准备阶段，需要将分发源文件 dist 以及 CEF 文件放置在 runtime 目录下。如果需要使用 Node.js，那么只需从官方归档文件中复制 `runtimes/node/LICENSE` 和 `runtimes/node/bin/node` 文件到相应位置即可（在 Windows 系统中，则是将 `node.exe` 文件复制到相应位置）。
不会安装 npm、Corepack 以及其他位于 Node.js 归档文件中的文件。
在构建 `muon-core` 时，会使用相同的 CEF preparer 来在 `core/cef/.cef/` 中展开用于构建的 CEF 树结构。

准备好的 runtime 文件中包含 `.muon-runtime-ready.json` 信息，能够存储与 muon、CEF 以及 Node.js 归档文件相关的 SHA-256 指纹数据。
在不需要使用 Node.js 的情况下，比如那些不会被应用的配置项，比如 Node.js 的指纹信息等，会使用由 64 个 `0` 组成的字符串作为标记。在便携式分发物的“in-place”准备过程中，分发源 muon 的指纹也使用了相同的 Sentinel 工具。
如果指纹匹配的话，那么该运行时间就可以被重复使用。

在常规的部署过程中，如果要更新 runtime 内容，需要将 muon 文件、CEF、Node.js、`muon-launcher.ini`、以及 ready 标记全部复制到临时目录中。等这些组件准备就绪后，再将其作为 runtime 文件发布到公共目录中。如果 fingerprint 匹配成功，就可以复用现有的 runtime 文件，只需原子化地替换其 launcher 部分即可。
在准备可移动分发物时，需要先禁用原有的 ready 标记。只有当 CEF 和 Node.js 的配置以及启动器的状态都成功保存后，才会公开新的标记。
因此，只有在准备阶段出现的 runtime 或状态，才会被视作“ready”状态。那些尚未完成准备的 runtime 则不会被视为“ready”状态。
