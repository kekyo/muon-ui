# Premiers pas avec muon

Ces étapes concernent Linux et Windows. Pour configurer Android et créer un APK, consultez [Compiler et distribuer une application Android](./android.md).

Créons une première application avec muon.
Il est facile de créer une application muon ou de convertir une application web existante en application muon.

Pour le constater, partez d’un projet web classique.
Utilisez un [modèle Vite](https://vite.dev/guide/) pour créer le projet « my-muon-app » comme d’habitude.

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

Nous avons choisi React avec TypeScript. Vous pouvez choisir une autre option.
Nous vous conseillons d’utiliser TypeScript. Nous verrons pourquoi plus loin.

Installez les paquets nécessaires et lancez l’application avec les commandes suivantes.

```bash
cd my-muon-app
npm install
npm run dev
```

Une fois le serveur Vite démarré, cliquez sur le lien affiché pour ouvrir la page dans votre navigateur.
Pour l’instant, il s’agit d’un projet Vite standard, sans muon.

Il suffit de deux étapes pour ajouter muon à ce projet.

1. Installer le paquet muon
2. Configurer le plugin muon pour Vite

C’est tout. Les deux étapes sont simples.

## Installer le paquet muon

Le paquet muon (nom officiel: `muon-ui`) est installé dans `devDependencies`

```bash
npm install -D muon-ui
```

Le paquet muon comprend les éléments suivants

- muon CLI
- muon Vite extension
- Définition de la typologie TypeScript des plugins intégrés muon
- Set de bits muon par plateforme

CEF est obtenu depuis le CDN officiel au moment où cela est nécessaire. Lorsque le service Node.js est défini dans l'application de bureau, muon obtient également la version runtime de Node.js depuis le site de distribution officiel.

## Configurer le plugin muon pour Vite

La préparation est presque terminée, il suffit d’installer le paquet muon. Ensuite, il faut activer le plugin Vite de muon, afin de pouvoir utiliser la méthode HMR (Hot Module Replacement) et de compiler les applications basées sur muon.

Pour expliquer HMR aux personnes qui ne la connaissent pas, on peut dire que pendant le développement, Vite fonctionne comme un serveur virtuel. Il permet d’afficher des pages sur le navigateur. De plus, lors de la modification des pages, les modifications sont affichées presque en temps réel.
En d'autres termes, c'est une fonction très pratique qui permet de visualiser automatiquement le résultat de l'édition.

L’extension Vite de muon est compatible avec HMR. Elle permet de lancer muon en remplacement du navigateur, afin que HMR puisse fonctionner via l’application muon.
Pour activer cela, ajoutez le code suivant à `vite.config.ts`

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // Plugin React
    muon(),   // Ajoutez le plugin muon
  ],
})
```

`defineConfig()` Veuillez ajouter `muon()` à la table de `plugins` des arguments. Ainsi, les plugins muon et Vite seront activés. La préparation est terminée.

Enfin, nous allons démarrer le muon.

```bash
npm run dev
```

Ainsi, la fenêtre contenant les informations sur le muon et votre page devraient s’afficher !

![Get started](../../images/get-started.png)

Modifiez le code source de la page et vérifiez que le fonctionnement de l'HMR est identique à celui lors de l'affichage dans le navigateur.
Par exemple, si l'on remplace la ligne `<h1>Get started</h1>` dans `src/App.tsx` par `<h1>Get started with muon!</h1>` et qu'on sauvegarde le fichier, l'affichage de la fenêtre muon sera également remplacé instantanément, sans avoir besoin de redémarrer l'application.

Cliquez sur le bouton « Count is 0 » au centre de la page et vérifiez que le compteur augmente.
Avec cela, nous pouvons confirmer que le React du template Vite fonctionne correctement.

Si vous cliquez sur un bouton comme « Explore Vite », une nouvelle fenêtre affiche une page qui risque de vous décevoir.

![Forbidden](../../images/forbidden.png)

C’est le signe que la liste d’autorisation de muon filtre bien l’accès au réseau.
Cette bouton essaie d’afficher le site officiel de Vite (`https://vite.dev/`). Cependant, par défaut, muon ne permet l’accès qu’aux ressources locales. Par conséquent, l’accès aux autres contenus du site est interdit.
La méthode de définition de cette liste blanche sera détaillée dans un chapitre distinct.

Appuyez sur `F12` pour ouvrir les DevTools de muon.

