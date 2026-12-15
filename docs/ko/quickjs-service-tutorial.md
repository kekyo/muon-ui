# QuickJS로 메모 서비스 만들기

화면에 입력한 메모를 QuickJS 서비스의 파일에 저장합니다. 페이지를 새로 고치고 “Load”를 누르면 저장한 메모를 다시 읽을 수 있습니다.

Linux나 윈도우에서는, Vite 8 이상 버전과 muon의 Vite 플러그인이 설정된 애플리케이션을 사용합니다. 새로 만들 경우, [muon 시작하기](getting-started.md)의 절차에 따라 개발 창이 열릴 때까지 진행해야 합니다. 아래의 경로와 명령어들은 해당 애플리케이션의 루트 디렉토리를 기준으로 합니다.

## 서비스 등록하기

```sh
npm install -D muon-plugin-sdk
```

다음의 `muon.json`은 튜토리얼용의 전체 설정 내용입니다. `note`라는 이름으로 서비스를 등록하고, `io.fs.data`에서는 전용 영역의 읽기/쓰기를 허용하며, `plugin`에서는 화면에서 서비스를 받을 수 있도록 허용합니다. 기존의 simple 모드 애플리케이션의 경우, 서비스의 정의와 화면 측의 허용 설정을 기존의 설정에 추가해 주세요.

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

## 읽기 및 쓰기 메서드 만들기

`services/note/interface.ts`에 화면과 서비스가 공유할 메서드를 선언합니다. `load`는 문자열을 반환하고 `save`는 문자열 하나를 받습니다. `save`의 반환형은 `void`입니다. 화면에서는 `Promise<void>`에 `await`를 사용해 저장이 끝날 때까지 기다릴 수 있습니다.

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

동일한 디렉터리에 `service.ts`을 생성합니다. 처음에 `note.txt`를 찾을 수 없는 경우, `load`의 반환값은 빈 문자열입니다. 그 외의 읽기 오류는 호출한 곳에 전달됩니다. `save`는 파일에 쓰기를 완료하기 전까지는 아무런 동작도 하지 않습니다.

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

## 화면에서 저장과 불러오기 호출하기

튜토리얼용 앱의 `index.html`을 다음과 같이 작성합니다.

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

`src/note-page.ts`을 생성합니다. 버튼을 클릭할 때마다 서비스를 얻고, `finally`에서 해당 서비스를 해제합니다. `bindServiceClient`에 공유에 관한 정보를 전달하면, `await note.call('load', [])`의 결과 타입은 `string`가 됩니다.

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

## 저장한 메모 확인하기

```sh
npx vite dev
```

1. muon 창에서 처음으로 “Load”를 누르면 입력란이 비워지고 “Loaded”가 표시됩니다.
2. `장보기 목록`를 입력하고 “Save”를 누른 뒤 “Saved”가 표시될 때까지 기다립니다.
3. 개발 명령을 실행한 상태로 페이지를 새로 고칩니다. “Load”를 누르면 `장보기 목록`이 다시 나타납니다.

개발 명령을 종료하면 해당 개발 세션의 데이터가 삭제됩니다. 배포 앱을 다시 시작해도 메모가 유지되는지 확인하려면 [배포용 빌드](getting-started.md#배포용-빌드)로 만든 앱을 실행하고 “Save”를 누릅니다. 앱을 종료한 뒤 다시 실행하고 “Load”를 누릅니다.
