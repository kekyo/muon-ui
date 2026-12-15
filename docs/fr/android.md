# Compiler et distribuer une application Android

Le paquet npm de muon-ui permet de créer un APK Android qui contient les ressources web. Utilisez la compilation Vite et la CLI publique sans modifier les fichiers Gradle ni les sources JNI. L’APK distribué fonctionne sans serveur de développement.

Il est possible de créer des APK débogué et des APK finalisés sous forme publique via la CLI. Pour [Services en arrière-plan](services.md), on peut utiliser des langages JS/TS qui fonctionnent en C/C++ ou avec QuickJS. La génération d'AAB avec FCM et une CLI publique n'est pas prise en charge.

## Prérequis

| Élément | Conditions |
| --- | --- |
| Machine de compilation | Linux x64 |
| Node.js/npm | Testé avec Node.js 24. Respectez les prérequis d’exécution de Vite et des autres dépendances |
| JDK | De 17 à 25. Exécution testée avec les versions 21.0.12.1 et 25.0.3 |
| Android SDK | Platform `platforms/android-37.0`, Build Tools `build-tools/36.0.0` |
| Gradle/AGP | Gradle 9.4.1 et AGP 9.2.1 via le Gradle Wrapper fourni |
| ABI de l’application | `arm64-v8a` et `x86_64`. Ces deux sont inclus par défaut. |
| Appareil | Tests sur Pixel 6 avec l’API 37 et sur émulateur x86_64 avec les API 33, 35, 36 et 37. Pages de 16 KiB testées avec les API 36 et 37 |

La compilation ordinaire d’une application ne nécessite ni NDK, ni CMake, ni sources de muon. Le paquet npm fournit les composants Java et natifs de muon dans une archive AAR précompilée. Une connexion réseau est nécessaire au premier téléchargement de Gradle, d’AndroidX et des autres dépendances. Vous pouvez compiler sans Android Studio et sans appareil connecté.