![muon DevTools](../../images/devtools.png)

CDP (Chrome DevTools Protocol) est également activé. Vous pouvez piloter l’application avec Playwright ou la déboguer dans VS Code. Le chapitre sur les DevTools fournit plus de détails.

`Ctrl+F12` Il est possible de redémarrer le système avec muon via la clé. Le redémarrage par recyclage peut être utilisé lorsque des mises à jour qui ne peuvent pas être reflétées par HMR, comme les modifications de `muon.json`, sont effectuées.

## Compilation en vue de la distribution

Lorsque l’implémentation de l’application muon est en partie terminée, il devient important de savoir comment la distribuer aux utilisateurs.
Si vous utilisez muon, il est également facile de générer un ensemble de fichiers à distribuer. Cependant, avant cela, il est nécessaire d'ajouter le nom de l'application et les crédits correspondants.

Ces éléments, en suivant les conventions des paquets NPM, seront reflétés s'ils sont décrits dans `package.json`.
Par exemple

```json
{
  "name": "my-muon-app",
  "version": "0.1.0",
  "description": "First time muon app.",
  "files": [
    "README.md",
    "LICENSE",
    "dist"
  ],
  // :
  // :
}
```

En le décrivant de cette manière, il est possible de refléter le nom, la version et l’explication de l’application muon.

Si on spécifie un fichier normal pour `files`, les fichiers qui répondent aux conditions sont copiés en plus au niveau du répertoire de distribution.
Dans l'exemple ci-dessus, les éléments `README.md` et `LICENSE` sont inclus.
Les parcours résolus en tant qu'objets, comme indiqué dans le cas `dist`, sont exclus de la liste des objets à copier supplémentaires.

Lorsque la préparation est terminée, exécution de `npm run build` générera également le répertoire pour la distribution muon, après la build normale de Vite.

```bash
npm run build
```

> Note : C'est une autre dénomination de `vite build` définie dans `scripts` de `package.json`.

Les fichiers produits dans `build.outDir` de Vite sont regroupés dans `assets.zip`.
Lorsque vous définissez un service Node.js, le code du service et les paquets dépendants sont placés dans le répertoire de distribution. Lors de la première démarrage sur le serveur de distribution, le lancement muon prépare le Node.js nécessaire pour que les conditions de version de chaque service soient satisfaites.
Par défaut, tous les cibles de bureau sont construites et exportées dans le répertoire `dist-muon/`.

```text
dist-muon/
├── linux-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-arm64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-armhf/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── windows-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project.exe
└── windows-i686/
    ├── assets.zip
    ├── :
    └── vite-project.exe
```

