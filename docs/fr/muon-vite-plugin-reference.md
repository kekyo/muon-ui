# Référence du plugin muon pour Vite

Sur Android, utilisez `build.targets: ['android']`. Dans le mode simple, utilisez `pluginAccess: false`. Dans le mode validate, définissez les types d'import et les fonctions autorisées. Pour les paramètres de correspondance entre `build.android` et le module virtuel, veuillez consulter [Compiler et distribuer une application Android](./android.md). Les explications concernant les serveurs de développement suivants et CEF s'appliquent à la version desktop.

L’argument `options` du plugin muon pour Vite est facultatif. Sans cet argument, le démarrage en développement et la compilation pour la distribution utilisent les réglages par défaut.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({  // muon Options du plugin Vite
      build: {
        targets: ['linux-amd64', 'windows-amd64'],
        outputRoot: 'release',
        appName: 'my-app',
      },
    }),
  ],
});
```

## Clé root

| Clé | Type | Valeur par défaut | Description |
| :--------------- | :-------------------- | :-------------------------- | :------------------------------------------------------------------- |
| `muonPath` | `string` | Environnement d’exécution muon fourni | C'est le répertoire de runtime muon-core utilisé lors du démarrage du développement. |
| `cefPath` | `string` | Récupération automatique de muon-builder | Déférencement, le répertoire CEF utilisé, ou le racine de l'archive CEF. |
| `stagePath` | `string` | `".muon/<public-target>"` | C'est le répertoire où le runtime muon est placé pour l'exécution du développement. |
| `enableDebugger` | `boolean` | `true` | Lors du lancement du développement, les associations de clés muon de CDP, `F12`, ainsi que les associations de clés de recyclage de `Ctrl+F12`, sont activées. |
| `allowInsecureLocalhost` | `boolean` | `muon.json`, puis `false` | Cela remplace la configuration de la détection d'erreurs de certificat HTTPS invalide de localhost lors du démarrage du développement. |
| `exitWithServer` | `boolean` | `true` | Vérifie si le serveur de développement Vite se termine également en fonction de l'arrêt ou de l'échec de muon-core. |
| `dev` | `object` | `{}` | C'est une configuration de surécriture qui s'applique uniquement au processus muon lié au développement de Vite. |
| `pluginAccess` | `false \| object` | Configuration `plugin` pour `muon.json` | Mode d'exposition de l'API des plugins et configuration de surécriture de virtual module import. |
| `build` | `boolean \| object` | `true` | `vite build` Option qui détermine si un répertoire de distribution sera créé par la suite, ou les options à utiliser lors de sa création. |

- `muonPath`, `cefPath`, `stagePath`, `open`, `enableDebugger`, `allowInsecureLocalhost`, `exitWithServer` ont un impact sur `vite dev`.
  `muon run` lit `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost` et `build.configPath` ; `open` et `exitWithServer` sont ignorés.
  `vite build` Dans ce cas, ces options de démarrage du développement sont ignorées.
- `build: false` entraîne une erreur lors de l'exécution de `muon run` basée sur Vite, où `--assets` est omis.
  Si `--assets` est spécifié, une démarrage basé sur Vite n’est pas utilisé. Par conséquent, l’asset spécifié est démarré comme d’habitude.
- Si des raccourcis relatifs sont spécifiés pour `muonPath`, `cefPath`, `stagePath`, ils seront résolus en tant que raccourcis relatifs depuis le répertoire racine du projet Vite.
- Si `muonPath` est omis, on utilisera `runtime/<public-target>` qui est inclus dans le paquet muon déjà installé.
- Si `cefPath` est omis, muon-builder téléchargera et enregistrera les artefacts CEF testés, en se basant sur les informations de runtime de `muonPath`.
- Lorsque vous définissez un service Node.js dans l'application de bureau, `vite dev` prépare le runtime Node.js nécessaire à ce service, en combinaison avec CEF.
- Si `stagePath` est omis, `.muon/<public-target>` sous le répertoire de projet Vite sera utilisé.
- Si vous activez `enableDebugger`, les réglages de développement activent CDP et permettent d’ouvrir muon DevTools avec `F12` et de redémarrer muon avec `Ctrl+F12`.
  Pour activer muon DevTools dans la version distribuée, configurez `cdp` ou `browser.keybind` dans `muon.json`. Les arguments du plugin Vite servent au développement.
- Si `allowInsecureLocalhost` est spécifié, la valeur sera écrite dans le `network.localAccess.allowInsecureLocalhost` du fichier de configuration généré pour le développement, afin qu'il soit lu après le `muon.json` du projet.
  `vite dev` L'ordre de priorité est celui des options de plug-in Vite explicitées, `muon.json`, `false`.
  `muon run` Dans ce cas, `--allow-insecure-localhost` a la priorité sur les options de l'extension Vite.
  `vite build` ignore les options du plugin Vite, et utilise les valeurs intégrées depuis `muon.json` dans la build destinée à la distribution.
- Si `exitWithServer` est omis ou remplacé par `true`, lorsque muon-core se termine normalement, le serveur dev Vite se termine également.
  L'redémarrage de recyclage de muon ne met pas fin au serveur dev de Vite.
- En cas d'échec de l'exécution de muon-core, ou en cas de fin non nulle autre que le code de fin 88, ou de fin par signal, la raison de la fin est affichée dans les logs de Vite. Si l'exécutable a pu être lancé, le chemin, ainsi que les sorties standard et les erreurs standard, sont également affichés. La capacité de stockage des sorties de diagnostic est de 64 KiB au maximum.
  Par défaut, Vite se termine également, et le code de fin de la CLI devient 1. Si un code de fin non nul est déjà défini, cette valeur est conservée.
- Dans le cas de `exitWithServer: false`, une détection de fin anormale est affichée, mais Vite continue à se lancer, et le code de fin de la CLI ne change pas.
  Si la vitesse est arrêtée depuis la partie Vite, la muon est également arrêtée, et est traitée comme un arrêt normal.

## Clé dev

`dev.config` transmet la valeur de l’application `config` uniquement au processus muon qui démarre avec `vite dev`.
Ces valeurs sont enregistrées dans les paramètres de génération pour le développement, qui sont lus après le `muon.json` du projet.
Par conséquent, le même mot de passe efface les paramètres du projet, tandis que d'autres mots de passe sont ajoutés.

```ts
import { defineConfig } from "vite";
import muon from "muon-ui/vite";

