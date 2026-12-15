# 开发 muon 插件

muon 插件是用 C/C++语言实现的，可以通过 CEF 的 Linux、Windows 和 Android 平台，以统一的 C ABI 接口来使用。关于独立项目的创建、环境检测、Make 或 CMake 的选用，以及 NPM 的分发方式等问题，请参考 [SDK 指南](muon-plugin-sdk.md) 文档。下面我将介绍原生 API 的调用规则。

## 概述

以桌面版（CEF）为例，我将说明插件初始化以及函数调用的过程。

### 初始化并连接插件

根据 `muon.json` 的指示，实现了 muon 插件的 so/dll 库会被加载到内存中，并且会被初始化，以便从 muon 应用程序中访问。

- 该插件提供了一个名为 `muon_init_plugin()` 的入口点。当 muon 应用程序调用此入口点时，就会触发初始化过程。之后，根据返回的信息，会在 muon 应用程序侧公开一组 JavaScript 函数。
- 此时，muon 插件会被加载到 CEF 中的“浏览器进程”中。CEF 还为每个浏览器窗口分别维护着不同的“渲染进程”，而“浏览器进程”则是一个与这些渲染进程分离的管理进程。
  因此，muon 插件并不会直接干预每一个渲染过程。
- 根据插件返回的相关元数据，我们将实施“接线”机制，使得 muon 能够与 JavaScript 世界进行 IPC 通信。
  muon 将 JavaScript 函数调用转换为发往浏览器进程的进程间通信（IPC）消息，使通信对调用方透明。
- 最后，如果必要的话，可以通过插件插入自定义的 JavaScript 代码。
  在上述布线步骤中，由于参数和返回值的表示方式存在一定限制，因此可以在 JavaScript 代码中插入相应的转换代码，使得这些代码在 JavaScript 中更容易处理。
  由于这是一种可选功能，因此如果仅使用标准的接线规则就能实现功能的话，那么就不必在 JavaScript 源代码中添加相关代码了。

### 从 muon 应用调用插件函数

当 muon 应用中的 JavaScript 调用公开的函数时，渲染进程通过 IPC 将请求转发给浏览器进程。
IPC 在这里起到了 RPC（远程过程调用）的作用。从 JavaScript 端看，就像直接调用插件函数一样。

被传输到浏览器进程中的请求会触发插件的特定函数（以 C 或 C++实现），从而让你的原生代码有机会发挥作用。
不过，就像插件中的函数总是返回 `Promise` 一样，原生代码中的函数也必须以异步处理为前提来设计。

在 C/C++中实现时，由于不存在替代 `Promise` 的标准化后续操作流程，因此需要使用以下规则来定义函数的签名。
例如，从 JavaScript 的角度来看，这个函数看起来像下面这样（为了说明方便，用 TypeScript 语法编写）

```typescript
// 插件所公开的函数的签名/格式
function plugin_add(a: number, b: number) : Promise<number> { ... };
```

对应的 C（C++）代码如下所示

```cpp
#include "muon_plugin_api.h"

// 插件端的 C++代码
extern "C" void plugin_add(muon_completion_func comp, int32_t a, int32_t b) {
  const auto result = a + b
  // 不是返回返回值，而是调用 `comp`
  comp(&result, nullptr);
}
```

`comp` 表示的是一个完成持续函数，通过调用这个函数可以返回返回值。
这种形式看起来可能有些奇怪，但实际上，无论是立即返回结果还是延迟返回结果，都可以使用相同的方法来获取结果。这是它的优点所在。

当函数的处理时间过长时，或者需要将其视为异步处理的情况时，可以保存 `comp`，然后在处理完成后的任意时刻调用 `comp`，从而异步通知处理已完成。
我们可以简单地将它视为一个用于通知结果的函数而已。

### 异步处理辅助工具

因此，所有的插件函数都支持异步处理功能，可以直接用于原生环境中。
相反地，所有的插件函数都不应该长时间阻塞处理过程。
例如，在桌面版中，由于需要利用 CEF 的线程来调用插件函数，因此如果在这里阻塞处理过程，将会影响到 CEF 的正常运行。

CEF 是从 Chromium 的核心引擎中提取出来的一个组件。通过使用 CEF，终端用户可以享受到与 Chromium/Chrome 类似的流畅浏览体验。
不过，如果在插件函数中阻塞了线程，那么可能会直接影响到 CEF 浏览器窗口的正常运行。

如果由于 I/O 操作而导致延迟，那么就需要使用异步 I/O 操作了。
如果依赖 CPU 的计算时间过长，就需要使用工作线程来分担计算任务。当计算处理完成后，就会调用 `comp`。