Si vous souhaitez spécifier en détail les cibles et les destinations de l'exportation, cela peut être fait via le paramètre `build` du plugin Vite

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({
      build: {  // Spécification des options de build
        targets: ['linux-amd64', 'windows-amd64'],
        iconPath: 'icons/app.png',
        distributionFiles: ['README.md', 'LICENSE'],
        linuxDesktop: {
          name: 'My App (linux)',
        },
        windowsResource: {
          productName: 'My App (windows)',
        }
      },
    }),
  ],
});
```

Les cibles de bureau qui peuvent être spécifiées dans `build.targets` sont les suivantes.

- Target Linux : `linux-amd64`, `linux-armhf`, `linux-arm64`
- Cibles Windows : `windows-i686`, `windows-amd64`

Par défaut, le nom du fichier exécutable de l'application est généré à partir de `name` dans `package.json`. Dans le cas d'un nom de paquet avec scope, on utilise le nom sans le scope.
De plus, si l'on place une image en format PNG qui sert d'icône dans `build.iconPath`, elle fonctionnera comme l'icône de l'application muon.
Si `build.distributionFiles` est spécifié, il sera prioritaire par rapport à `files` de `package.json`. Si une chaîne vide est spécifiée, aucune copie supplémentaire n’est effectuée.
Comme dans l'exemple ci-dessus, il est également possible d'ajouter des spécifications propres aux cibles Linux ou Windows.

## Création des paquets

muon permet également de générer facilement des paquets de distribution, tels que les installateurs et les archives.

Si la préparation de la version distribuée de la section précédente est terminée, il suffit d'exécuter le commande `muon pack`

```bash
npx muon pack
```

> Remarque : Si vous avez du mal à vous souvenir de ce qui précède, je pense qu'il serait possible d'ajouter une entrée `pack` dans `scripts` de `package.json`. C'est ce que je fais :)

`muon pack` crée le répertoire de distribution selon la même séquence de construction que `muon build`, puis le paquette sous la forme spécifiée.

- Si le plugin muon Vite est disponible, l'opération `vite build` est exécutée pour générer l'application muon.
- Si le plugin muon Vite n’est pas disponible, `vite build` ne sera pas exécuté. Les assets déjà existants seront utilisés.

Par la suite, les documents finaux sont affichés sous la forme spécifiée, avec `artifacts/`.
Les fichiers de travail générés pendant la création de paquets, tels que le arbre de paquets de `deb` et le script `.nsi` de `nsis`, sont créés sous le répertoire `.muon/pack/`.

En exécutant `muon pack` avec la configuration définie, un paquet est généré pour tous les détails de bureau cibles.
Voici un exemple de spécification des options

```bash
npx muon pack --target windows
npx muon pack --target amd64
npx muon pack --type tgz
npx muon pack --type nsis
npx muon pack --type appimage --target linux-amd64
npx muon pack --target linux-amd64 --type tgz,deb
npx muon pack --target windows-amd64 --type nsis
```

- L'objectif peut être spécifié comme `--target` ou `--all`. Si il n'est pas spécifié, la configuration `build` du plugin Vite sera utilisée.
  Si le plugin muon Vite n’est pas disponible, ou si le cible est omis, tous les cibles de bureau sont considérées comme des candidats au paquet.
  En plus du nom de cible complet, on peut également spécifier les noms des plateformes `linux`, `windows`, ainsi que les noms des architectures `amd64`, `arm64`, `armhf`, `i686`.
- `--type` peut être défini comme `zip`, `tgz`, `tar.gz`, `deb`, `appimage`, `nsis`, ou plusieurs valeurs peuvent être spécifiées séparées par des virgules.
  Lors de l'omission, tous les valeurs `zip`, `tgz`, `deb`, `appimage`, `nsis` sont prises en compte.
- `zip` ne peut être utilisé que sur des systèmes Windows cibles. Il s’agit d’un fichier ZIP portable qui contient chaque `<packageName>/<target>` répertoire.
- `tgz` ou `tar.gz` ne peuvent être utilisés que sur des systèmes cibles Linux. Il s’agit de fichiers tar comprimés en format gzip, portables, qui contiennent chacun un répertoire `<packageName>/<target>`.
  `tgz` est une autre nom de `tar.gz`, et le nom du fichier de sortie est toujours `*.tar.gz`.
  Les distributions portables ne contiennent pas de CEF binaire et de l'exécutable Node.js. Lors de la première démarrage, CEF est déployé directement sous le répertoire `<packageName>/<target>`, et l'exécutable Node.js est déployé sous le répertoire `runtimes/node/` uniquement si nécessaire.
  Le profil utilise également `profile/` qui se trouve dans le même répertoire.
- `appimage` est un fichier exécutable unique destiné à Linux. Il est envoyé vers `artifacts/<packageName>-<version>-<target>.AppImage`.
  CEF est obtenu lors de la première démarrage. Pour plus d'informations sur l'environnement de création et la manière de l'utiliser, veuillez consulter [Créer et exécuter une AppImage](./muon-cli-advanced-topics.md#créer-et-exécuter-une-appimage).
- `deb` ne peut être utilisé que sur des systèmes cibles Linux. Il est nécessaire que `dpkg-deb` figure dans le PATH de l'environnement d'exécution.
  Sur Debian/Ubuntu, l'installation peut se faire via `sudo apt install dpkg-deb`.
- `nsis` ne peut être utilisé que sur des systèmes Windows. Il est nécessaire que `makensis` figure dans le PATH de l'environnement d’exécution.
  Sur Debian/Ubuntu, l'installation peut se faire via `sudo apt install nsis`.
  Dans un environnement Windows, il est possible de le télécharger depuis [Nullsoft Scriptable Install System](https://nsis.sourceforge.io/Main_Page).
- Les combinaisons qui ne correspondent pas à la forme spécifiée et au cible sont ignorées. Seules les combinaisons valables sont générées.
  Par exemple, `muon pack --type nsis` ne génère que le NSIS pour les ordinateurs cibles Windows, et ne génère rien pour les ordinateurs cibles Linux.
- Les options CLI peuvent être spécifiées de la même manière que `--icon`, `--windows-icon`, `--linux-desktop-id`, etc., qui peuvent être définis par `muon build`.
  `packageName`, `version`, `description`, `author` peuvent utiliser `package.json` comme valeur par défaut, et peuvent être modifiés via les options CLI.
- Dans `muon pack`, la valeur spécifiée de `--package-version` est également utilisée comme fallback pour `package.json.version` dans la version des ressources Windows.
  Par exemple, si vous souhaitez appliquer une version provenant de Git à partir de [screw-up](https://github.com/kekyo/screw-up/), vous pouvez le spécifier comme indiqué dans `npx muon pack --package-version "$(screw-up format -e '{version}')"`.

---

## Pour aller plus loin sur l’architecture de muon

J'espère que les explications jusqu'à présent ont permis de comprendre les bases de l'implémentation de l'application muon.
Les lecteurs qui lisent ce texte ont peut-être déjà eu affaire à Electron. C’est pourquoi je vais expliquer brièvement les différences dans la structure interne des deux.

La différence décisive réside dans le point de départ du code d’application décrit par les développeurs, et dans les couches qui gèrent le cycle de vie de l’interface utilisateur.

- Electron hérite de [Modèle multiprocesseur de Chromium](https://www.electronjs.org/docs/latest/tutorial/process-model).
  Les points d'entrée prévus par les développeurs sont exécutés dans le processus principal de l'environnement Node.js. Là, on crée `BrowserWindow` afin de charger la page dans le processus renderer de Chromium.
  Le JavaScript dans la page s'articule avec le processus principal via les API IPC généralement publiées via le script preload.
- Dans la version de bureau de muon, le processus muon-core initialise CEF.
  Le processus de navigateur CEF gère le cycle de vie de l’application, les fenêtres et la vie de l’extension muon. La principale source d’information pour les développeurs est les pages qui sont chargées dans le processus de rendu de CEF.
  Les fonctions du plugin muon sont publiées dans la page en tant qu’API asynchrone qui passe par le CEF IPC.
- Sur le bureau, on peut exécuter [Services Node.js](./services.md) dans un processus distinct. La page appelle les méthodes publiées par le service.

Electron:

```mermaid
flowchart LR
  Main["Main process<br/>Node.js + Electron APIs"]
  Renderer["Chromium renderer process(es)<br/>Page JavaScript"]
  Main -->|"Create BrowserWindow<br/>and load pages"| Renderer
  Main <-->|"IPC, usually exposed through preload"| Renderer
