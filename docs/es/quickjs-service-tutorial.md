# Crear un servicio de notas con QuickJS

Guarda una nota escrita en la interfaz en un archivo del servicio QuickJS. Al recargar la página y pulsar «Load», podrás recuperar la nota.

En Linux o Windows, se utiliza una aplicación que cuenta con la configuración de Vite 8 o superior, así como de la extensión Vite de muon. Si se va a crear una nueva aplicación, se debe seguir los pasos indicados en [Primeros pasos con muon](getting-started.md) para que se abra la ventana de desarrollo. Los siguientes caminos y comandos se refieren al directorio raíz de esa aplicación.

## Registrar el servicio

```sh
npm install -D muon-plugin-sdk
```

El siguiente `muon.json` contiene toda la configuración necesaria para el tutorial. Se debe registrar el servicio con el nombre `note`. En `io.fs.data`, se permiten las operaciones de lectura y escritura en la zona reservada para el servicio. En `plugin`, se permite que el servicio reciba datos desde la pantalla. En las aplicaciones en modo simple existentes, es necesario agregar las definiciones del servicio y las permisos necesarios en la pantalla, a las configuraciones ya existentes.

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

## Crear los métodos de lectura y escritura

En `services/note/interface.ts`, declara los métodos que comparten la interfaz y el servicio. `load` devuelve una cadena y `save` recibe una cadena. El tipo de retorno de `save` es `void`. La interfaz puede usar `await` con la `Promise<void>` para esperar a que termine el guardado.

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

Se crea un archivo con el nombre `service.ts` en el mismo directorio. En la primera ocasión en que no se encuentra el archivo `note.txt`, el valor devuelto por `load` será una cadena de texto vacía. Todas las otras errores de lectura se notifican al lugar que llamó a esta función. `save` espera a que se complete la escritura en el archivo antes de finalizar la operación.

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

## Guardar y cargar desde la interfaz

La configuración de `index.html` del aplicativo de tutorial será la siguiente.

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

Se crea un `src/note-page.ts`. Cada vez que se presiona el botón, se obtiene el servicio correspondiente, y luego se libera el `finally`. Si se pasa el `bindServiceClient` a través de la declaración de compartir, el tipo de resultado de `await note.call('load', [])` será `string`.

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

## Comprobar la nota guardada

```sh
npx vite dev
```

1. Al pulsar «Load» por primera vez en la ventana de muon, el campo queda vacío y aparece «Loaded».
2. Escribe `Lista de la compra`, pulsa «Save» y espera a que aparezca «Saved».
3. Recarga la página sin detener el comando de desarrollo. Pulsa «Load» y volverás a ver `Lista de la compra`.

Al detener el comando de desarrollo se eliminan los datos de la sesión. Para comprobar si la nota se conserva al reiniciar la versión distribuida, abre la aplicación generada con [Compilación para distribución](getting-started.md#compilación-para-distribución), pulsa «Save», cierra la aplicación, vuelve a abrirla y pulsa «Load».
