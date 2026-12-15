# CEF 版本与 CEF API 版本

CEF 中存在对原生 API 版本的管理机制。通常，这些版本会被记录在“版本窗口”中，从而确保不同版本的 CEF 之间能够保持兼容性。

以下是概念图。桌面版的 muon 在每次发布时都会使用固定的 CEF API 版本。
此外，支持该 CEF API 版本的多种 CEF 二进制文件也会以版本窗口的形式呈现出来

```mermaid
flowchart LR
  subgraph muon_versions["muon 软件包"]
    muon_a["muon A<br/>CEF API 13301"]
    muon_b["muon B<br/>CEF API 13301"]
    muon_c["muon C<br/>CEF API 13600"]
  end

  subgraph cef_versions["CEF 二进制文件"]
    cef_133["CEF 133.x<br/>supports API 13301"]
    cef_134["CEF 134.x<br/>supports API 13301"]
    cef_135["CEF 135.x<br/>supports API 13301"]
    cef_136["CEF 136.x<br/>supports API 13600"]
    cef_137["CEF 137.x<br/>supports API 13600"]
  end

  muon_a --> cef_133
  muon_a --> cef_134
  muon_a --> cef_135
  muon_b --> cef_133
  muon_b --> cef_134
  muon_b --> cef_135
  muon_c --> cef_136
  muon_c --> cef_137
```

在 muon-core 以及启动辅助文件中，包含了关于 muon-core 的构建信息，以及 muon 二进制文件所依赖的 CEF 版本信息。
在除 `tested` 之外的策略中，会利用此 `cefReference` 以及目录文件，再加上候选归档中的 `include/cef_api_versions.h` 中包含的 API 哈希值，来确定可用的 CEF 版本。
在执行过程中加载的 CEF 信息可以在 `muon.environments.getRuntimeInfo()` 的 `cefRuntime` 中查看。

- 注意：CEF API 的版本旨在与 ABI 兼容，但 CEF 功能的兼容性未必能够得到完全保障。
  也就是说，即使 API 的哈希值相符，作为 CEF 浏览器功能来说，仍可能存在一些差异。
  关于 CEF API 版本化的详细信息，请参考 CEF 官方文档中的 [API Versioning](https://chromiumembedded.github.io/cef/api_versioning.html) 部分。

`compat-latest` 和 `same-major-latest` 可以确保与 ABI 标准的兼容性，但无法保证与 Chromium/CEF 浏览器功能的完全一致性。请确保在分发前，应用程序本身已经对目标 CEF 版本进行了验证。