虽然完全用 C 语言来实现所有这些功能也是可能的，但在 muon 项目中，内部使用了 [`cardio`](https://github.com/kekyo/cardio/) 这个符号。因此，在你的插件项目中，如果使用 `cardio` 这个符号的话，就可以大大简化实现的复杂度。
`cardio` 使用 C++20 及以上版本中的 `co_await` 和 `co_return`，因此可以实现无需使用回调的、易于理解的代码。
当然，也可以使用其他支持非同步处理的库来实现这一功能。

muon 插件的具体实现示例保存在 [`core/common-test/plugins/`](../../core/common-test/plugins) 目录下，可以作为参考使用。
这些只是为 `muon-core` 的测试而设计的实现方式。由于这些实现规模较小，且针对的是特定的测试场景，因此很容易理解其实现方式。

### 签名元数据

插件函数的接线方式是通过使用 [`tra-ffic`](https://github.com/kekyo/tra-ffic/) 来实现的。
当前的 `tra-ffic` 只能处理有限的几种类型定义——主要是基本类型、字符串类型、函数类型，以及具有函数类型特征的嵌套类型。
这些信息既不会在 JavaScript 的运行时中被提供，也不会在 C/C++的原生代码中作为“运行时信息”被呈现。
因此，为了成功完成布线工作并实现 IPC 目标，开发者需要从插件层面提供这些元数据信息。

下面是我们之前提到的 `plugin_add()` 元数据定义示例

```cpp
// i32 型（int32_t）的定义
static const muon_type_descriptor type_i32 = {
  MUON_TYPE_I32,
  nullptr,
};

// 参数组的定义
static const muon_type_descriptor plugin_add_args[] = {
  type_i32,   // 参数 a 的类型
  type_i32,   // 参数 b 的类型
};

// 公开函数群的定义
static const muon_plugin_function_metadata plugin_function = {
  "plugin_add",  // 函数名称
  reinterpret_cast<muon_native_function>(&plugin_add),  // 函数入口点
  {2, plugin_add_args, &type_i32},  // 函数签名定义（参数数量、参数定义、返回值类型）
  nullptr
};
```

因此，我们需要在 C/C++代码中明确说明插件函数拥有哪些参数，以及其返回值的类型。
这些定义可以进一步被描述为一组位于命名空间内的所有函数的列表，最终会返回 `muon_init_plugin()`。

以下是 `muon_init_plugin()` 的最终实现方式

```cpp
// 插件名称空间内的函数列表
static const muon_plugin_function_metadata* const plugin_functions_pointers[] = {
  &plugin_function,
  nullptr
};

// 插件名称空间的定义
static const muon_plugin_namespace plugin_namespace = {
  "foobar.baz",               // 命名空间名称
  nullptr,
  plugin_functions_pointers   // 这个插件名称空间内的函数集合
};

// 命名空间列表（一个插件可以支持多个命名空间）
static const muon_plugin_namespace* const plugin_namespaces_pointers[] = {
  &plugin_namespaces,
  nullptr,
};

// 插件元数据的定义
static const muon_plugin_metadata plugin_metadata = {
  plugin_namespaces_pointers,
};

// 初始化函数
extern "C" const muon_plugin_metadata* muon_init_plugin(
  const muon_plugin_init_context* context) {

  // 例如：可以从 muon.json 文件中获取 config 键的值
  const auto* value = muon_plugin_get_config_value(context, "foobar.startAt");

  // 返回元数据信息
  return &plugin_metadata;
}
```

### 关闭页面时停止监听

当多个页面使用相同的插件来监控事件时，若要仅解除已关闭页面的监控功能，就需要有一个能够对应注册与解除操作的标识符。如果在命名空间中为公开使用的函数的参数数量指定为 `MUON_RENDERER_SCOPED_ARGS(n)`，那么 muon 就会传递该标识符作为调用源。

例如，如果公开的是没有参数的 `watch()`，那么其签名就是 `{MUON_RENDERER_SCOPED_ARGS(0), nullptr, &type_void}`。这里的 `type_void` 是 `MUON_TYPE_VOID` 的类型描述符。在 C++中，这种实现会被定义为 `void watch(muon_completion_func complete, const char* owner_token)`。而在 JavaScript 中，则被称为 `await watch()`。

在注册时，请复制 `owner_token` 字符串并与其一起保存。从同一页面调用时，会使用相同的标识符；而重新加载后的页面则会使用新的标识符。请使用 `muon_plugin_metadata` 中的 `renderer_context_released` 所定义的函数，来解除与已通知的标识符相对应的监控。