export default defineConfig({
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
      },
    },
  },
  plugins: [
    muon({
      dev: {
        config: {
          apiBaseUrl: "/api",
        },
      },
    }),
  ],
});
```

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com"
  }
}
```

Le code d'application obtient la valeur sélectionnée dans `muon.environments.getConfigValues()`.
`dev.config` est ignoré par `vite build`, `muon run`, les documents distribués, et les paquets après l’installation. Dans ces formats de démarrage, on utilise la valeur habituelle de `muon.json`.
Les valeurs de `dev.config` sont toutes des chaînes de caractères, et elles peuvent être consultées depuis le code renderer. Par conséquent, veuillez ne pas y inclure d’informations confidentielles.

## Démarrer uniquement le serveur Vite

Si vous ne souhaitez pas démarrer muon, et que vous voulez simplement démarrer le serveur de développement Vite normal, spécifiez `--no-muon` après `--`, qui représente la fin des arguments de Vite.

```console
vite dev -- --no-muon
```

Les options Vite telles que port sont spécifiées avant `--`. Les arguments situés après `--` ne sont pas interprétés comme des options Vite.

```console
vite dev --port 3000 -- --no-muon
```

`--no-muon` ne fait que désactiver la gestion du temps de développement de `vite dev` et l’exécution de muon, et est prioritaire par rapport à `muon({ open: true })`. Les autres fonctionnalités du plugin muon de Vite, telles que l’affichage du module virtuel, la configuration de watch et la configuration de muon, restent activées. Les éléments de sortie de muon de `.gitignore` sont également mis à jour. Cela n’a aucun impact sur le fonctionnement de `vite build`.

