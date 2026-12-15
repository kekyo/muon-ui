# Développement de plugins externes avec le SDK autonome et distribution via npm

En ajoutant `muon-plugin-sdk` comme dépendance de développement, il est possible de créer des plugins C/C++ sans avoir besoin de récupérer le répertoire muon-ui. CEF utilise le même ABI C sur Linux, Windows et Android. Les autorisations d’enregistrement et d’accès aux applications sont spécifiées dans les `muon.json` de l’application.

Pour implémenter des services, vous pouvez générer un modèle spécifique à l'aide de `init --kind service`. Pour les API TS pour QuickJS, la communication avec l'écran, et les appels natifs depuis le service, veuillez consulter [Services en arrière-plan](services.md).

## Votre premier plugin

Exécution dans le répertoire de l’application. Les standards sont C++20, cardio, Make et pkg-config. Veuillez utiliser la même version que celle de muon-ui pour l’SDK.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

Le `plugin.cpp` généré publie le `muon.counter.increment`. JavaScript renvoie le `Promise<number>`, et implémente les boucles de fin et de fin d'exécution asynchrone pour cardio. Si vous choisissez C99, ajoutez `--language c` à `init`. La version C ne lie pas cardio et utilise la boucle de fin. Pour l'initialisation, les métadonnées de type et la propriété des valeurs, veuillez consulter [Description du plugin ABI](muon-plugin-develop.md).

## Vérifier et installer les prérequis

Le système standard pour l'hôte de développement est Linux. Pour Windows, on utilise MinGW ; pour Android, on utilise le NDK pour la compilation. `doctor` permet de sélectionner la langue et les outils nécessaires pour le mode de compilation, d'entrer les liens correspondants dans le SDK, de vérifier les bibliothèques pertinentes pour sysroot et pkg-config. Les éléments manquants sont affichés ensemble, et des instructions pour l'installation des commandes ou les documents officiels sont fournis. Cette vérification est également effectuée au début de la compilation.

| Les éléments nécessaires | Exemple d’installation sur Debian et Ubuntu ou méthode de configuration |
| --- | --- |
| Node.js | Utilisez la version correspondante indiquée dans le package.json de l'SDK. Vous pouvez utiliser Node.js 24. |
| Make・pkg-config・GCC | `sudo apt install build-essential pkg-config` |
| C++ et la bibliothèque de développement Linux cardio | `sudo apt install libglib2.0-dev`. GIO 2.74 ou une version ultérieure est nécessaire. |
| Build individuel avec CMake | `sudo apt install cmake`. Utilisez CMake 3.24 ou une version ultérieure. |
| Windows i686・amd64 | `sudo apt install mingw-w64` |
| Cross-compiler pour Linux armhf・arm64 | `sudo apt install g++-arm-linux-gnueabihf g++-aarch64-linux-gnu` |
| Android | Exécutez `sdkmanager "ndk;29.0.14206865"` avec Android command-line tools et configurez `ANDROID_HOME`. |

