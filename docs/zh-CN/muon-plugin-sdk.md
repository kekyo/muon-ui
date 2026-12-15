# 使用独立 SDK 开发外部插件并通过 npm 分发

将 `muon-plugin-sdk` 添加到开发依赖项中后，就可以无需获取 muon-ui 仓库，直接创建 C/C++插件了。CEF 在 Linux、Windows 和 Android 平台下使用的是相同的 C ABI。应用程序的注册和访问权限则可以通过应用程序侧的 `muon.json` 进行配置。

在实现服务功能时，可以使用 `init --kind service` 来生成专用的模板文件。关于 QuickJS 相关的 TS 接口、与界面的通信方式，以及从服务中发起原生调用的细节，请参考 [后台服务](services.md) 文档。

## 第一个插件

请在该应用的目录中执行此操作。默认情况下，会使用 C++20 标准、cardio 库，以及 Make 和 pkg-config 工具。请使用与 muon-ui 相同的 SDK 版本。

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

生成的 `plugin.cpp` 将会被公开给 `muon.counter.increment`。在 JavaScript 中，会返回 `Promise<number>`，并且实现了 cardio 功能的异步完成和结束回调功能。如果选择 C99 标准，则需要将 `--language c` 附加到 `init` 中。C 语言版本则不会使用 cardio 作为链接方式，而是采用完成回调机制来处理相关逻辑。关于初始化、类型元数据以及值的所有权问题，请参考 [插件 ABI 的说明](muon-plugin-develop.md) 文档。

## 检查并安装所需工具

开发主机的标准操作系统是 Linux。针对 Windows 系统的开发则使用 MinGW；而针对 Android 系统的开发则需要使用 NDK 来进行构建。`doctor` 环节会根据所选的语言以及所需的构建工具来自动完成相关设置，同时还需要输入 SDK 中相关的链接信息、sysroot 值，以及 pkg-config 所需的库文件。如果发现有任何缺失的项目，系统会一并显示出来，并提示用户如何安装相应的工具或参考官方文档进行配置。在开始构建过程时，也会进行同样的检查。

| 必需的东西 | Debian、Ubuntu 安装示例或配置方法 |
| --- | --- |
| Node.js | 请使用 SDK 中的 package.json 文件中所列出的兼容版本。可以同时使用 Node.js 24 版本。 |
| Make・pkg-config・GCC | `sudo apt install build-essential pkg-config` |
| C++语言和 cardio 这个用于 Linux 开发的库 | `sudo apt install libglib2.0-dev`。需要 GIO 2.74 或更高版本。 |
| 独自构建 CMake 项目 | `sudo apt install cmake`。请使用 CMake 3.24 或更高版本。 |
| Windows i686・amd64 | `sudo apt install mingw-w64` |
| Linux armhf・arm64 交叉编译器 | `sudo apt install g++-arm-linux-gnueabihf g++-aarch64-linux-gnu` |
| Android | 通过 Android command-line tools 执行 `sdkmanager "ndk;29.0.14206865"` 并设置 `ANDROID_HOME`。 |