Lorsque le script de `package.json` correspond à `"dev": "vite dev"`, npm transmet également les arguments à Vite, ce qui se fait comme suit.

```console
npm run dev -- -- --no-muon
```

Si l'on utilise un script qui démarre uniquement le serveur Vite, l'extrémité des arguments peut être incluse du côté du script.

```json
{
  "scripts": {
    "dev:vite": "vite dev --"
  }
}
```

```console
npm run dev:vite -- --no-muon
```

## Clé pluginAccess

`pluginAccess` est une configuration de la même forme que la configuration `plugin` de `muon.json`. Il s’agit d’une configuration permettant de superposer certaines informations provenant de la partie Vite.
En cas d'omission, la configuration `plugin` de `muon.json` est utilisée telle quelle. En cas d'omission de `plugin.mode`, elle est traitée comme `"validate"`.
Dans le mode `validate`, `window.muon` n'est pas publié. Les modules virtuels autorisés sont importés pour appeler les fonctions. La vérification des modules importés est effectuée lors de la compilation. Sur le côté natif, les capacités et les fonctions d'autorisation sont vérifiées. Les appels provenant d'autres codes qui ont obtenu des capacités dans la même page ne sont pas empêchés.
On peut également utiliser le mode validate sur Android. Les plugins externes nécessitent des bibliothèques et des métadonnées adaptées à l'ABI. Les conditions de page et les fonctions correspondantes présentent des contraintes propres à Android. [Paramètres de l'Android](./android.md#importations-en-mode-validate)

```ts
muon({
  pluginAccess: {
    mode: "validate",
    pages: ["asset://main/**"],
    plugins: [
      {
        name: "internal",
        imports: [
          {
            sources: ["src/native/**"],
            allow: ["muon.executor.spawn"],
          },
          {
            packages: ["@example/trusted-muon-helper"],
            allow: ["muon.executor.spawn"],
          },
        ],
      },
    ],
  },
});
```

| Clé | Type | Valeur par défaut | Description |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `mode` | `"validate" \| "simple"` | `plugin.mode` | Espace de noms des plugins et méthode d'exposition des fonctions. |
| `pages` | `readonly string[]` | `plugin.pages` | C'est une liste d’URL permettant de faire référence à l'espace de noms de plugins et aux fonctions depuis la page. |
| `plugins` | `readonly object[]` | `plugin.plugins` | Liste des plugins à activer et des autorisations d'import. |
| `plugins[].name` | `string` | Aucun | C'est le nom de l'extension à activer. |
| `plugins[].allow` | `readonly string[]` | Aucun | `simple` Liste des autorisations pour la publication des chemins de fonction en mode public. |
| `plugins[].imports` | `readonly object[]` | Aucun | Liste des imports de capacités autorisés pour chaque module importateur en mode `validate`. |
| `plugins[].imports[].sources` | `readonly string[]` | Aucun | Vite est la racine du projet, et correspond au chemin d'importation globale par rapport à celle-ci. |
| `plugins[].imports[].packages` | `readonly string[]` | Aucun | Liste de noms de paquets NPM auxquels appartient l'importateur. |
| `plugins[].imports[].allow` | `readonly string[]` | Aucun | C'est le chemin des fonctions de plug-in qui sont autorisées par cet importer. |

- Les différents éléments sont identiques à ceux de `plugin` dans `muon.json`. Les valeurs par défaut non définies sont appliquées aux différents éléments de `muon.json`.

## Clé build

Si on spécifie `build` avec `false`, seule la build normale de Vite sera exécutée, et la création du répertoire pour la distribution muon sera désactivée.
Dans cet état, `muon build` et `muon pack` sont également considérés comme des erreurs, et la build pour la distribution n'est pas effectuée.
Si vous spécifiez un objet dans `build`, vous pouvez transmettre des options supplémentaires au build destiné à la distribution muon après `vite build`.
Lorsque `true` est spécifié dans `build`, ou lorsqu'il est omis, il est traité comme équivalent à `{}`.

Lorsque vous définissez un service Node.js, `muon build` et `muon pack` contiennent le code du service ainsi que les paquets dépendants à exécuter. Le lanceur de distribution prépare Node.js qui répond aux conditions de version de chaque service lors de l'exécution. [Configuration du service](./services.md)

| Clé | Type | Valeur par défaut | Description |
| :----------------- | :------------------ | :----------------------------- | :------------------------------------------------------------------------------ |
| `targets` | `readonly string[]` | Tous les ordinateurs de bureau cibles | C'est la liste des IDs de cibles publiques qui font l'objet de la construction. |
| `allTargets` | `boolean` | `targets` Lorsqu'il est omis, il correspond à `true` | Il s'agit de savoir si les paquets installés construisent tous les cibles desktop correspondantes. |
| `appName` | `string` | `name` de `package.json` | C'est le nom du fichier de l'application launcher. |
| `appId` | `string` | `name` de `package.json` | C'est l'ID de base de l'identificateur de l'application en temps réel. Sur les cibles Windows, `<appId>.<arch>` est intégré. |
| `outputRoot` | `string` | `"."` | C'est le répertoire parent qui crée des répertoires de sortie par type de cible, comme celui de `dist-muon/linux-amd64/`. |
| `configPath` | `string` | Découverte automatique | Fichier de configuration muon inséré dans le temps d’exécution et le lanceur. |
| `iconPath` | `string` | `muon.json` ou l'icône par défaut pour muon | Fichier PNG utilisé comme icône statique. |
| `distributionFiles` | `readonly string[]` | `files` de `package.json` | C'est une liste de fichiers qui sont copiés en plus directement sous le répertoire de distribution. |
| `windowsResource` | `object` | `windows.resource` | Les métadonnées de ressources qui sont intégrées au lancement de Windows et à l'installateur/démontable NSIS. |
| `windowsCodeSigning` | `object \| false` | `windows.codeSigning` | C'est un commande de codage externe pour les fichiers exécutables Windows. |
| `linuxDesktop` | `object` | `linux.desktop` | Metadonnées pour l'entrée de bureau Linux et les icônes. |
| `packageDirectory` | `string` | Paquet muon déjà installé | C'est le répertoire du paquet muon, qui contient les fichiers `runtime/` et `native/`. |

- Si `targets` et `allTargets` sont tous deux omis, le paquet muon déjà installé générera tous les cibles desktop correspondantes.
  Si `allTargets` vaut `true`, ce réglage est prioritaire sur `targets`.
  On peut spécifier l’un des éléments `linux-amd64`, `linux-armhf`, `linux-arm64`, `windows-i686`, `windows-amd64`, `android` dans le `targets`.
- Si `appName` est omis, il sera généré à partir de `name` situé dans `package.json`.
  Si `name` n’existe pas, on utilise `muon-app`.
  Pour les noms de paquets avec scope, on utilise le nom sans scope, et les caractères qui ne peuvent pas être utilisés comme nom de lanceur sont normalisés en `-`.
  Dans les systèmes Windows cibles, le caractère `.exe` est ajouté automatiquement.
- Même en omettant `appId`, on génère l’ID de base à partir de `name` situé dans `package.json`.
  `@scope/name` devient `scope.name`, et les autres caractères inutilisables sont normalisés en `-`.
  Sur le système cible Linux, les valeurs générées sont simplement insérées dans `muon-core` sous la forme de `launcher.appId`.
  Sur le target Windows, insérez `<appId>.amd64` dans `windows-amd64` et `<appId>.i686` dans `windows-i686`.
- Si des raccourcis relatifs sont spécifiés pour `outputRoot` et `configPath`, ils seront résolus en tant que raccourcis relatifs depuis le répertoire racine du projet Vite.
  Si `configPath` est omis, la recherche se fait dans l’ordre de `muon.json5`, `muon.jsonc`, `muon.json`, depuis le répertoire racine du projet Vite.
  Si le fichier de configuration n'existe pas, il sera traité comme correspondant à `{}`.
- `iconPath` est résolu comme un chemin relatif depuis le répertoire racine du projet Vite.
  `windowsResource.iconPath` et `linuxDesktop.iconPath` sont des overrides qui s'appliquent respectivement uniquement à chaque cible.
- Si `distributionFiles` est omis, alors `files` situé dans `package.json` sera utilisé comme liste de candidats.
  Si cette option est spécifiée, elle sera prédominante sur `files` de `package.json`. Un tableau vide sera traité comme un fichier supplémentaire.
  Le passe candidat ne prend en charge que les passe relatifs, les passe absolus ne peuvent être utilisés.
  Ce qui est copié est généralement uniquement les fichiers. L'endroit de copie est le dossier `basename` situé directement sous le répertoire de distribution cible.
  Les inclinations/exclusions implicites pour les répertoires, glob, et npm ne seront pas déployées.
  Les sous-répertoires de la passe, `asset.sourcePath`, `node_modules`, `.git`, ainsi que le répertoire de distribution de sortie sont exclus.
  Si plusieurs candidats sont copiés vers le même `basename`, cela entraînera une erreur.
- Lorsque la version de bureau est construite avec le plugin Vite, `build.outDir` de Vite est utilisé comme source d'assets, et les assets dans le ZIP bénéficient d'un préfixe `main/`.
  Par conséquent, les assets après la construction peuvent être référencés depuis `asset://main/`.
- `windowsResource` accepte le même mot de passe que `windows.resource` de `muon.json`, et est traitée avec la même priorité que l’option `--windows-*` de la CLI.
- `windowsCodeSigning` accepte le même mot de passe que `windows.codeSigning` de `muon.json`. Si `false` est spécifié, la configuration de signature de `muon.json` sera désactivée.
- `linuxDesktop` accepte le même mot de passe que `linux.desktop` de `muon.json`, et est traitée avec la même priorité que l’option `--linux-*` de la CLI.

> Note : `packageDirectory` concerne les arguments destinés aux tests et à la vérification des paquets.
> Les explications seront omises.

## Créer une AppImage

`vite build` Il génère le répertoire de distribution. Si vous souhaitez créer un fichier d'exécution unique pour Linux, appelé AppImage, exécutez la commande suivante depuis le répertoire racine du projet.

```bash
npx muon pack --type appimage --target linux-amd64
```

`muon pack` lit la configuration muon de `vite.config.*` et exécute le processus de génération d'un AppImage depuis la build Vite. L'étape préalable `vite build` est inutile. La forme de distribution est spécifiée via l'option `--type` de la CLI. Le plugin Vite ne dispose pas d'options `type` ou `pack` permettant de spécifier la forme de distribution.

Pour enregistrer dans le script npm, veuillez ajouter les éléments suivants dans `scripts` de `package.json`.

```json
{
  "scripts": {
    "pack:appimage": "muon pack --type appimage --target linux-amd64"
  }
}
```

Cela peut être exécuté depuis `npm run pack:appimage`. Pour les détails concernant l’endroit d’envoi des résultats, les spécifications pour ARM, ainsi que les outils nécessaires, veuillez consulter [Créer et exécuter une AppImage](./muon-cli-advanced-topics.md#créer-et-exécuter-une-appimage).