Il y a des détails concernant [Introduction à Node.js](https://nodejs.org/en/download), [Conditions de compilation de GLib](https://docs.gtk.org/glib/building.html), [CMake](https://cmake.org/download/), [MinGW-w64](https://www.mingw-w64.org/getting-started/) et [Introduction de NDK](https://developer.android.com/studio/projects/install-ndk). Les commandes de diagnostic ne permettent pas l'installation ou l'acceptation des licences.

```bash
npx muon-plugin doctor --target windows-amd64 --language c
npx muon-plugin doctor --target android-arm64-v8a --android-sdk-path "$ANDROID_HOME"
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64 --json
```

À Crossville, les bibliothèques GLib destinées aux hôtes ne sont pas considérées comme des bibliothèques de cible. Des bibliothèques de développement spécifiques pour les CPU cibles sont prévues, et l'emplacement est spécifié par `--sysroot` ou `--pkg-config-directories`. Si nécessaire, le compilateur peut être spécifié par `--cc` et `--cxx`. Les arguments de compilateur ne sont pas inclus dans ces options.

```bash
npx muon-plugin doctor --target linux-arm64 --sysroot /opt/sysroots/arm64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-arm64 --sysroot /opt/sysroots/arm64
```

Si les bibliothèques externes doivent également être inclus dans le diagnostic, veuillez indiquer la méthode d'installation en utilisant le format pkg-config dans la configuration de build `packages`. Veuillez indiquer la méthode d'installation qui convient à l'environnement concerné par la bibliothèque. Il s'agit d'une configuration de vérification de l'existence ; les paramètres de liens réels doivent être définis séparément via Make ou CMake.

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

Pour les applications qui ne utilisent que les plugins NPM prêts à l'emploi, il n’est pas nécessaire d’avoir le SDK, le compilateur ou le NDK pour les plugins. Pour créer un APK Android, il est également nécessaire de disposer de [Environnement pour l’application](android.md), qui comprend le JDK spécifié par muon-ui, ainsi que les outils Android SDK.

## Choisir la plateforme cible

| Élément | Nom de l'objet du SDK |
| --- | --- |
| CEF / Linux | `linux-amd64`, `linux-armhf`, `linux-arm64` |
| CEF / Windows | `windows-i686`, `windows-amd64` |
| Android | `android-arm64-v8a`, `android-x86_64` |

Dans le `targets` du plugin, décrivez l'objet à fournir. Si l'objet demandé lors de la compilation de l'application n'apparaît pas comme résultat, cela entraînera une erreur. En utilisant `build` pour chaque objet dans le même répertoire de sortie, il est possible de regrouper les résultats dans un `muon-plugin.json` commun. Si vous avez changé de nom ou de catalogue de fonctions, veuillez utiliser un nouveau chemin de sortie.

En C++, on utilise la même header, définition et bibliothèque partagée cardio que celle de l'objet concerné. Le cardio fourni avec le SDK est destiné à la liens ; dans les applications, on utilise le runtime de muon. Ne fournissez pas de cardio différent ou de runtime C++ en tant que plugins. Le SDK compare l'ABI avec les identifiants des headers cardio, mais ne garantit pas la compatibilité binaire entre compilateurs différents ou avec des SDK futurs.

Le niveau minimum par défaut d'Android est l'API 24. Les plugins et services natifs qui utilisent les nouvelles API du NDK doivent spécifier le niveau d'API nécessaire dans la section `androidApi` de la configuration de la build. Par exemple, si vous spécifiez 33, l'SDK compilera pour l'API 33 et enregistrera cette valeur dans le manifeste de distribution. L'application à intégrer doit spécifier une valeur ou supérieure à celle-ci dans la section `android.minSdk`. Le runtime C++ utilise `c++_shared`, et les bibliothèques partagées dépendantes sont également prises en charge pour des pages de 16 KiB. [Configurations de plateforme Android pour NDK](https://developer.android.com/ndk/guides/cmake#android_platform) [L'exécutable C++ d'Android](https://developer.android.com/ndk/guides/cpp-support) [Adaptation à la taille des pages](https://developer.android.com/guide/practices/page-sizes)

Lorsque vous incluez une bibliothèque partagée prête à être compilée pour Android, spécifiez son nom dans `dependencies` avec le même nom de fichier que le nom enregistré dans l'ELF (SONAME). Si la bibliothèque fournie depuis l'extérieur ne dispose pas de SONAME, spécifiez ce nom de fichier également dans `androidDependenciesWithoutSoname` des paramètres de compilation, pour chaque ABI. Par exemple, spécifiez `{ "android-arm64-v8a": ["libvendor.so"] }`. Cette spécification peut être utilisée pour les bibliothèques dépendantes standard. L'SDK enregistre le SHA-256 du fichier binaire original dans le manifeste de distribution, et le constructeur d'APK arrête la construction si l'ABI contient des bibliothèques du même nom mais avec des contenus différents. [Gestion de SONAME par Android Linker](https://github.com/aosp-mirror/platform_bionic/blob/main/android-changes-for-ndk-developers.md#missing-soname-enforced-for-api-level--23)

## Utiliser le plugin uniquement dans l’application

Il n'est pas nécessaire de convertir le plugin en package NPM. Décrivez un chemin relatif vers la configuration de source dans l'`muon.json` de l'application. La CLI et Vite compilent la source avant de charger le catalogue de fonctions. Le produit final est placé dans l'`.muon/plugins/` de l'application.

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

Pour `native.source`, spécifiez les paramètres de build ; pour `native.manifest`, spécifiez le `muon-plugin.json` prêt à l'emploi ; pour `native.package`, spécifiez le nom du paquet NPM. Choisissez l'un de ces trois options. `name` doit correspondre au nom d'enregistrement du produit final. Le nom d'enregistrement, le nom du paquet NPM et le nom du fichier de la bibliothèque sont différents.

Lors du build de la source depuis l'application, on peut également spécifier `native.sysroot` et `native.androidSdkPath`. Si les conditions de compilation croisée varient d'une source à l'autre, l'auteur peut exécuter `build`, et l'application peut également utiliser une méthode pour se référer à ce `native.manifest`. `signature` et `salt` doivent être définis pour chaque cible à partir du produit final, donc ils ne sont pas spécifiés dans les entrées où on indique `native`.

## Compiler avec Make, CMake ou un système personnalisé

Make compile le `sources` de `muon-plugin.build.json`. On peut passer `CPPFLAGS` ou `LDLIBS` avec `build.args`. La version minimale du SDK doit être recompilée à chaque appel, ce qui signifie que les modifications des headers et des flags sont également prises en compte. Si vous avez besoin d'une build incrementale par objet, préparez vous-même le Makefile ou CMake. Dans les chemins du Make standard, on peut utiliser des caractères alphabétiques et `_ . / + -`. Pour les chemins contenant des espaces, utilisez CMake ou une build personnalisée.

Le modèle de CMake est créé comme suit : on utilise `find_package(MuonPlugin CONFIG REQUIRED COMPONENTS Cardio)` et `Muon::Cardio`. Dans la version C, on utilise `find_package(MuonPlugin CONFIG REQUIRED)` et `Muon::Plugin`.

```bash
npx muon-plugin init native/counter --name counter --build-system cmake
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

Si vous souhaitez seconder uniquement le SDK dans les projets existants, vous pouvez procéder à la configuration de l'environnement avant de faire la compilation. `env --shell` s'applique aux shells POSIX. Vous pouvez également utiliser `env` pour retourner des données JSON. Si vous souhaitez exécuter directement le fichier Makefile généré, veuillez également configurer cette environnement.

```bash
eval "$(npx muon-plugin env --target linux-amd64 --shell)"
pkg-config --cflags --libs muon-plugin-cardio
make -C native/counter
cmake -S native/counter -B .build/counter -DMuonPlugin_DIR="$MUON_SDK/cmake" -DMUON_PLUGIN_TARGET=linux-amd64 -DMUON_PLUGIN_OUTPUT_DIRECTORY="$PWD/.build/plugin" -DMUON_PLUGIN_OUTPUT_NAME=counter
```

Toute build est spécifiée par `build.system: "custom"` et `commands`. Chaque commande est exécutée sans passer par le shell. Pour les arguments et les chemins des fichiers dépendants, on peut utiliser `{{source}}`, `{{build}}`, `{{output}}`, `{{sdk}}`, `{{target}}` de fonctionity. `build.directory` est un chemin relatif provenant de la configuration source. Le produit est placé dans `{{build}}`, et le plugin complète est exportée dans `{{output}}`. L'outil supplémentaire est ajouté à l'objet de diagnostic dans `build.tools`.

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

Dans cet exemple, nous supposons qu'un fichier CMakeLists.txt unique détermine l'emplacement final en utilisant la variable d'environnement `MUON_OUTPUT`. Les raccourcis relatifs tels que `./compile` pour `commands[].command` et `tools` sont déterminés en se basant sur `build.directory`. Même dans une build personnalisée, l'SDK utilise le header public et les définitions de compilation, puis passe par la même vérification du résultat final.

## Code source externe et bibliothèques partagées classiques

Les sources des fournisseurs et des sous-modules peuvent utiliser le mode de compilation de ce projet. Les codes de connexion et les paramètres de compilation pour muon sont placés dans votre domaine de gestion, afin de ne pas enregistrer les produits dans les sources externes ou node_modules. Dans [exemples autonomes](../../sdk/examples/README_fr.md), les bibliothèques C de d'autres répertoires sont intégrées via le `add_subdirectory` de CMake, et sont appelées depuis les plugins C.

Lorsque vous spécifiez directement les paramètres de build provenant de sources externes ou de node_modules via la CLI, veuillez indiquer l'emplacement de sortie que vous gérez dans `--out`. Si cela est omis, le résultat sera écrit dans `.muon-plugin/`, juste à côté du fichier de configuration. Dans le `native.source` de l'application, c'est l'application qui spécifie l'emplacement de sortie.

Si vous souhaitez conserver la bibliothèque partagée, décrivez les chemins spécifiques pour chaque objet dans `dependencies`. Les `muon_init_plugin` ne sont pas nécessaires pour les bibliothèques dépendantes normales. Les fichiers nécessaires uniquement pendant le développement, comme les bibliothèques d'importation de Windows, sont répartis dans `linkLibraries`.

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

Lors de la vérification des résultats, on lit les valeurs DT_NEEDED de l'ELF et l'importation des PE, afin de s'assurer que toutes les dépendances habituelles sont bien présentes. Les bibliothèques ayant des noms identiques mais contenu différent, ainsi que les substitutions de liens de run-time réservés, sont rejetées. Sur Linux, on spécifie le RPATH ou le RUNPATH de `$ORIGIN` pour la bibliothèque qui fait référence à la dépendance placée à côté. Ces paramètres sont déjà configurés dans les modèles de Make et CMake du SDK. La configuration se base sur [Spécifications du linker dynamique](https://man7.org/linux/man-pages/man8/ld.so.8.html) et [Recherche de DLL dans Windows](https://learn.microsoft.com/en-us/windows/win32/api/libloaderapi/nf-libloaderapi-loadlibraryexw).

## Distribuer le plugin sous forme de paquet npm

En décrivant `headers`, `types`, `licenses` dans les paramètres de build de la source, ils seront inclus dans les résultats `include/`, `types/`, `licenses/`. Les fichiers de chaque liste sont copiés dans le répertoire correspondant, en conservant le nom du fichier. Il est nécessaire d'éviter les noms de fichiers dédoublonnés, et les inclusions dans la tête de publication doivent également être adaptées à cette configuration. La déclaration des types et le catalogue de fonctions sont gérés par l'auteur.

```bash
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64 --out packages/counter
npx muon-plugin build native/counter/muon-plugin.build.json --target windows-amd64 --out packages/counter
npx muon-plugin verify packages/counter/muon-plugin.json --target linux-amd64
```

Placez le fichier package.json dans le dossier terminé, puis vérifiez avec `npm pack`. Sous `native`, inclure les fichiers.so/.dll prêts à l’emploi ainsi que les dépendances nécessaires. La compilation dans `postinstall` n’est pas nécessaire.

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

Si votre build génère déjà les fichiers .so/.dll, vous pouvez les passer à l'API de Node.js via `packagePlugin` ou `muon-plugin package <config.json>`. La configuration est la même que celle de la classe `PackagePluginOptions` : vous pouvez spécifier `outputDirectory`, `name`, `functions`, `targets` et n'importe quel fichier public. Le stripping binaire et la signature doivent être terminés avant l'emballage. Comme un SHA-256 est généré lors de l'emballage, les traitements ultérieurs entraîneront des échecs de vérification.

## Utiliser un paquet npm

```bash
npm install my-muon-counter
```

Je change l'option `native` de la configuration de l'application précédente à `{ "package": "my-muon-counter" }`. L'application sélectionne le produit à construire et génère le module virtuel de Vite depuis le catalogue de fonctions. Il n'est pas nécessaire d'exécuter des DLL Windows sur le PC de construction. Lors de l'exécution, le résultat de l'enregistrement est également comparé avec le catalogue réel.

La déclaration de type est fournie par l'auteur pour les modules virtuels, ou elle est liée dans l'application comme suit. Le modèle du SDK génère l'interface `counterPlugin`.

```typescript
// src/plugins.d.ts
// Keep this file free of top-level imports so this declares an ambient module.
declare module 'muon:counter' {
  export const increment: import('my-muon-counter').counterPlugin['increment'];
}
```

Même en utilisant `native` pour accéder aux fichiers distribués, les droits d’accès de JavaScript ne s’augmentent pas. Les valeurs `mode`, `imports`, `allow`, ainsi que la `config` uration spécifique au plugin, sont spécifiées par l'application. Veuillez consulter [Mode d'utilisation des plugins](muon-plugins.md).