```

muon（Linux・Windows）

```mermaid
flowchart LR
  subgraph Browser["CEF browser process"]
    Core["muon core<br/>C++ / CEF"]
    Runtime["muon plugin runtime"]
    Core --- Runtime
  end
  subgraph Renderers["CEF renderer process(es)"]
    Page["Application page<br/>JavaScript"]
  end
  Core -->|"Create window and load page"| Page
  Page <-->|"CEF IPC / asynchronous facades"| Runtime
```

Du point de vue des développeurs, l'origine principale de l'application muon est la page lue, et les mêmes méthodes de développement que les applications web courantes de Vite ou React peuvent être utilisées.
À l'intérieur, l'initialisation des paramètres, de la liste blanche, des plug-ins et du runtime se fait avant la création des fenêtres. Cependant, les développeurs n'ont pas besoin de les implémenter en tant que JavaScript pour le processus principal.
Grâce au modèle au centre de cette page, si vous avez déjà de l'expérience dans le développement d'applications web, vous pouvez commencer à développer l'application muon.

Cela ne signifie pas que toutes les opérations doivent être implémentées dans le JavaScript intégré à la page.
Par exemple, la récupération et le stockage des données peuvent être confiés aux API Web distants, [Services](./services.md), aux programmes externes, [plugins muon](./muon-plugin-develop.md).

- Veuillez examiner si cela devrait être implémenté en tant que services en nuage ou comme API web sur des machines virtuelles hébergées.
- Dans les services Node.js de bureau, vous pouvez utiliser les modules standard de Node.js et les paquets npm.
- En utilisant [`muon.executor` Plugins](./muon-built-in-plugin-reference.md), il est possible d'appeler des programmes externes pour qu'ils s'en occupent.
- De plus, si vous souhaitez intégrer des fonctionnalités native de l'OS, vous pouvez également implémenter le plugin muon.