[引入 Node.js](https://nodejs.org/en/download)、[GLib 的构建条件](https://docs.gtk.org/glib/building.html)、[CMake](https://cmake.org/download/)、[MinGW-w64](https://www.mingw-w64.org/getting-started/)、[引入 NDK](https://developer.android.com/studio/projects/install-ndk) 中有详细的说明。这些诊断命令并不会执行任何安装或许可操作。

```bash
npx muon-plugin doctor --target windows-amd64 --language c
npx muon-plugin doctor --target android-arm64-v8a --android-sdk-path "$ANDROID_HOME"
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64 --json
```

在 Crossville 中，针对宿主系统的 GLib 等库并不被视作目标库。我们会为目标 CPU 准备专门的开发库，并通过 `--sysroot` 或 `--pkg-config-directories` 指定库的路径。如果需要，还可以使用 `--cc` 和 `--cxx` 来指定编译器。编译器参数不会被包含在这些选项中。

```bash
npx muon-plugin doctor --target linux-arm64 --sysroot /opt/sysroots/arm64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-arm64 --sysroot /opt/sysroots/arm64
```

如果外部库也被纳入诊断范围，那么请在构建设置的 `packages` 部分描述如何使用 pkg-config 进行库的安装方法。请让库的作者指定适用于目标环境的安装方式。这只是一个存在性检查的设置，实际的链接设置则需要通过 Make 或 CMake 等工具来另行指定。

```json
{
  "packages": [
    {
      "name": "libexample >= 1.0",
      "install": "Install libexample-dev for the selected target architecture.",
      "documentation": "https://example.org/libexample/install"
    }
  ]
}
```

那些仅使用预构建的 NPM 插件的应用程序，就不需要插件相关的 SDK、编译器以及 NDK 了。要创建 Android APK 文件，还需要额外的工具，比如由 muon-ui 所指定的 JDK，以及 Android SDK 等 [应用程序使用的环境设置](android.md) 相关工具。

## 选择目标平台

| 对象 | SDK 的目标名称 |
| --- | --- |
| CEF / Linux | `linux-amd64`, `linux-armhf`, `linux-arm64` |
| CEF / Windows | `windows-i686`, `windows-amd64` |
| Android | `android-arm64-v8a`, `android-x86_64` |

在插件中的 `targets` 部分，需要指定要提供的目标对象。如果应用程序构建过程中要求的目标并未作为最终产物出现，将会出现错误。对于同一个输出目录，可以通过为每个目标对象设置 `build`，然后将成果集中到同一个 `muon-plugin.json` 目录下。如果目标对象的名称或函数目录发生了变化，请使用新的输出路径。

在 C++中，应使用与目标平台相同的 cardio 头文件、定义以及共享库。随 SDK 提供的 cardio 文件仅用于链接目的，而应用程序则应使用 muon 提供的运行时库。请不要将不同的 cardio 版本或 C++运行时库作为插件一起提供。虽然 SDK 能够匹配 ABI 与 cardio 头文件的标识符，但无法保证不同编译器之间或未来版本的 SDK 之间的二进制兼容性。

Android 系统的默认最低版本要求是 API 24。使用新的 NDK API 的插件或原生服务时，需要在构建设置中的 `androidApi` 选项中指定所需的 API 级别。例如，如果指定为 33，那么 SDK 将会为 API 33 版本进行编译，并将该值记录到分发说明文件中。要嵌入的应用程序，其 `android.minSdk` 值应大于或等于该默认值。 C++ 运行时使用 `c++_shared` 作为存储机制，而所有依赖的共享库也支持 16 KiB 的页面大小。 [NDK 的 Android 平台设置](https://developer.android.com/ndk/guides/cmake#android_platform) [Android 的 C++运行时](https://developer.android.com/ndk/guides/cpp-support) [支持多种页面尺寸](https://developer.android.com/guide/practices/page-sizes)

在将已编译好的 Android 共享库包含在内时，请使用与 ELF 文件中记录的名称相同的文件名来指定 `dependencies` 文件。如果外部提供的库文件中没有使用 SONAME 标记，那么请在每个 ABI 版本的构建配置中指定该文件的名称，格式为 `androidDependenciesWithoutSoname`。例如，可以指定为 `{ "android-arm64-v8a": ["libvendor.so"] }`。这个指定可以用于普通的依赖库中。 SDK 会在发行清单中记录原始二进制文件的 SHA-256。若同一 ABI 下存在名称相同但内容不同的库，APK 构建器会终止构建。 [Android Link 器在处理 SONAME 时的一些特点](https://github.com/aosp-mirror/platform_bionic/blob/main/android-changes-for-ndk-developers.md#missing-soname-enforced-for-api-level--23)

## 仅在应用内使用插件

无需将插件转换为 NPM 包。只需在应用程序的 `muon.json` 中指定相对于源代码路径的路径即可。CLI 和 Vite 会在构建源代码后自动加载函数目录。生成的结果会被放置到应用程序的 `.muon/plugins/` 中。

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [
      {
        "name": "counter",
        "native": { "source": "native/counter/muon-plugin.build.json" },
        "imports": [{ "sources": ["src/**"], "allow": ["muon.counter.*"] }]
      }
    ]
  }
}
```

```typescript
import { increment } from 'muon:counter';
const value = await increment(41);
```

在 `native.source` 中指定构建配置，在 `native.manifest` 中指定已创建的 `muon-plugin.json`，在 `native.package` 中指定 NPM 包名。需要从中选择其中一个选项。`name` 则应与成果文件的注册名称一致。注册名称、NPM 包名以及库文件的名称都是不同的。

如果通过应用程序来构建源代码，那么也可以指定 `native.sysroot` 和 `native.androidSdkPath` 的值。如果不同源代码的相互编译条件各不相同，那么可以在作者端执行 `build` 操作，而应用程序则可以通过引用这些 `native.manifest` 值来实现。至于 `signature` 和 `salt`，它们需要根据不同的目标对象来设置，因此不会在指定 `native` 的条目中详细说明。

## Make、CMake 和自定义构建

在 Make 中，会编译 `muon-plugin.build.json` 中的 `sources` 部分。可以通过 `build.args` 传递 `CPPFLAGS` 和 `LDLIBS` 等参数。由于 SDK 的最小构建需要每次调用时重新编译，因此头文件或标志的更改也会得到反映。如果需要进行基于对象单位的分步构建，请自行准备 Makefile 或 CMake 文件。标准 Make 的路径中可以同时使用英数字字符和 `_ . / + -`。如果路径中包含空格等字符，则应使用 CMake 或自定义构建方式来处理。

CMake 的模板可以如下创建：使用 `find_package(MuonPlugin CONFIG REQUIRED COMPONENTS Cardio)` 和 `Muon::Cardio`。在 C 版本中，使用 `find_package(MuonPlugin CONFIG REQUIRED)` 和 `Muon::Plugin`。

```bash
npx muon-plugin init native/counter --name counter --build-system cmake
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

如果仅需要将 SDK 连接到现有的项目中，那么可以在获取环境配置后直接进行构建。`env --shell` 选项适用于 POSIXshell 环境；同时也可以使用 `env` 选项来返回 JSON 数据。如果直接运行生成的 Makefile，也需要配置此环境。

```bash
eval "$(npx muon-plugin env --target linux-amd64 --shell)"
pkg-config --cflags --libs muon-plugin-cardio
make -C native/counter
cmake -S native/counter -B .build/counter -DMuonPlugin_DIR="$MUON_SDK/cmake" -DMUON_PLUGIN_TARGET=linux-amd64 -DMUON_PLUGIN_OUTPUT_DIRECTORY="$PWD/.build/plugin" -DMUON_PLUGIN_OUTPUT_NAME=counter
```

任何构建的指定都可以通过 `build.system: "custom"` 和 `commands` 来完成。各个命令无需通过 shell 来执行。参数和依赖文件的路径可以使用 funcity 中的 `{{source}}`、`{{build}}`、`{{output}}`、`{{sdk}}`、`{{target}}` 来表示。`build.directory` 则是从源配置文件中获取的相对路径。 将生成的结果存放在 `{{build}}` 中，然后将完成的插件输出到 `{{output}}`。这些附加工具可以被添加到 `build.tools` 中，作为诊断的対象。

```json
{
  "build": {
    "system": "custom",
    "tools": ["ninja"],
    "commands": [
      { "command": "cmake", "args": ["-S", "{{source}}", "-B", "{{build}}", "-G", "Ninja", "-DMuonPlugin_DIR={{sdk}}/cmake", "-DMUON_PLUGIN_TARGET={{target}}"] },
      { "command": "cmake", "args": ["--build", "{{build}}"] }
    ]
  }
}
```

在这个示例中，我们会使用自定义的 CMakeLists.txt 文件来指定最终输出的路径，该文件会利用环境变量 `MUON_OUTPUT` 来完成这一任务。`commands[].command` 和 `tools` 中的相对路径（如 `./compile`）都是以 `build.directory` 为基准来进行解析和执行的。即使在自定义构建过程中，也会使用 SDK 的公开头文件以及编译定义，最后同样会进行相同的成果检查。

## 外部源码与常规共享库

供应商和子模块的源代码可以使用该项目的构建方式来处理。用于 muon 的链接文件和构建配置应放在自己的目录下，不要将生成的内容写入外部源代码或 node_modules 文件夹中。在 [独立示例](../../sdk/examples/README_zh-CN.md) 中，可以通过 CMake 的 `add_subdirectory` 将其他目录中的 C 语言库导入，并从 C 插件中调用这些库。

如果需要通过 CLI 直接指定外部源文件或 node_modules 目录中的构建设置，请使用 `--out` 来指定输出路径。如果未指定输出路径，则默认会将文件输出到设置文件旁边的 `.muon-plugin/` 位置。对于应用程序的 `native.source` 部分，则由应用程序本身来指定输出路径。

如果希望保留共享库的话，需要在 `dependencies` 中指定相应的路径。对于普通的依赖库来说，`muon_init_plugin` 是不需要的。而那些仅在开发阶段才需要的文件，比如 Windows 系统的导入库等，可以放在 `linkLibraries` 中。

```json
{
  "dependencies": {
    "linux-amd64": ["{{build}}/libexample.so"],
    "windows-amd64": ["{{build}}/example.dll"],
    "android-arm64-v8a": ["{{build}}/libexample.so"]
  },
  "linkLibraries": { "windows-amd64": ["{{build}}/libexample.dll.a"] }
}
```

在成果物的检查过程中，会读取 ELF 文件中的 DT_NEEDED 字段以及 PE 文件的导入信息，以确保所有依赖项都已完成导入。我们拒绝创建同名但内容不同的库，也拒绝更换已预约的运行时环境。在 Linux 系统中，要引用旁边的依赖库，可以通过设置 `$ORIGIN` 变量来指定 RPATH 或 RUNPATH。SDK 的 Make 和 CMake 的模板已经预先设置了相关配置。这是基于 [动态链接器的规格说明](https://man7.org/linux/man-pages/man8/ld.so.8.html) 和 [在 Windows 系统中搜索相应的 DLL 文件](https://learn.microsoft.com/en-us/windows/win32/api/libloaderapi/nf-libloaderapi-loadlibraryexw) 的布局方案。

## 以 npm 包形式分发插件

在源代码构建配置中，将 `headers`、`types`、`licenses` 这些内容写入后，它们会被包含在成果文件的 `include/`、`types/`、`licenses/` 中。各个文件的名称保持不变，直接复制到相应的目录下即可。请避免重复的文件名，同时请确保公共头文件中的包含语句也符合这一布局要求。类型声明和函数目录则由作者负责管理。

```bash
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64 --out packages/counter
npx muon-plugin build native/counter/muon-plugin.build.json --target windows-amd64 --out packages/counter
npx muon-plugin verify packages/counter/muon-plugin.json --target linux-amd64
```

将完成的目录中的 package.json 文件放置到相应的位置，然后使用 `npm pack` 进行验证。`native` 目录下应包含已构建好的.so/.dll 文件以及所有依赖项。`postinstall` 步骤中的编译是不必要的。

```json
{
  "name": "my-muon-counter",
  "version": "1.0.0",
  "types": "./types/index.d.ts",
  "exports": {
    ".": { "types": "./types/index.d.ts" },
    "./muon-plugin.json": "./muon-plugin.json"
  },
  "files": ["muon-plugin.json", "native", "include", "types", "licenses"]
}
```

```bash
cd packages/counter
npm pack
```

如果自己的构建过程已经生成了.so/.dll 文件，那么可以将这些文件传递给 Node.js API 的 `packagePlugin` 或 `muon-plugin package <config.json>` 接口。配置方式与 `PackagePluginOptions` 类型相同，可以指定 `outputDirectory`、`name`、`functions`、`targets` 以及任意公开的文件。请确保在打包之前完成二进制文件的 strip 处理和签名操作。由于打包时会生成 SHA-256 哈希值，因此在后续处理过程中，这些哈希值将无法被验证。

## 使用 npm 包

```bash
npm install my-muon-counter
```

我们将之前在应用程序设置中的 `native` 项更改为 `{ "package": "my-muon-counter" }`。应用程序会选择需要构建的目标输出文件，并从函数目录中生成 Vite 虚拟模块。在构建过程中，无需在 PC 上执行 Windows DLL 等程序。在运行时，系统也会将实际生成的结果与目录进行比对。

该模板声明由作者提供用于虚拟模块的声明文件，或者可以在应用程序中按照以下方式进行连接。SDK 的模板会生成 `counterPlugin` 接口。

```typescript
// src/plugins.d.ts
// Keep this file free of top-level imports so this declares an ambient module.
declare module 'muon:counter' {
  export const increment: import('my-muon-counter').counterPlugin['increment'];
}
```

在 `native` 中查看分发的内容时，JavaScript 的访问权限并不会增加。`mode`、`imports`、`allow` 以及插件特有的 `config` 都是由应用程序来指定的。请参考 [插件的使用方法](muon-plugins.md) 的相关说明。
