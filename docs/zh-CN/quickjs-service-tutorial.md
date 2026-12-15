# 使用 QuickJS 创建笔记服务

我们将界面中输入的笔记保存到 QuickJS 服务的文件中。刷新页面后点击“Load”，即可读回刚才的笔记。

在 Linux 或 Windows 系统中，需要使用安装了 Vite 8 及 muon 的 Vite 插件的应用程序。如果正在创建新的应用程序，请按照 [开始使用 muon](getting-started.md) 中的步骤进行，直到开发窗口打开为止。以下路径和命令都是以该应用程序的根目录为基准的。

## 注册服务

```sh
npm install -D muon-plugin-sdk
```

下面的 `muon.json` 是用于教程的全局配置。请使用 `note` 这个名称来注册服务，通过 `io.fs.data` 来允许对专用域的读写操作，而通过 `plugin` 则可以允许从屏幕中获取服务信息。对于现有的 simple 模式应用程序，请将其服务定义以及屏幕侧的权限设置添加到现有的配置中。

```json
{
  "services": {
    "note": {
      "runtime": "quickjs",
      "entry": "services/note/service.ts",
      "io": { "fs": { "data": "read-write" } }
    }
  },
  "plugin": {
    "mode": "simple",
    "plugins": [{ "name": "internal", "allow": ["muon.services.*"] }]
  }
}
```

## 创建读写方法

在 `services/note/interface.ts` 中声明界面与服务共享的方法。`load` 返回一个字符串，`save` 接受一个字符串。`save` 的返回类型为 `void`。在界面端，可对 `Promise<void>` 使用 `await`，等待保存完成。

```ts
import { defineServiceInterface } from 'muon-plugin-sdk/services';

export const noteInterface = defineServiceInterface({
  schemaVersion: 1,
  methods: {
    load: { parameters: [], returns: 'string', errors: [] },
    save: { parameters: ['string'], returns: 'void', errors: [] },
  },
  events: {},
});
```

会在相同的目录下创建文件夹 `service.ts`。如果首次尝试时找不到 `note.txt`，那么 `load` 的返回值将是一个空字符串。其他任何读取错误都会被反馈给调用方。`save` 会在对文件进行写入操作之后才完成操作。

```ts
import { defineService, isServiceIoError } from 'muon-plugin-sdk/services';
import { noteInterface } from './interface.ts';

export default defineService({
  interface: noteInterface,
  start: (context) => ({
    methods: {
      load: async (call): Promise<string> => {
        try {
          return await context.fs.readText('note.txt', { signal: call.signal });
        } catch (error) {
          if (isServiceIoError(error) && error.code === 'not-found') return '';
          throw error;
        }
      },
      save: async (call, text): Promise<void> => {
        await context.fs.writeText('note.txt', text, { signal: call.signal });
      },
    },
    stop: () => {},
  }),
});
```

## 从界面调用保存和加载方法

教程专用应用程序中的 `index.html` 将被更新为以下内容。

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8">
  <title>Service notes</title>
  <fieldset>
    <legend>Notes</legend>
    <label>Note <textarea></textarea></label>
    <button type="button" value="save">Save</button>
    <button type="button" value="load">Load</button>
    <output></output>
  </fieldset>
  <script type="module" src="/src/note-page.ts"></script>
</html>
```

将创建 `src/note-page.ts`。每次点击按钮时都会获取服务信息，并将结果存储在 `finally` 中。如果向 `bindServiceClient` 传递共享声明，那么 `await note.call('load', [])` 的结果类型将变为 `string`。

```ts
import type {} from 'muon-ui';
import { bindServiceClient } from 'muon-plugin-sdk/services';
import { noteInterface } from '../services/note/interface.ts';

const services = window.muon.services;
if (!services) throw new Error('Service access is not enabled');
const panel = document.querySelector('fieldset')!;
const text = document.querySelector('textarea')!;
const status = document.querySelector('output')!;

for (const button of panel.querySelectorAll('button')) {
  button.onclick = async () => {
    panel.disabled = true;
    try {
      const handle = await services.acquire('note');
      try {
        const note = bindServiceClient(noteInterface, handle);
        if (button.value === 'save') {
          await note.call('save', [text.value]);
          status.value = 'Saved';
        } else {
          text.value = await note.call('load', []);
          status.value = 'Loaded';
        }
      } finally {
        await handle.release();
      }
    } catch (error) {
      status.value = String(error);
    } finally {
      panel.disabled = false;
    }
  };
}
```

## 检查保存的笔记

```sh
npx vite dev
```

1. 在 muon 窗口中首次点击“Load”时，输入框会清空，并显示“Loaded”。
2. 输入 `购物清单`，点击“Save”，等待出现“Saved”。
3. 保持开发命令运行并刷新页面。点击“Load”后，输入框会再次显示 `购物清单`。

停止开发命令后，本次开发会话的数据将被删除。要验证发行版在重启后能否保留笔记，请启动用 [构建发行版](getting-started.md#构建发行版) 构建的应用，点击“Save”，退出应用，重新启动后点击“Load”。
