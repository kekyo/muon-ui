# Создание службы заметок на QuickJS

Сохраним введённую на странице заметку в файле службы QuickJS. Перезагрузите страницу и нажмите «Load», чтобы прочитать сохранённую заметку.

В Linux или Windows используйте приложения, которые поддерживают версии Vite 8 и выше, а также плагин Vite для muon. Если необходимо создать новое приложение, следуйте инструкциям из раздела [Знакомство с muon](getting-started.md), чтобы открыть окно разработки. Ниже приведены пути и команды, которые используются для работы с корневой директорией этого приложения.

## Регистрация службы

```sh
npm install -D muon-plugin-sdk
```

Следующий элемент, `muon.json`, представляет собой полный набор настроек для туториалов. Сервис регистрируется под названием `note`. В разделе `io.fs.data` определяются правила чтения и записи данных в специальной области. В разделе `plugin` указываются правила получения данных с экрана. Для существующих приложений в режиме simple необходимо добавить определение сервиса и соответствующие правила для экрана в существующие настройки.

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

## Создание методов чтения и записи

В `services/note/interface.ts` объявите общие для интерфейса и службы методы. Метод `load` возвращает строку, а `save` принимает одну строку. Тип возвращаемого значения `save` — `void`. В интерфейсе можно применить `await` к `Promise<void>` и дождаться завершения записи.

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

В том же директории создается файл с именем `service.ts`. Если в первый раз не удалось найти файл с именем `note.txt`, то значение переменной `load` будет равно пустой строке. Все другие ошибки при чтении сообщаются субъекту, вызвавшему этот метод. Метод `save` ждет завершения процесса записи данных в файл.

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

## Сохранение и загрузка из интерфейса

Приложение для обучения должно содержать элементы с номером `index.html`.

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

Создается элемент `src/note-page.ts`. Каждый раз, когда нажимается кнопка, получается данный сервис, а затем он освобождается в месте `finally`. Если передать значение `bindServiceClient` в переменную `await note.call('load', [])`, то тип результата будет равен `string`.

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

## Проверка сохранённой заметки

```sh
npx vite dev
```

1. При первом нажатии «Load» в окне muon поле ввода очищается и появляется надпись «Loaded».
2. Введите `Список покупок`, нажмите «Save» и дождитесь надписи «Saved».
3. Перезагрузите страницу, оставив команду разработки запущенной. Нажмите «Load», и в поле снова появится `Список покупок`.

При остановке команды разработки данные сеанса удаляются. Чтобы проверить, сохраняется ли заметка после перезапуска готового приложения, запустите приложение, собранное с помощью [Сборка для распространения](getting-started.md#сборка-для-распространения), нажмите «Save», закройте приложение, снова запустите его и нажмите «Load».
