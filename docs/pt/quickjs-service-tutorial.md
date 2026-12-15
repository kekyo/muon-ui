# Criar um serviço de notas com o QuickJS

Salve uma nota digitada na interface em um arquivo do serviço QuickJS. Recarregue a página e clique em “Load” para recuperar a nota.

Em Linux ou Windows, use aplicativos que estejam configurados com o Vite 8 ou a extensão Vite do muon. Se for criar um novo aplicativo, siga as instruções de [Primeiros passos com o muon](getting-started.md) para abrir a janela de desenvolvimento. Os caminhos e comandos a seguir referem-se à raiz do aplicativo em questão.

## Registrar o serviço

```sh
npm install -D muon-plugin-sdk
```

O `muon.json` representa toda a configuração necessária para o tutorial. O serviço é registrado com o nome `note`. Em `io.fs.data`, são permitidas as operações de leitura e escrita nas áreas especiais do sistema. Em `plugin`, são permitidas as solicitações de serviço a partir da interface gráfica. No caso do aplicativo no modo simple já existente, basta adicionar as definições dos serviços e as permissões necessárias na interface gráfica.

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

## Criar os métodos de leitura e gravação

Em `services/note/interface.ts`, declare os métodos compartilhados pela interface e pelo serviço. `load` retorna uma string e `save` recebe uma string. O tipo de retorno de `save` é `void`. Na interface, use `await` com a `Promise<void>` para aguardar o fim da gravação.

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

É criado um arquivo com o nome `service.ts` no mesmo diretório. Caso o arquivo `note.txt` não seja encontrado na primeira tentativa de leitura, o valor retornado por `load` será uma string vazia. Quaisquer outros erros de leitura serão comunicados ao usuário que fez a chamada. `save` aguarda a conclusão da escrita no arquivo antes de continuar.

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

## Salvar e carregar pela interface

O aplicativo destinado ao tutorial deve conter o conteúdo seguinte: `index.html`.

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

Vamos criar o `src/note-page.ts`. A cada vez que o botão é pressionado, o serviço é obtido e, em seguida, liberado no `finally`. Se a declaração de compartilhamento for passada para o `bindServiceClient`, então o tipo do resultado do `await note.call('load', [])` será `string`.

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

## Verificar a nota salva

```sh
npx vite dev
```

1. Ao clicar em “Load” pela primeira vez na janela do muon, o campo de entrada fica vazio e aparece “Loaded”.
2. Digite `Lista de compras`, clique em “Save” e aguarde a mensagem “Saved”.
3. Recarregue a página sem interromper o comando de desenvolvimento. Clique em “Load” para ver `Lista de compras` novamente.

Quando você encerra o comando de desenvolvimento, os dados da sessão são apagados. Para testar se a nota persiste ao reiniciar a versão distribuída, abra o aplicativo gerado com [Compilação para distribuição](getting-started.md#compilação-para-distribuição), clique em “Save”, feche o aplicativo, abra-o de novo e clique em “Load”.