La version minimale requise de l'API d'installation APK est 24. En plus de la version de l'OS, la fonctionnalité WebView suivante est nécessaire. WebView nécessite `WEB_MESSAGE_LISTENER`, `WEB_MESSAGE_ARRAY_BUFFER` et `DOCUMENT_START_SCRIPT` ; en cas de manque, une explication est affichée dans l'écran d'arrêt. Les WebView vérifiés sont ceux de Pixel 6, à 153.0.8010.36, et de l'émulateur, à 149.0.7827.5. La configuration de 16 KiB pour arm64 a été testée statiquement. La vérification d'exécution est effectuée sur le processeur arm64 avec 4 KiB pour le Pixel 6, et sur l'émulateur x86_64 avec 4 KiB et 16 KiB. [Détection des fonctionnalités de WebView](https://developer.android.com/reference/androidx/webkit/WebViewFeature) [Prise en charge des pages de 16 KiB](https://developer.android.com/guide/practices/page-sizes)

Préparez le JDK et [Android CLI](https://developer.android.com/tools/agents/android-cli). Après avoir vérifié les conditions de licence du SDK, installez les paquets SDK nécessaires.

```bash
export JAVA_HOME=/path/to/jdk-21
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
android --sdk="$ANDROID_HOME" sdk install platforms/android-37.0 build-tools/36.0.0 platform-tools
```

L'emplacement de l'SDK et du JDK doit être adapté à l'environnement. `platform-tools` est utilisé lors de l'installation sur le système réel. Le `prepare` de muon permet de diagnostiquer les manques ou les incohérences de versions des SDK/JDK, et de préparer une version fixe de Gradle. L'installation des SDK/JDK et l'acceptation des licences ne sont pas effectuées.

## Ajouter muon à un projet Vite

Ajouter muon-ui à la dépendance de développement dans les projets Vite et TypeScript existants.

```bash
npm install -D muon-ui
```

Le plugin muon de `vite.config.ts` est configurée comme suit. Les plug-ins existants tels que React peuvent rester en place. Voici un exemple dans le mode simple. Pour le mode validate, où on spécifie les sources d'importation et les fonctions d'autorisation dans le module virtuel, cela sera expliqué plus loin.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [muon({
    pluginAccess: false,
    build: { targets: ['android'] },
  })],
});
```

Décrivez les informations de l'application dans `muon.json` directement sous le projet. Si `icons/app.png` correspond à votre image PNG, ou si vous utilisez l'icône par défaut, veuillez omettre `icon`.

```json
{
  "android": {
    "applicationId": "com.example.notes",
    "label": "Muon Notes",
    "versionCode": 1,
    "versionName": "1.0.0",
    "abis": ["arm64-v8a", "x86_64"],
    "icon": "icons/app.png"
  },
  "config": { "channel": "production" }
}
```

Nous effectuons le diagnostic du SDK/JDK et les préparations nécessaires pour Gradle.

```bash
npx muon prepare --target android
```

`muon build` utilise la configuration Vite ci-dessus pour exécuter la création d'un APK débogué à partir de la construction d'un asset web.

```bash
npx muon build --target android
```

`vite build` Mais il est possible de générer le même APK de débogage. `muon build` et `vite build` ne sont pas nécessaires ; l’un ou l’autre suffit.

```bash
npx vite build
```

L'emplacement de sortie de l'APK est `dist-muon/android/com.example.notes-1-debug.apk`. Les variantes, l'état de signature, l'ABI, l'ID de l'application et la version sont enregistrés dans le `.json` du même nom. Les résultats peuvent également être obtenus depuis le `--json` de la CLI. `.muon/android` est une zone de génération qui sera remplacée dans la prochaine build, donc ne l'éditez pas directement.

Android est sélectionné explicitement via `--target android` ou la configuration Vite. Le cible par défaut et `--all` est destiné au desktop. La fonction de démarrage automatique d’Android depuis le serveur de développement de Vite et l'HMR ne sont pas inclus dans cette version.

Dans les projets où le plugin Vite de muon n'est pas configurée, vous pouvez spécifier les assets web qui ont été build depuis le paramètre `--assets`.

```bash
npx muon build --target android --assets ./dist
```

## Configuration et API de muon

Chaque élément de `android` peut également être spécifié dans les `build.android` de Vite. L'ordre de priorité est la spécification explicite de Vite/API, `muon.json`, valeur par défaut. Les `--app-id` et `--name` de la CLI superposent les ID d'application et les étiquettes de `muon.json`. Si des `build.android.applicationId` et `label` explicites existent, ceux-ci seront pris en compte.

| Élément | Description et valeur par défaut |
| --- | --- |
| `applicationId` | Identifiants de l'installation et de la mise à jour. Si omis, générer `dev.muon.…` à partir du nom du paquet |
| `label` | Nom affiché du lanceur. Par défaut, c'est le nom du paquet. |
| `versionCode` | Entiers de 1 à 2100000000. La valeur par défaut est 1. Elle augmente à chaque sortie. |
| `versionName` | Version indiquée. La valeur par défaut est la version de `package.json`. |
| `abis` | ABI à inclure. Par défaut, les deux ABI prises en charge sont incluses. |
| `minSdk` | Le niveau API minimum nécessaire pour l'installation. Il est possible de spécifier un entier allant du niveau API minimum de la runtime (24 par défaut) jusqu'au niveau API cible. [Niveau d'API d'Android](https://developer.android.com/guide/topics/manifest/uses-sdk-element) |
| `features` | Pour chaque fonction, spécifiez `true` si c'est obligatoire, et `false` si c'est facultatif. Par exemple, `{"android.hardware.usb.host": true}` rend le USB Host obligatoire. La valeur par défaut est vide. [Déclaration des fonctionnalités Android](https://developer.android.com/guide/topics/manifest/uses-feature-element) |
| `icon` | Chemin de l’image PNG |
| `libraries` | Chemin des JAR et AAR à intégrer dans l'APK. Le manifeste et les ressources de l'AAR sont intégrés à l'application. Les bibliothèques natives doivent être spécifiées comme des plugins ou des dépendances. [Bibliothèque Android](https://developer.android.com/studio/projects/android-library) |
| `permissions` | Tableau de noms complets des autorisations indiquées par l'application. La valeur par défaut est vide. [Autorisations ajoutées à la compilation et demandées à l’exécution](#autorisations-ajoutées-à-la-compilation-et-demandées-à-lexécution) |
| `permissionTargets` | Tableau de correspondance entre les noms des objets auxquels on a le droit de consulter et de demander des informations depuis la page, et les noms des permissions Android. Les permissions correspondantes seront également ajoutées au Manifest. |
| `sdkPath` | Emplacement du SDK. Par défaut, détection via `ANDROID_HOME`, `ANDROID_SDK_ROOT` ou adb dans PATH |
| `plugins` | Plugins précompilés décrits plus loin. Liste vide par défaut |
| `systemBars` | Bar système et disposition des contenus lors de l'initialisation |
| `notifications` | Petite icône de notification et canal statique |
| `signing` | Configuration de signature de release décrite plus loin |
| `fcm`, `quickjs` | Non fourni. Omettre ou accepter uniquement des valeurs fausses. |

`muon.json` Le référentiel des chemins relatifs se trouve dans le répertoire du fichier. Les chemins transmis via Vite/API se basent sur le chemin du projet. Si vous changez le SDK via `prepare`, veuillez spécifier les variables d'environnement `muon.json` ou `--sdk-path`.

L'URL de démarrage par défaut de la page de bundle est `https://main.asset.muon.invalid/index.html`. Si le `base` de Vite contient un sous-dossier, celui-ci sera également utilisé. Pour la page de bundle, on utilise `asset://main/…`, et pour la page de distribution depuis le serveur, on spécifie l'URL HTTPS comme `browser.startPage`. Les API natifs ne sont disponibles que pour le processeur principal qui s'ouvre depuis le même originel que l'URL de démarrage.

