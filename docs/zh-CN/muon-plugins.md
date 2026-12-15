# 使用 muon 插件

如果使用本地源或已构建的 NPM 插件，请参考 [引入并分发外部插件](muon-plugin-sdk.md) 部分说明。以下权限设置同样适用于外部插件。

到目前为止，我们已经介绍了开发 muon 应用程序的整个生命周期。不过，为了让 muon 应用程序能够作为原生应用程序运行，还需要一些功能的补充。

例如，对 muon 窗口本身的精细控制、本地文件的读写操作、进程环境信息的查询、进程启动等操作，在标准的浏览器 JavaScript 环境中是无法实现的。
muon 具有一种可扩展的插件结构，可以用来访问这些原生功能。我们将其称为“muon 插件”。

> 注释：muon 并非指 Vite 插件。

muon 插件的基本功能由 muon 内置插件来提供。
此外，通过实现 muon 插件 API 并将其加载到 muon 系统中，同样可以扩展其功能，就像使用内置插件一样。

Android 同样支持 simple 和 validate 两种模式。只有资源源站的主框架可以调用插件。请将外部插件各 ABI 对应的库打包进 APK。下文启动子进程和部署插件的示例适用于桌面端。 [Android 系统设置及兼容的 API 等级](./android.md#配置与-muon-api)

在以下示例中，我们使用内置的 muon 插件来启动子进程。

```ts
// 引用 muon.executor 命名空间的 spawn 资源
import { spawn } from "muon:executor";

// 使用 spawn 函数
const child = await spawn({
  command: "ps",
  args: ["xw"],
});
const result = await child.wait();
```

“确实，这很简单，我们马上就试试看吧！”虽然如此想着，但实际上这个东西直接使用时并不会起作用。
原因是，所有的 muon 插件都是通过白名单方式来进行过滤控制的。

## muon 插件函数的访问权限

首先，在 `muon.json` 的 `"plugin"` 部分，可以指定哪些 JavaScript 代码可以导入哪些插件函数。
muon Vite 插件会读取此配置并授予相应的 muon 插件访问权限。

```json
{
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["muon.executor.spawn"]
          }
        ],
        "config": {
          "foobar.settings": "John Doe"
        }
      }
    ]
  }
}
```

- `mode` 用于确定插件访问的方式。该选项可以省略，默认值为 `"validate"`。
- 桌面版的 `pages` 是一个 URL 格式，用于访问与 muon 插件相关的页面。
  根据规定，只有 `asset://main/**` 这个页面被允许访问。其他页面则无法访问 muon 插件函数。
- `name` 是插件名称。仅限内置插件使用，需要使用特殊的 `"internal"`。
  其他插件则会加载位于 `plugins/` 目录下的插件文件（文件扩展名为 `*.so` 或 `*.dll`）。不过，文件名称中除扩展名之外的部分需要指定给 `name`。
  `spawn()` 是位于 `muon.executor` 命名空间中的函数，由 muon 插件提供。
  要使此功能可调用，需要在 `name` 处指定 `"internal"`，在 `imports[].allow` 处指定 `"muon.executor.spawn"`。
- `config` 是指在该插件初始化时传递的字符串键值对配置信息。
  “key”和“value”都必须是字符串类型；同时，无法为“value”指定“object”、“array”、“number”、“boolean”或“null”这些类型。
  如果未指定具体的值，则会被视为空值。各个插件的取值方式各不相同。
- `imports` 中，只有那些与 `sources` 所指定的路径匹配的源文件才被允许导入 `allow` 中指定的 muon 插件函数（采用 TypeScript/JavaScript 的 `import` 方式进行引用）。
  在 `allow` 中，不仅可以指定像 `muon.executor.spawn` 这样的完整函数路径，还可以指定像 `muon.executor.*` 和 `muon.**` 这样的全局变量。

接下来，需要让 TypeScript 编译器能够引用这些类型定义。
请在 `tsconfig.json` 中，为 `compilerOptions.types` 明确添加 muon 类型的定义

```json
{
  "compilerOptions": {
    "types": [
      "vite/client",   // Vite 的类型定义
      "muon-ui"        // muon 插件的类型定义（正在添加中）
    ]
  }
}
```

这样，我们就可以使用内置的 muon 插件来编写代码了。

通过上述方法来访问 muon 插件的过程，被称为 `validate` 模式。
此外，还存在一种名为 `simple` 的模式

```json
{
  "plugin": {
    "mode": "simple",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "allow": ["muon.executor.spawn"]
      }
    ]
  }
}
```

在 `simple` 模式下，可以通过从 `window` 对象追溯到命名空间对象，从而访问 muon 插件中的各种函数。

```javascript
// 启动子进程（simple 模式）
var child = await window.muon.executor.spawn({
  command: "ps",
  args: ["xw"],
});
var result = await child.wait();
```

采用这种方法的话，就无需使用 muon Vite 插件来执行构建过程了。
可以通过打开 DevTools，然后在控制台中直接进行测试：muon。

![muon API](../../images/muon-api.png)

| 模式 | Vite 插件 | 页面过滤 | 调用来源过滤 | 详情 |
|:----|:----|:----|:----|:----|
| `validate` | 需要 | 支持 | 支持 | 已设定好。当省略指定时，将使用此模式。该模式允许通过明确指定的源代码或 NPM 包来过滤能够导入 muon 插件函数的代码。 |
| `simple` | 不需要 | 支持 | 不支持 | 这种模式会将 muon 插件的相关命名空间对象和函数直接插入到 `window` 对象中。虽然很简单，但无法像 `validate` 模式那样，通过直接访问源代码来进行过滤操作。 |

> 注释：在 muon 中，强烈建议使用 `validate` 模式。
> 原因是，在 `validate` 模式下，可以通过白名单过滤机制来限制对 muon 插件函数的访问。
> 例如，可以限制只有你编写的 `myfoobar.ts` 文件以及 `foobar` NPM 包能够调用 muon 插件中的函数，这样其他 JavaScript 代码就无法调用 muon 插件中的函数了。
> 通过这种方式，可以提高 NPM 在供应链攻击中的防御能力。

## 读取 muon.json 配置

插件可以从 `muon_init_plugin()` 的 `muon_plugin_init_context` 处引用到 `muon.json` 的 `plugins[].config`。
`plugin_name` 和 `config_entries` 仅在调用 `muon_init_plugin()` 时有效。如果需要在初始化之后仍然使用这些值，请由插件侧进行复制处理。
辅助表仍然可以通过 `context->helpers` 进行引用，并且可以由插件侧来维护。

```cpp
extern "C" const muon_plugin_metadata* muon_init_plugin(
    const muon_plugin_init_context* context) {
  const char* mode = muon_plugin_get_config_value(context, "foobar.mode");
  if (mode != NULL && strcmp(mode, "strict") == 0) {
    /* enable strict behavior */
  }
  return &metadata;
}
```

将 `config` 作为字符串数组传递给 muon 时，其具体值并不会被解析处理。
如果需要处理换行、全局匹配、正则表达式、逗号分隔等格式，那么这些功能将被作为各个插件的特性进行定义和实现。

## muon 插件函数签名

请注意，所有由 muon 插件公开的函数，都被定义为返回 `Promise` 值的函数。
一般来说，要获取返回了 `Promise` 的异步函数的结果，就需要执行 `await` 操作。请记住这一点吧。

muon 内置的插件所提供的 API，包含了通过 `muon.d.ts` 定义的 TypeScript 类型声明。
由于这种机制在安装 muon 插件时就已经生效了，因此当使用 TypeScript 编写代码时，就可以利用 `muon:executor` 这样的虚拟模块导入功能，或者从 `window.muon` 层次结构中获得类型检查带来的好处。

![intellisense](../../images/intellisense.png)

> 注释：所有插件函数都仅允许使用在前一节中指定的白名单中的函数。
> 不过，`muon.d.ts` 中的类型定义是基于假设那些 API 确实存在的前提下而制定的。因此，如果白名单中的条目被遗漏了，那么在运行时就会引发错误。这一点需要注意。

### 释放插件函数代理

如果原生插件函数返回了函数对象，那么在 JavaScript 层面就会如此处理。
我们将将其视为 `MuonPluginFunctionProxy<TArgs, TResult>`。
与普通的插件函数一样，代理函数的调用也始终返回 `Promise` 的值。

使用代理服务器结束后，请调用 `release()`

```typescript
// 原生插件函数返回了一个函数对象
const proxy = ...;

try {
  const result = await proxy("value");
  console.log(result);
} finally {
  // 释放那些不需要的函数对象
  proxy.release();
}
```

该代理程序实现了对 `Releaseable` 的功能，而 `release()` 和 `[Symbol.dispose]()` 则执行相同的释放操作。

在调用 `release()` 之后，如果再次调用代理服务，将会收到 rejected `Promise` 的响应。
此外，如果将已经释放的代理程序作为另一个插件函数的参数传递，那么该参数将会被标记为“验证错误”。
GC 机制中的 finalizer 功能，以及页面 JavaScript 执行环境结束时的后处理操作，都能帮助实现释放操作。不过，这些都属于备选方案而已，不应将其视为替代决定性释放手段的可靠方式。

从不同的原生返回值中获得的代理对象，即使它们代表的是同一个原生函数，也不保证在作为 JavaScript 对象时具有相同的身份。

另一方面，当将常规的 JavaScript 回调作为参数传递给 renderer 时，这些回调中并不会添加 `release()` 或 `[Symbol.dispose]()` 这些参数。
`MuonAdhocLibrary.getFunction()` 返回的函数与这个代理不同，它会直接通过 `MuonAdhocLibrary.release()` 释放相关库资源。
