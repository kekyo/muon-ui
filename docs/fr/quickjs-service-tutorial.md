# Créer un service de notes avec QuickJS

Enregistrez une note saisie dans l’interface dans un fichier du service QuickJS. Rechargez la page et cliquez sur « Load » pour retrouver votre note.

Sur Linux ou Windows, utilisez une application configurée avec la version Vite 8 ou le plugin Vite de muon. Si vous créez une nouvelle application, continuez jusqu'à ce que la fenêtre de développement s'ouvre selon les étapes indiquées dans [Premiers pas avec muon](getting-started.md). Les chemin et commandes suivants se basent sur le répertoire racine de cette application.

## Enregistrer le service

```sh
npm install -D muon-plugin-sdk
```

Le `muon.json` suivant est l'ensemble des paramètres pour le tutoriel. Enregistrez le service sous le nom `note`, permettez l'écriture et l'écriture dans la zone privée avec `io.fs.data`, et permettez l'obtention des services depuis l'écran avec `plugin`. Pour les applications du mode simple existantes, ajoutez la définition des services et les autorisations côté écran aux paramètres existants.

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

## Créer les méthodes de lecture et d’écriture

Dans `services/note/interface.ts`, déclarez les méthodes communes à l’interface et au service. `load` renvoie une chaîne et `save` en reçoit une. Le type de retour de `save` est `void`. Côté interface, utilisez `await` sur la `Promise<void>` pour attendre la fin de l’enregistrement.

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

On crée un fichier `service.ts` dans le même répertoire. Si `note.txt` ne peut pas être trouvé lors de la première utilisation, la valeur retournée par `load` est une chaîne vide. Toutes les autres erreurs d'ouverture sont transmises à l'appelant. `save` attend que l'écriture dans le fichier avant de terminer.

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

## Enregistrer et charger depuis l’interface

Le contenu de l'application pour le tutoriel `index.html` sera le suivant.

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

`src/note-page.ts` est créé. Chaque fois que le bouton est pressé, le service est obtenu, et `finally` est libéré. Si `bindServiceClient` contient une déclaration de partage, alors le type du résultat de `await note.call('load', [])` est `string`.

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

## Vérifier la note enregistrée

```sh
npx vite dev
```

1. Au premier clic sur « Load » dans la fenêtre muon, le champ est vide et « Loaded » s’affiche.
2. Saisissez `Liste de courses`, cliquez sur « Save » et attendez que « Saved » s’affiche.
3. Rechargez la page sans arrêter la commande de développement. Cliquez sur « Load » pour retrouver `Liste de courses`.

L’arrêt de la commande de développement efface les données de la session. Pour vérifier que la note est conservée au redémarrage de la version distribuée, lancez l’application créée avec [Compilation en vue de la distribution](getting-started.md#compilation-en-vue-de-la-distribution), cliquez sur « Save », quittez l’application, relancez-la et cliquez sur « Load ».