Dans `android.web.resourceOrigins`, spécifiez une source HTTPS supplémentaire pour obtenir des images, etc. Si vous souhaitez obtenir des vidéos depuis les services HTTP présents sur l’appareil, spécifiez un répertoire comme `/video/` dans `android.web.loopbackResourcePaths`. Pour ajouter des étapes de démarrage aux applications Web existantes, spécifiez un fichier JavaScript dans `android.web.documentStartScript`. muon intègre ce fichier en tant qu'APK et l'exécute immédiatement après lainitialisation de la API muon sur le processeur principal autorisé.

Lorsque vous utilisez une autorité de certification locale, spécifiez un certificat CA publique au format PEM ou DER dans `android.web.certificateAuthority`. La portée de confiance de ce certificat est la machine hôte de la page d'entrée. Si vous vous connectez à la page d'entrée sur le réseau local depuis Android 17 ou une version ultérieure, ajoutez `android.permission.ACCESS_LOCAL_NETWORK` dans `android.permissions`. Si les autorisations ne sont pas suffisantes lors de la première tentative, autorisez-le à partir de l'option « Allow local network access » dans l'écran d'erreur, puis réessayez. [Configurations de certificats pour Android](https://developer.android.com/privacy-and-security/security-config) [Autorisations d'accès au réseau local](https://developer.android.com/privacy-and-security/local-network-permission)

Pour les informations de localisation, on utilise `navigator.geolocation`. On spécifie `android.permission.ACCESS_COARSE_LOCATION` dans `android.permissions`, et pour les applications qui nécessitent une localisation précise, on spécifie également `android.permission.ACCESS_FINE_LOCATION`. Lorsque l'utilisateur demande des informations de localisation à l'écran, la fenêtre de consentement d'Android s'ouvre.

La muon API est initialisée avant le JavaScript de l'application. Il n'est pas nécessaire d'importer des adaptateurs personnels. Nous montrons un exemple d'utilisation avec TypeScript en mode simple.

```ts
import type {} from 'muon-ui';

const runtime = await window.muon.environments.getRuntimeInfo();
const config = await window.muon.environments.getConfigValues();
await window.muon.fs.writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await window.muon.fs.readTextFile('note.txt', 'utf8');
```

Dans le mode simple, si on omet `plugin.plugins`, les fonctions intégrées correspondantes seront publiées. Pour la publication des fonctions de notification, il est nécessaire d'utiliser séparément `notifications.enabled: true`. Si cela est spécifié explicitement, seule cette liste sera prise en compte. Les listes vides ou celles ne contenant pas `internal` ne publieront pas de fonctions intégrées. Les fonctions peuvent être limitées par `allow` pour chaque entrée, et les autorisations sont également vérifiées nativement lors de la construction de RPC direct.

### Autorisations ajoutées à la compilation et demandées à l’exécution

muon combine les autorisations spécifiées par l'application à `android.permissions` et les autorisations supplémentaires correspondant aux fonctionnalités utilisées, puis les déclare dans le Manifest de l'APK en éliminant les doublons. Lorsque vous écrivez les autorisations de la table dans le fichier de configuration, veuillez ajouter `android.permission.` au début du nom.

| Fonction ou paramètre de l’application | Les permissions que muon ajoute lors de la compilation | Ce que les développeurs spécifient ou demandent |
| --- | --- | --- |
| Communication externe avec WebView | Seule l'utilisation de WebView ne permet pas d'ajout. | `INTERNET` est déclaré. Il est attribué lors de l'installation. |
| L'adresse est connectée à `io.http.origins` du service, ou `io.server.listen` est spécifié | `INTERNET` | Il n'est pas nécessaire de fournir des annotations avec les mêmes autorisations. Lors de l'utilisation de la communication HTTP plainte, les destinations autorisées doivent être spécifiées avec l'origine `http://`. muon autorise la communication plainte uniquement pour cette hôte, dans les paramètres de sécurité réseau. |
| Incluant les services Android | `FOREGROUND_SERVICE`, correspondant au type de service `FOREGROUND_SERVICE_*`, `POST_NOTIFICATIONS`. `shortService` ne contient pas d'autorisations spécifiques au type. | Dans `services.<id>.android`, spécifiez la `foregroundServiceType` appropriée à l'utilisation et la `notification` en cours d'exécution. Pour `specialUse`, il est également nécessaire de disposer de `specialUseSubtype` qui indique l'utilisation. |
| Contenant au moins un service native ou QuickJS. | `RECEIVE_BOOT_COMPLETED` et un récepteur qui reçoit l'indication que le terminal est démarré. Cette action est effectuée même lorsque les services sont initialement désactivés. | Les autorisations et l'enregistrement manuel des récepteurs ne sont pas nécessaires. Les autorisations de réception sont attribuées lors de l'installation. Pour les APK sans service, muon n'est pas ajouté automatiquement dans les deux cas. |
| Activer les notifications locales (`notifications.enabled: true`) | `POST_NOTIFICATIONS` | Pour afficher les notifications normales depuis Android 13, il est nécessaire de demander l'autorisation de l'utilisateur via l'écran `muon.permissions.request("notifications")`. Le service de fond peut être lancé même sans cette autorisation. Des notifications sont nécessaires lors du lancement. |

Pour activer automatiquement le service après le redémarrage de l'appareil, ouvrez l'application une fois après l'installation. Les paramètres lors du déverrouillage initial sont les mêmes que lors de l'ouverture d'une application normale. La valeur par défaut de `services.<id>.autostart` est OFF ; si elle est modifiée par l'utilisateur, la valeur enregistrée sera prise en compte. Le service ON se lance sans afficher l'écran, à condition que les conditions de démarrage de l'Android soient remplies. [Démarrage automatique après le redémarrage de l’appareil](services.md#démarrage-automatique-après-le-redémarrage-de-lappareil) [Autorisations de réception des diffusions Android](https://developer.android.com/reference/android/Manifest.permission#RECEIVE_BOOT_COMPLETED)

Par exemple, pour se connecter à un site HTTPS externe depuis WebView, on doit spécifier comme suit.

```json
{
  "android": { "permissions": ["android.permission.INTERNET"] }
}
```

Par défaut, les fichiers sont recherchés dans l’ordre `muon.json5`, `muon.jsonc`, `muon.json`, et le premier fichier trouvé est lu. Si `build.android.permissions` de Vite est spécifié, cette liste a la priorité sur la liste de l’archive de configuration. Dans l’exemple suivant, `android.permission.INTERNET` est inclus dans la liste des droits après la compilation. Lors de modifications, il est nécessaire de modifier la configuration originale et de relancer la compilation. [apkanalyzer du SDK Android](https://developer.android.com/tools/apkanalyzer)

```bash
npx muon build --target android
apkanalyzer manifest permissions dist-muon/android/com.example.notes-1-debug.apk
apkanalyzer manifest print dist-muon/android/com.example.notes-1-debug.apk
```

Seuls les déclarations dans Manifest ne ouvrent pas la boîte de dialogue de permission lors de l'exécution. Par exemple, pour les services d'informations géographiques, en plus de `FOREGROUND_SERVICE_LOCATION` ajouté par muon, les développeurs d'applications doivent déclarer `ACCESS_COARSE_LOCATION` ou `ACCESS_FINE_LOCATION` et obtenir la permission de l'utilisateur. Pour une démarrage en arrière-plan, la permission de `ACCESS_BACKGROUND_LOCATION` est également nécessaire en fonction des conditions. À l'écran, les permissions déclarées peuvent être demandées selon les étapes suivantes. [Exigences des services d’information géographique](https://developer.android.com/develop/background-work/services/fgs/service-types#location) [Autorisations de notification pour Android](https://developer.android.com/develop/ui/compose/notifications/notification-permission) [Configurations de sécurité réseau](https://developer.android.com/privacy-and-security/security-config)

### Autorisations Android à l’exécution

Pour utiliser les autorisations depuis la page, déclarez le nom de l'objet et le nom d'autorisation Android dans `android.permissionTargets`. Par exemple, spécifiez `{ "mic": "android.permission.RECORD_AUDIO" }`, et ajoutez `muon.permissions.mic.getState` et `muon.permissions.mic.request` à la liste des autorisations des fonctions intégrées. Ainsi, depuis la page, on peut consulter `muon.permissions.getState("mic")`, et dans l'Activity en premier plan, on peut appeler `muon.permissions.request("mic")` pour obtenir des autorisations. Pour utiliser un autre objet, autorisez également les opérations de cet objet.

La valeur retournée est l'une des trois options suivantes : `"granted"` (autorisé), `"denied"` (non autorisé), `"not-required"` (aucune demande requise sur ce système d'exploitation). Le Promise échoue si le système d'exploitation interrompt la demande ou si l'écran n'est pas visible. [Autorisations d’exécution Android](https://developer.android.com/training/permissions/requesting)

Les plugins qui demandent une autorisation pour chaque appareil enregistrent `muon.permissions.<target>.getState` et `muon.permissions.<target>.request` dans le catalogue des plugins natifs existants. Les arguments reçoivent l'ID de connexion (chaîne de caractères) fourni par le plugin, et retournent l'état des autorisations sous forme de chaîne de caractères. Les opérations d'autorisation sans spécification de l'appareil peuvent être enregistrées sans arguments. Les demandes sont suspendues jusqu'à ce que les résultats du système d'exploitation soient reçus, et lorsque l'appareil est retiré, la demande vers l'ancien ID échoue avec `permission_target_gone`. Lorsque vous ouvrez l'appareil, veuillez également vérifier que le plugin est autorisé.

Par exemple, si un plugin enregistre l'objet `attachments`, la page appellera `muon.permissions.request({ id: "attachments", resourceId: connectionId })`. Dans le mode `validate`, on importe `muon:permissions` depuis `request`, et on autorise `muon.permissions.attachments.request` à cette source d'appel. La liste d'autorisations est définie dans les éléments du plugin fournisseur. Si des classes spécifiques à Android ou un Manifest sont nécessaires, incluez l'AAR du plugin dans `android.libraries`.

### Importations en mode validate

Supprimez l’`pluginAccess: false` de la configuration Vite et spécifiez les sources d’import et les fonctions autorisées dans l’`muon.json`.

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "internal",
      "imports": [{
        "sources": ["src/**"],
        "allow": ["muon.environments.*", "muon.fs.readTextFile", "muon.fs.writeTextFile"]
      }]
    }]
  }
}
```

```ts
import type {} from 'muon-ui';
import { getRuntimeInfo } from 'muon:environments';
import { readTextFile, writeTextFile } from 'muon:fs';

