# Utilisation des plugins muon

Si vous utilisez des sources locales ou des plugins NPM prêts à l'emploi, veuillez consulter [Introduction et distribution de plugins externes](muon-plugin-sdk.md). Les paramètres d'autorisation suivants s'appliquent également aux plugins externes.

Jusqu'à présent, nous avons expliqué le cycle de vie du développement pour développer l'application muon. Cependant, pour que l'application muon fonctionne comme une application native, ses fonctionnalités sont insuffisantes.

Par exemple, les opérations de contrôle détaillé de la fenêtre muon elle-même, l’écriture et l’lecture de fichiers locaux, la consultation des informations environnementales des processus, l’exécution de processus, etc., ne sont pas disponibles dans le environnement JavaScript des navigateurs standard.
muon dispose d'une structure de plugin extensible permettant d'accéder à ces fonctionnalités natives. On appelle cela le “plugin muon”.

> Note : Il ne s'agit pas du plugin muon Vite.

Les fonctionnalités de base du plugin muon sont fournies par le plugin intégrée dans muon.
De plus, en implémentant l'API du plugin muon et en la chargeant dans muon, il est également possible d'étendre les fonctionnalités, tout comme pour les plug-ins intégrés.

Sur Android, il est également possible d’utiliser les deux modes simple et validate. Les plugins ne peuvent être appelés que depuis le cadre principal issu de l’asset original. Les plugins externes sont inclus dans l’APK sous forme de bibliothèques spécifiques à l’ABI. Les exemples suivants de démarrage de sous-processeurs et de configuration des plugins sont destinés au bureau. [Paramètres de l'Android et API compatibles](./android.md#configuration-et-api-de-muon)

Dans l'exemple suivant, un processus sous-jacent est lancé en utilisant le plugin intégrée muon.

```ts
// Référence à la création de muon.executor dans l'espace nom
import { spawn } from "muon:executor";

// Utiliser la fonction spawn
const child = await spawn({
  command: "ps",
  args: ["xw"],
});
const result = await child.wait();
```

« En effet, c'est simple, essayons-le tout de suite ! » Mais sans aucun changement, cela ne fonctionne pas.
La raison en est que toutes les plug-ins muon sont contrôlées par un filtre de liste blanche.

## Autorisations d’accès aux fonctions des plugins muon

Tout d’abord, dans `"plugin"` de `muon.json`, on spécifie quelle fonction plug-in peut être importée depuis quelle JavaScript.
Le plugin muon pour Vite lit ces paramètres et autorise l’accès aux plugins muon.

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

- `mode` détermine le mode d’accès aux plugins. Il est possible de l’omettre ; par défaut, il s’agit de `"validate"`.
- Le modèle d’URL de la version de bureau `pages` est le modèle d’URL d'une page qui permet l'accès au plugin muon.
  Par défaut, seule la page `asset://main/**` est autorisée. Les autres pages ne permettent pas d'accéder à la fonction plug-in muon.
- `name` est le nom du plugin. Seuls les plug-ins intégrés peuvent utiliser ce `"internal"` spécial.
  Les autres plugins lisent les fichiers de plugins placés dans le répertoire `plugins/` (`*.so` ou `*.dll`). La partie du nom de fichier, sans son extension, doit être spécifiée comme `name`.
  `spawn()` est une fonction fournie par le plugin muon, qui est placée dans l'espace nom `muon.executor`.
  Pour rendre cela appelable, spécifiez `"internal"` pour `name` et `"muon.executor.spawn"` pour `imports[].allow`.
- `config` est la chaîne de caractères key-value que l’on passe au plugin lors de son initialisation.
  Les clés et les valeurs sont toutes des chaînes de caractères. Les valeurs « object », « array », « number », « boolean » ou « null » ne peuvent pas être spécifiées.
  Si cela n'est pas spécifié, il est traité comme une configuration vide. La signification des valeurs varie d'un plugin à l'autre.
- `imports`, uniquement les fichiers sources correspondant au chemin spécifié dans `sources` sont autorisés à importer la fonction plug-in muon spécifiée dans `allow` (référence par `import` en TypeScript/JavaScript).
  `allow` permet de spécifier non seulement des parcours de fonction complètes comme `muon.executor.spawn`, mais aussi des globes comme `muon.executor.*` et `muon.**`.

Ensuite, permettre au compilateur TypeScript de pouvoir accéder aux définitions de types.
Pour `compilerOptions.types` en `tsconfig.json`, veuillez également ajouter explicitement la définition de type de muon

```json
{
  "compilerOptions": {
    "types": [
      "vite/client",   // Définition de la typologie de Vite
      "muon-ui"        // Définition de la typologie des plugins intégrés dans muon (à ajouter)
    ]
  }
}
```

Ainsi, il est possible d'implémenter le code en utilisant les plugins intégrés à muon.

L’utilisation du plugin muon de la manière mentionnée ci-dessus est appelée le mode `validate`.
Il existe également le mode `simple`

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

Dans le mode `simple`, en suivant l’objet `window` jusqu’au objet de l’espace de noms, il est possible d’accéder au groupe de fonctions du plugin muon.

```javascript
// Lancement du sous-processeur (mode simple)
var child = await window.muon.executor.spawn({
  command: "ps",
  args: ["xw"],
});
var result = await child.wait();
```

Avec cette méthode, il n'est pas nécessaire d'appliquer le processus de build via le plugin muon Vite.
On peut ouvrir muon DevTools et l’essayer directement dans la console.

![muon API](../../images/muon-api.png)

| Mode | Plugin Vite | Filtre de pages | Filtre du code appelant | Détails |
|:----|:----|:----|:----|:----|
| `validate` | Requis | Oui | Oui | C'est déterminé. Ce mode est utilisé lorsque la spécification est omise. Ce mode permet de filtrer les fichiers de source ou les paquets NPM qui peuvent importer les fonctions du plugin muon. |
| `simple` | Facultatif | Oui | Non | Cette mode insère directement les objets de nom de l'interface muon sous l'objet `window`. C'est simple, mais contrairement au mode `validate`, il n'est pas possible de filtrer à partir du code source. |

> Note : Pour muon, il est fortement recommandé d'utiliser le mode `validate`.
> La raison est que, dans le mode `validate`, il est possible de limiter l'accès à la fonction plug-in muon grâce à un filtre de liste blanche.
> Par exemple, il est possible de limiter l’accès aux fonctions du plugin muon au seul fichier `myfoobar.ts` que vous avez écrit et au seul paquet NPM `foobar`, ce qui rend difficile l’appel de fonctions du plugin muon depuis d’autres codes JavaScript.
> Cela permet d'améliorer la résistance du NPM aux attaques de la chaîne d'approvisionnement.

## Lire la configuration de muon.json

Les plugins peuvent faire référence à `plugins[].config` de `muon.json` depuis `muon_plugin_init_context` de `muon_init_plugin()`.
`plugin_name` et `config_entries` ne sont valables que pendant l'appel de `muon_init_plugin()`. Les valeurs qui doivent être utilisées même après l’initialisation doivent être copiées par la partie plug-in.
La table d'aide peut être consultée depuis `context->helpers` comme d'habitude, et peut être stockée sur le côté du plugin.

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

Le muon passe simplement `config` en tant qu’tableau de chaînes de caractères ; le contenu des valeurs n’est pas interprété.
Si des formats tels que la séparation par zone, glob, expressions régulières, séparation par virgule sont nécessaires, ils seront définis et implémentés comme spécifications pour chaque plugin.

## Signatures des fonctions des plugins muon

Remarquez que toutes les fonctions publiées par le plugin muon sont définies comme des fonctions qui retournent une valeur de type `Promise`.
En général, pour obtenir le résultat d'une fonction asynchrone qui renvoie `Promise`, il suffit de faire `await`.

L'API fourni par les plugins intégrés de muon propose une définition de type en TypeScript via `muon.d.ts`.
Ceci est disponible dès l'installation du plugin muon, de sorte que lors de la rédaction de code en TypeScript, on peut bénéficier de l'importation de modules virtuels comme `muon:executor` ou de la vérification de types au niveau de la hiérarchie `window.muon`.

![intellisense](../../images/intellisense.png)

> Note : Toutes les fonctions de plugins ne sont utilisables que les fonctions spécifiées dans la liste blanche de la section précédente.
> Cependant, la définition de type `muon.d.ts` est établie en supposant que ces API existent. Il convient donc de noter que si des informations relatives à la liste blanche sont omises, cela entraînera une erreur lors de l'exécution.

### Libérer les proxys des fonctions du plugin

Lorsque la fonction native plug-in renvoie un objet de fonction, sur le côté JavaScript
On le reçoit sous la forme de `MuonPluginFunctionProxy<TArgs, TResult>`.
Comme pour les fonctions de plugins normales, l'appel du proxy renvoie également toujours `Promise`.

Après avoir utilisé le proxy, veuillez appeler `release()`

```typescript
// La fonction native de plug-in a retourné un objet de fonction
const proxy = ...;

try {
  const result = await proxy("value");
  console.log(result);
} finally {
  // Libération des objets de fonction inutilisés
  proxy.release();
}
```

Le proxy implémente `Releaseable`, et `release()` et `[Symbol.dispose]()` effectuent la même opération de libération.

Lorsque le proxy est appelé après l'appel de `release()`, la réponse est rejected `Promise`.
De plus, si vous passez un proxy libéré comme argument d'une autre fonction plug-in, cela deviendra une erreur de validation pour l'argument.
GC permet également de libérer les tâches de traitement postérieures lors de la fin du contexte d'exécution du JavaScript. Cependant, il s'agit de mécanismes de récupération, et il ne faut pas les utiliser comme alternative définitive à la libération.

Les proxy obtenus à partir de différents valeurs de retour natives, même s'ils représentent la même fonction native, ne garantissent pas qu'ils sont identiques en tant qu'objet JavaScript.

D'autre part, lorsque l'on passe une appelée JavaScript normale depuis le renderer à un plug-in en tant qu'argument, les `release()` ou `[Symbol.dispose]()` ne sont pas ajoutés à cette appelée.
La fonction retournée par `MuonAdhocLibrary.getFunction()` est également différente de celle du proxy. La bibliothèque elle-même est libérée par `MuonAdhocLibrary.release()`.