const runtime = await getRuntimeInfo();
await writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await readTextFile('note.txt', 'utf8');
```

Sélectionnez le chemin des sources depuis la route du projet dans `sources`, et indiquez les noms de paquets npm qui sont autorisés dans `packages`. Vite vérifie directement les importations, tandis que la partie native vérifie la combinaison d’ID de capacité et de fonctions générées. Dans le mode validate, `window.muon` ne sera pas publié. Les noms de fonctions non compatibles ou les cas où aucune fonction correspondante n’existe entraîneront des erreurs lors de la compilation. Le JS pour Android et le bureau doivent être build séparément, en spécifiant chacun leur cible.

Lors de l'omission de `plugin.pages`, une RPC est acceptée depuis le moteur principal de l'asset origin de confiance. Les valeurs spécifiables sont `asset://main/**` et `https://main.asset.muon.invalid/**`. Une chaîne vide arrête le bridge, et les conditions non compatibles telles que les passages uniques sont rejetées lors de la compilation.

`sources`・`packages` sont des vérifications d'import lors de la construction. Le code qui obtient des capacités valides dans la même page peut effectuer desRPC dans cette plage de permissions. La validation à l'exécution pour chaque fichier JS appelant, ainsi que l'isolation de l'accès à la page parent depuis un iframe de même origine, ne sont pas garanties. L'origine notifiée par WebMessage est déterminée par l'origine et le cadre principal, et les noms de fichiers JS ou les URL complets des documents ne sont pas inclus. [Spécifications de WebMessageListener](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener) [Limites sur Android](./limitation.md#backend-android-webview)

Le chemin relatif de `muon.fs` désigne la zone files réservée aux applications. Si l'on utilise le même ID d'application et la clé de signature, il est possible d'utiliser les données sauvegardées même après la mise à jour. Cependant, il convient de noter que ces données seront supprimées lors de l'installation. Les dialogues de sélection de fichiers `content://` ne sont pas disponibles. Pour plus d'informations sur l'utilisation de l'API, veuillez consulter [Référence des plugins intégrés](./muon-built-in-plugin-reference.md). Les fonctions non supportées par Android ne sont pas publiées, et peuvent être remplacées par des no-op.

La version Android ne applique pas les restrictions d'adresse établies par la version CEF `network.allow`, etc. L'HTTP plainte est par défaut désactivé. Les fonctionnalités de communication nécessitant des autorisations locales, etc., ne sont pas disponibles sur les voies publiques. [Autorisations ajoutées à la compilation et demandées à l’exécution](#autorisations-ajoutées-à-la-compilation-et-demandées-à-lexécution) [Limites sur Android](./limitation.md#backend-android-webview) [Autorisations de réseau local Android](https://developer.android.com/privacy-and-security/local-network-permission)

## Barres système et zone sûre

La barre d'état et la barre de navigation d'Android peuvent être contrôlées individuellement à partir de `muon.android.systemBars`. Les paramètres à définir lors de l'initialisation doivent être indiqués dans `android.systemBars` de `muon.json`, ou dans `build.android.systemBars` de Vite.

```json
{
  "android": {
    "systemBars": {
      "statusBar": { "visible": true, "icons": "dark" },
      "navigationBar": { "visible": true },
      "contentLayout": "safe-area"
    }
  }
}
```

La configuration définie est `safe-area`. Même dans les environnements où le système d'exploitation affiche jusqu'à l'arrière de la barre, muon assure un espace de marge pour la barre et les bords de la fenêtre en dehors de WebView. Dans `edge-to-edge`, WebView est placé jusqu'au bord, et les composants de manipulation sont évités à l'aide de variables CSS telles que `--muon-safe-area-top` sur la page. Cette variable est encore nécessaire sur le côté Web, donc elle est égale à 0 dans `safe-area`. Ne doublez pas le même espace sur les côtés natif et CSS.

Le `configure()` en cours d'exécution met à jour uniquement les éléments spécifiés. Il partage également l'état de demande avec l'API fullscreen existante, et récupère les demandes en cours d'exécution lors de la régenération de l'Activity. Si le processus est redémarré, il commence par les paramètres définis lors de la compilation. Même si les barres supérieure et inférieure sont masquées, l'utilisateur peut les afficher temporairement via les mouvements de la souris de l'OS. Le `getState().actual` est la valeur rapportée par l'OS, et il n'est pas toujours possible de détecter cette affichage temporaire.

Selon la version d'Android et les fonctionnalités de multi-fenêtres, le système d'exploitation peut ajuster les demandes de visualisation. Veuillez traiter les valeurs requises et les valeurs observées séparément. Dans les versions API 24 et 25, il n'est pas possible de spécifier les icônes de couleur foncée dans la barre de navigation. Pour plus d'informations sur les API et les variables CSS, veuillez consulter [Référence des plugins intégrés](./muon-built-in-plugin-reference.md#barres-système-et-zone-sûre-sous-android). Pour les conditions liées au système d'exploitation, veuillez consulter [Android edge-to-edge](https://developer.android.com/develop/ui/views/layout/edge-to-edge).

## Notifications locales et paramètres système

Lors de l'utilisation de l'annonce, activez-la avec le champ commun `notifications`, et spécifiez l'icône petite pour Android et la catégorie d'utilisation dans `android.notifications`. L'ID de la catégorie d'utilisation est également l'ID du canal OS depuis la version API 26.

```json
{
  "notifications": { "enabled": true, "defaultCategory": "orders" },
  "android": {
    "notifications": {
      "smallIcon": "icons/notification.png",
      "channels": [
        {
          "id": "orders",
          "name": "Orders",
          "description": "Order progress and collection",
          "importance": "default"
        }
      ]
    }
  }
}
```

`smallIcon` est une image PNG carrée de 24 à 1024 pixels, nécessitant l'affichage d'un silhouette blanche sur un fond transparent. Les images colorées, les images entièrement opaques, ainsi que l'utilisation d'icônes de lanceur ne sont pas acceptées. Lors de la compilation, des icônes de 24 dp sont générées pour chaque densité d'écran. Les icônes d'application standard sont définies comme d'habitude via `android.icon`, etc.

L'interface de sécurité ne s'ouvre pas automatiquement lors de l'exécution de l'application ou de la publication de notifications. Dans les versions de l'application où les notifications sont activées, expliquez à l'utilisateur l'utilité des notifications avant de demander son autorisation. Dans les versions de l'application où les notifications sont désactivées, l'API de notification n'est pas publiée. [Autorisations ajoutées à la compilation et demandées à l’exécution](#autorisations-ajoutées-à-la-compilation-et-demandées-à-lexécution)

En validant la notification, le nom de l'objet des autorisations `notifications` sera enregistré. Pour utiliser l'exemple suivant en mode validate, veuillez autoriser `muon.permissions.notifications.request`, `muon.notifications.getStatus` et `muon.notifications.post` sur la page.

```ts
import { getStatus, post } from "muon:notifications";
import { request } from "muon:permissions";

const permission = await request("notifications");
if (permission !== "denied" && (await getStatus()).app.state === "enabled") {
  await post({
    id: "order-42",
    title: "Order ready",
    body: "Your order is ready to collect.",
    data: { orderId: 42 },
  });
}
```

Les canaux statiques sont enregistrés lors du lancement de l'application. Si l'on souhaite les ajouter dynamiquement, on appelle `ensureChannel()` avant la publication. L'importance des canaux existants et les paramètres des utilisateurs ne sont pas modifiés. Comme les API 24 et 25 ne disposent pas de fonctionnalités de canal, on utilise la classification déclarée lors de la compilation, et `ensureChannel()` et `getChannel()` ne sont pas pris en compte. `defaultCategory` doit se référer à l'ID déclaré statiquement. [Chaîne Android](https://developer.android.com/develop/ui/views/notifications/channels)

Pour ouvrir l'écran de configuration OS, utilisez `muon.android.settings.open()`. Il s'applique aux écrans des informations des applications, des notifications générales et des chaînes enregistrées. Après le retour, veuillez récupérer à nouveau `muon.permissions.getState("notifications")` ou `getStatus()`. Il n'est pas possible de déterminer si l'utilisateur a modifié les paramètres à partir de l'état de l'écran ouvert.

Les notifications peuvent être reçues même lorsque l'application est terminée, et les événements reçus avant la mise à jour de la page sont également conservés. Utilisez une liste de souscription et de non-reçus, et assurez-vous que les événements reçus ont été exclus par `eventId`. Même si les notifications sur le système d'exploitation sont supprimées lors de la mise à jour de l'APK, vous pouvez obtenir les événements non reçus déjà conservés si la mise à jour conserve le même ID d'application et les mêmes données. La re-postulation automatique n'est pas effectuée. [Limites d'événements et de sauvegarde](./muon-built-in-plugin-reference.md#événements-de-notification-et-accusé-de-réception) [Traitement des notifications lors de la mise à jour d'Android](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

Les opérations en arrière-plan permettant de terminer les traitements directement à partir des notifications, des notifications de réservation et du FCM ne sont pas disponibles. Le bouton de notification ouvre votre propre application et vous fournit l’ID du traitement. Pour les traitements qui continuent même après la fin de l’écran, vous pouvez utiliser [Services](services.md).

## Signer l’APK de production

Lors de l'utilisation de la configuration Vite ci-dessus, on effectue la génération, la signature et la vérification du APK de sortie à partir de la construction de l'asset web via `muon pack`. Il n'est pas nécessaire d'exécuter `muon build` ou `vite build` à l'avance.

Préparez votre propre keystore à gérer, et conservez-le en dehors du répertoire `public` des assets web et de Vite. Voici un exemple pour créer de nouvelles clés. Veuillez spécifier le mot de passe et les informations de certificat dans la saisie interactive de `keytool`.

```bash
mkdir -p "$HOME/.local/share/notes-signing"
keytool -genkeypair -keystore "$HOME/.local/share/notes-signing/release.p12" \
  -alias release -keyalg RSA -keysize 2048 -validity 10000
```

Spécifiez le nom de la variable d'environnement qui transmet l'emplacement de la clé et le mot de passe à `android.signing` de `muon.json`. Dans `keystore`, veuillez indiquer le chemin réel. Le caractère `$HOME` dans la chaîne de caractères n'est pas déployé.

```json
{
  "keystore": "/home/me/.local/share/notes-signing/release.p12",
  "keyAlias": "release",
  "storePasswordEnv": "NOTES_STORE_PASSWORD",
  "keyPasswordEnv": "NOTES_KEY_PASSWORD"
}
```

Si le mot de passe de la clé et du keystore sont identiques, on peut ometre `keyPasswordEnv`. Ne notez pas le mot de passe lui-même dans le fichier de configuration. Voici un exemple de saisie en Bash.

```bash
read -rs -p 'Keystore password: ' NOTES_STORE_PASSWORD
export NOTES_STORE_PASSWORD
npx muon pack --target android --type apk
unset NOTES_STORE_PASSWORD
```

Si vous spécifiez `NOTES_KEY_PASSWORD` dans l'exemple ci-dessus, veuillez également définir cette variable d'environnement. Dans le cadre de CI, les informations secrètes de CI sont transmises à la même variable d'environnement.

L'emplacement de sortie du APK de sortie vérifié est `artifacts/apk/com.example.notes-1-release.apk`. Le certificat SHA-256 est inclus dans le fichier `.json` du même nom. Les informations secrètes ne sont pas enregistrées dans les informations du produit final. Les défauts dans la configuration de signature ou l'utilisation de la clé debug par défaut sont des erreurs. [Signature des applications Android](https://developer.android.com/studio/publish/app-signing)

Dans la version mise à jour, on conserve `applicationId` et la clé de signature, puis on augmente `versionCode` et on repackage à nouveau. Les clés de signature des APK debug et des APK release sont généralement différentes, donc pour passer de la version debug à la version release, il est nécessaire d'effacer l'application. Cette opération supprime également les données sauvegardées.

## Installation et vérification du fonctionnement

Activez le débogage USB ou le débogage sans fil de l'terminal, puis connectez-le via adb. Si vous avez plusieurs terminaux, veuillez spécifier `ANDROID_SERIAL`.

```bash
adb devices
export ANDROID_SERIAL=your-device-serial
adb install -r artifacts/apk/com.example.notes-1-release.apk
adb shell am start -W -n com.example.notes/dev.muon.runtime.MuonAppActivity
adb logcat -s MuonActivity AndroidRuntime chromium
```

Lorsqu'il y a échec de l'exécution, vérifiez le diagnostic de l'écran et logcat. Si un échec a eu lieu lors de la compilation, consultez les sorties de la CLI et les fichiers générés par `.muon/android`. Lors de la réparation de l'APK, utilisez également la CLI publique.

## Plugins natifs précompilés

Les plugins individuels doivent préparer tous les `.so` ABI sélectionnés et les enregistrer dans `android.plugins`. Les autorisations et les paramètres propres au plugin doivent être décrits dans le `plugin.plugins` du même nom. Il n'y a pas de fonction pour construire les plugins à partir du code source.

```json
{
  "android": {
    "plugins": [{
      "name": "calculator",
      "soname": "libcalculator.so",
      "libraries": {
        "arm64-v8a": "plugins/arm64-v8a/libcalculator.so",
        "x86_64": "plugins/x86_64/libcalculator.so"
      },
      "metadata": "plugins/calculator.json"
    }]
  },
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "calculator",
      "imports": [{ "sources": ["src/**"], "allow": ["muon.calculator.*"] }],
      "config": { "precision": "double" }
    }]
  }
}
```

Dans cet exemple, on appelle via `import { add } from 'muon:calculator'`. La déclaration TypeScript de la fonction est préparée par le fournisseur du plugin. Si l'on utilise également l'API intégrée, veuillez ajouter l'entrée `internal`. Dans le mode simple, au lieu de `imports`, on spécifie `allow` directement sous l'entrée.

`metadata` est un fichier JSON sous la forme suivante fourni par le fournisseur. La chaîne de hachage est remplacée par le SHA-256 de chaque bibliothèque, après avoir subi des traitements tels que le strip.

```json
{
  "schemaVersion": 1,
  "functions": ["muon.calculator.add"],
  "sha256": {
    "arm64-v8a": "<64 chiffres hexadécimaux en minuscules>",
    "x86_64": "<64 chiffres hexadécimaux en minuscules>"
  }
}
```

Dans le mode validate, les métadonnées sont obligatoires. Lors de la compilation, une hash différente selon l' ABI est vérifiée, et le nom complet et les valeurs spéciales sont associés à la liste de fonctions de chaque plug-in. L'identification lors de l'exécution concerne les fonctions autorisées et les résultats réels d'enregistrement. En cas de non-coïncidence, une erreur contenant le nom du plug-in est affichée. Dans le mode simple, cela peut être omis, mais si cette option est spécifiée, la même identification est effectuée. Il n'est pas nécessaire d'exécuter le binaire pour Android sur le serveur.

Le nom d'enregistrement, SONAME, ABI, `muon_init_plugin`, les bibliothèques dépendantes, les fichiers de 16 KiB alignés sont également vérifiés avant la compilation. Les valeurs de configuration propres aux plugins sont des chaînes de caractères. Les paramètres communs `signature` et `salt` ne sont pas acceptés sur Android ; en lieu de cela, on utilise le SHA-256 selon l' ABI métadonnée. Le tampon, les appelés bidirectionnels, le proxy de la fonction retournée et son libération suivent l' ABI plugin commun. [Développement de plugins](./muon-plugin-develop.md)

## Services et fonctionnalités non prises en charge

Selon le type de service et les paramètres de communication, les autorisations nécessaires pour l'APK peuvent varier. [Autorisations ajoutées à la compilation et demandées à l’exécution](#autorisations-ajoutées-à-la-compilation-et-demandées-à-lexécution)

La livraison des notifications et le traitement en arrière-plan de FCM sont des tâches ultérieures. Cette APK fonctionne sans les paramètres de Firebase.

Le service QuickJS bundle le code dans un seul ESM sur l'ordinateur de développement, et conserve les modules natifs autorisés comme références externes. Le code est intégré dans l'APK, et mis à jour en même temps que l'application. Les données permanentes sont séparées du code. Nous ne fournissons pas de compatibilité avec n'importe quel paquet npm, avec Node.js dans son ensemble, ni de mises à jour indépendantes uniquement en JavaScript. Veuillez consulter [guide des services](services.md) pour les paramètres et l'environnement d'exécution.
