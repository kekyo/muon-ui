# Référence de muon.json

Pour les sections `android`, concernant la portée des paramètres communs et l’indication de la signature, veuillez consulter [Compiler et distribuer une application Android](./android.md). Les paramètres CEF s’appliquent à la version de bureau.

`muon.json` détermine l’action de muon. Certaines fonctionnalités ne peuvent être déterminées que dans ce fichier.
En particulier, la liste blanche qui autorise les actions ne peut pas être modifiée en tant que programmable.

Les fichiers de configuration sont recherchés dans l’ordre `muon.json5`, `muon.jsonc`, `muon.json`.

> Note : Indépendamment du suffixe du nom de fichier, tous ces fichiers sont interprétés comme JSON5.

Lorsque le fichier de configuration n'existe pas ou ne peut pas être déterminé lors de l'exécution depuis le plugin muon Vite (`vite dev`), une alerte est affichée, et les paramètres de configuration du projet sont exécutés avec tous les valeurs par défaut.
`muon run` Dans ce cas, si le fichier de configuration n’existe pas, le programme se lance uniquement avec les paramètres de génération pour le développement. Cependant, si les fichiers existants ne peuvent pas être lus ou découpés, cela entraîne une erreur.

D'autre part, pour `muon build`, si le fichier de configuration n'existe pas, il est traité comme valeur par défaut. Cependant, si le fichier existant ne peut pas être lu ou ne peut pas être décodé, cela entraîne une erreur de build.
Si le fichier de configuration spécifié dans `--config` n'existe pas, cela constitue également une erreur.

Voici un exemple de `muon.json` en version bureau.

```json
{
  "iconPath": "icons/app.png",
  "config": {
    "apiBaseUrl": "https://api.example.com"
  },
  "browser": {
    "userAgent": "MyApp/1.0",
    "initialWindowState": "normal",
    "backgroundColor": "system",
    "titleBarType": "muon",
    "initialTitleBarVisibility": true,
    "keybinds": {
      "devtools": "f12",
      "zoomIn": "ctrl+plus",
      "zoomOut": "ctrl+minus"
    }
  },
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.examples.com/images/**"
    ]
  },
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": [
              "muon.environments.getConfigValues",
              "muon.environments.getCommandLine"
            ]
          },
          {
            "packages": ["@example/trusted-muon-helper"],
            "allow": ["muon.fs.readTextFile"]
          }
        ]
      },
      {
        "name": "foobar",
        "config": {
          "foobar.mode": "strict"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["foobar.native.*"]
          }
        ]
      }
    ]
  },
  "cdp": {
    "enable": true,
    "port": 9222
  }
}
```

## Clés de premier niveau

| Clé | Type | Valeur par défaut | Description |
| :--------- | :---------------- | :--------------- | :------------------------------------------------------------------- |
| `iconPath` | `string` | Icone prédéfinie muon | Fichier PNG utilisé comme icône statique. |
| `config` | `readonly object` | `{}` | C'est une configuration de chaîne de caractères key-value pour les applications, qui peut être référencée depuis le code de rendeur. |
| `notifications` | `object` | `{ "enabled": false }` | C'est la configuration des notifications locales commune à Android et CEF. |
| `android` | `object` | Aucun | [Configurations de build et d'affichage pour Android](./android.md). |
| `services` | `object` | `{}` | Liste des services qui s'exécutent indépendamment de l'écran. |

- `iconPath` ne prend en charge que `.png`. Le chemin relatif est résolu à partir du répertoire où se trouve `muon.json`.
- `iconPath` est une source commune pour les icônes de barre de titre lors du démarrage, sur Windows PE/NSIS, Linux desktop.
  À l'intérieur, il sera placé dans `asset://main/.muon/app-icon.png"`. Par conséquent, si un même élément existe dans l'asset existant, cela entraînera une erreur de build.
- Si vous souhaitez avoir des icônes distinctes pour Windows ou uniquement pour Linux, spécifiez respectivement `windows.resource.iconPath` et `linux.desktop.iconPath` en tant qu’override.
- Si vous souhaitez modifier uniquement l'icône de la barre de titre de la fenêtre de navigateur pendant l'exécution, utilisez `window.muon.browser.setTitleBarIcon()`.

## Clé services

Utilisez l'ID de service comme clé et spécifiez les valeurs suivantes. L'ID doit être un ensemble de caractères alphabétiques et numériques de maximum 64 caractères commençant par un caractère anglais, `_`, `.` ou `-`. Le chemin est déterminé comme un chemin relatif depuis ce fichier de configuration.

| Clé | Type | Valeur par défaut et conditions | Description |
| --- | --- | --- | --- |
| `runtime` | `"native" \| "quickjs" \| "node"` | Obligatoire | Mode d'exécution du service. `node` peut être utilisé sur le bureau. |
| `artifact` | `string` | Obligatoire pour native | Produits de service générés par l'SDK : `muon-plugin.json` |
| `project` | `string` | Obligatoire pour Node.js | Directoire contenant le service `package.json`. Le référentiel des raccourcis est `muon.json`. |
| `entry` | `string` | QuickJS est indispensable avec Node.js | Fichier JS/TS qui définit `defineService()` comme export par défaut. Dans Node.js, il s’agit d’un chemin relatif depuis `project`. |
| `autostart` | `boolean` | `false` | Configuration permanente en l'absence de surécriture par les utilisateurs |
| `config` | `object` | `{}` | Clés et valeurs de la chaîne de caractères à transmettre au service. NUL ne doit pas être inclus. |
| `plugins` | `object` | QuickJS uniquement | Pour chaque nom de plug-in native `native`, `allow`, `config` arbitraire |
| `android` | `object` | Obligatoire pour Android | `foregroundServiceType` et `notification`. Il est également nécessaire d’utiliser `specialUseSubtype` dans specialUse. |

Pour des exemples d'implémentation, les utilisations Android et les notifications, les modifications de l'arrêt automatique, et la communication avec l'écran, veuillez consulter [guide des services](services.md). Les droits d'opération sur le service sont spécifiés séparément dans `plugin`.

## Clé config

`config` conserve les paramètres pour l’application sous forme de chaînes de caractères key-value. À la fois la clé et la valeur doivent être des chaînes de caractères. muon ne décode pas le sens de leur contenu.
L’application muon obtient un objet de valeur effective avec `muon.environments.getConfigValues()`.

Lorsque plusieurs fichiers de configuration sont spécifiés lors de l'exécution de l'application muon, les éléments `config` de chaque fichier sont combinés selon l'ordre de spécification de la ligne de commande.
Les valeurs suivantes remplacent les valeurs précédentes portant la même clé. Les clés sans conflit sont ajoutées.
Il n'existe pas de syntaxe permettant de supprimer des éléments. Par conséquent, il est impossible de supprimer un élément en utilisant la configuration suivante.

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com",
    "environmentName": "production"
  }
}
```

Tous les valeurs peuvent être obtenues depuis l'application muon, veuillez donc ne pas enregistrer des informations confidentielles telles que les mots de passe et les tokens dans `config`.
`plugin.plugins[].config` est une autre table de configuration, qui est passée uniquement lors de la initialisation du plugin native correspondante.

## Clé notifications

`notifications` est une configuration de notification locale commune pour Android, Windows et Linux.

| Clé | Type | Valeur par défaut | Utilisation |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | Inclure l'API de notification et les informations de distribution nécessaires dans la build |
| `defaultCategory` | `string` | Aucun | L'ID utilisé lorsqu'on omet la classification dans `post()` |

```json
{
  "notifications": {
    "enabled": true,
    "defaultCategory": "orders"
  }
}
```

Même après l’activation, il ne demande pas implicitement les droits de l’OS. Veuillez également spécifier les fonctions autorisées par `plugin.plugins`. Dans une build invalide, la API de notification n'est pas publique, donc il est également nécessaire de supprimer l'import de la fonction de notification et la configuration de l'autorisation.

`defaultCategory` est une chaîne de caractères de maximum 128 unités de code UTF-16, sans aucun espace. Sur Android, on spécifie l’ID déclaré dans `android.notifications.channels`. Dans CEF, il est considéré comme une catégorie d’utilisation arbitraire ; il n’est donc pas nécessaire de configurer des paramètres spécifiques pour Android. Pour les paramètres de démarrage liés aux petits icônes de notification, aux canaux et au barre de système, veuillez consulter [Guide Android](./android.md#notifications-locales-et-paramètres-système).

Pour l'exécution de l'application à partir de la notification, il est également nécessaire que le système d'exploitation prenne en charge cette fonctionnalité et que l'application soit enregistrée auprès du fournisseur. `enabled: true` ne garantit pas l'exécution de l'application. [API de notification commune](./muon-built-in-plugin-reference.md#api-de-notification-commune) [Enregistrement des notifications à la distribution](./package-install-location-advanced-topics.md#enregistrement-des-notifications-à-la-distribution)

## Clé browser

Les valeurs par défaut de la table correspondent à celles de la version de bureau. La page d'affichage de la version Android est par défaut `https://main.asset.muon.invalid/index.html`. [Paramètres de l'Android](./android.md#configuration-et-api-de-muon)

| Clé | Type | Valeur par défaut | Description |
| :------------------------------------ | :---------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------- |
| `startPage` | `string` | `"asset://main/index.html"` | C'est l'URL qui est lue en premier lors de l'exécution. |
| `userAgent` | `string` | `""` (Action par défaut du CEF) | Spécifiez l'intégralité de la chaîne de caractères User-Agent à utiliser dans le navigateur. |
| `profile` | `string` | state profile | C'est le dossier où sont sauvegardés les profils Chromium. |
| `initialWindowState` | `string` | `"normal"` | C'est l'état de la fenêtre lors de l'exécution. |
| `backgroundColor` | `string` | `"system"` | C'est la couleur de fond du navigateur avant l'affichage de la page, ou lorsque la page ne spécifie pas de couleur de fond. |
| `titleBarType` | `string` | `"muon"` | C'est généralement une implémentation de la barre de titre de la fenêtre de navigateur. |
| `contextMenu` | `object` | `{"mode":"standard"}` | Configuration du menu contexte natif pour la zone de page. |
| `initialTitleBarVisibility` | `boolean` | `true` | Cela détermine si le titre de bar personnalisé muon s’affiche lors de l’exécution du programme. |
| `keybind` | `object` | `{}` | C'est une racine de clavier qui est attribuée aux actions liées au navigateur. |
| `allowUnsafeJavaScriptParentAccess` | `readonly string[]` | `[]` | Liste d’URL permettant l'accès via JavaScript de la page parent vers la page pop-up. |

- `userAgent` est appliqué lors de l’exécution du programme, et est utilisé de manière commune dans l’écran principal ainsi que dans les fenêtres pop-up.
  Par exemple, si on spécifie `"MyApp/1.0"`, l'affichage de la page, le header HTTP `User-Agent` de `fetch`, et le `navigator.userAgent` de JavaScript deviennent cette chaîne de caractères.
  Il s'agit d'une substitution de l'ensemble de la chaîne de caractères, et non d'un ajout à la chaîne de caractères existante. Une redémarrage de l'application est nécessaire pour que les modifications soient appliquées.
  Si aucune valeur n'a été spécifiée ou si la chaîne de caractères est vide, on utilise [Règlement de fonctionnement de l'User-Agent par défaut de CEF](https://cef-builds.spotifycdn.com/docs/147.0/structcef__settings__t.html).
  Lorsqu'un nombre de fichiers de configuration est spécifié, la valeur suivante `userAgent` est prédominante, et les fichiers omis conservent la valeur précédente. Si une chaîne vide est spécifiée dans le fichier suivant, l'effet de superposition peut être annulé.
  Les chaînes de caractères qui ne contiennent pas de chaînes de caractères (y compris `null`), ou qui contiennent CR LF NUL, entraînent une erreur de configuration.
  Cet article s'applique aux chaînes de caractères User-Agent. Il ne permet pas de configurer individuellement les User-Agent Client Hints (des headers de type `navigator.userAgentData` ou `Sec-CH-UA`).
- Si un chemin relatif est spécifié pour `profile`, il sera résolu en tant que chemin relatif depuis `muon.json`.
  Si `profile` n'est pas spécifié, la valeur `<appId>/profile/` du dossier d'état de l'utilisateur sera utilisée.
- On peut spécifier `"normal"`, `"hidden"`, `"minimized"`, `"maximized"`, `"fullscreen"` pour `initialWindowState`.
  Cependant, l'état final de l'affichage peut être ajusté par le système d'exploitation ou la gestionnaire de fenêtres.
- On peut spécifier `"system"` ou `"RRGGBB"`/`"#RRGGBB"` en notation hexadécimale RGB dans `backgroundColor`.
  `"system"` Si la configuration de l’OS permet de l’obtenir, elle sera affichée en noir ou en blanc. Si elle ne peut pas être obtenue, les valeurs par défaut de CEF seront utilisées.
- On peut spécifier `"muon"` ou `"native"` pour `titleBarType`.
  `"muon"` Utilisez le titre bar adaptatif fourni par libmuon-ui, et `"native"` utilisez les décorations natives de l’OS/gestionnaire de fenêtres.
  Si `"native"` est spécifié sous Linux, il est laissé à la gestionnaire de fenêtres pour les décorations sous X11. Cependant, si il est déterminé qu'il n'est pas possible d'utiliser les décorations natives comme Wayland, un journal d'alerte est émis et un retour à `"muon"` est effectué.
  `"muon"` Dans la barre de titre, si vous spécifiez `-webkit-app-region: drag` à l’aide de CSS pour n’importe quel élément dans la page, vous pouvez déplacer la fenêtre en déplaçant le pointeur de la souris sur cette zone.
  Pour les éléments qui reçoivent des actions de page normales, comme des liens, des boutons, des champs de saisie, veuillez spécifier `-webkit-app-region: no-drag`.
- On peut spécifier `"standard"`, `"disabled"`, `"custom"` pour `contextMenu.mode`.
  `"standard"` affiche des menus tels que copier/coller selon les normes CEF, et ajoute les éléments personnalisés muon déjà enregistrés.
  `"disabled"` ne affiche pas le menu contextuel natif, en incluant à la fois les éléments standard et les éléments personnalisés.
  `"custom"` Supprimez les éléments standards CEF, et affiche uniquement les éléments personnalisés muon déjà enregistrés.
- `initialTitleBarVisibility` spécifie s'il est généralement affiché le titre de la fenêtre de navigateur.
  Si on spécifie `false`, la barre de titre ne sera pas affichée dès le lancement du programme.
- L'icône de bar de titre lors du démarrage est générée à partir de `iconPath` lors de la build distribuée.
  Lorsque la page spécifie un favicon, muon essaie successivement les URL des favicons notifiés par CEF. La première image qui réussit à être obtenue et convertie est affichée comme l’icône de titre.
  Lors du passage de page, si le favicon n'existe pas ou ne peut pas être obtenu ou transformé, l'icône de titre initiale générée sera utilisée, ou l'icône muon intégrée sera affichée.
  L'obtention de la URL du favicon est soumise aux mêmes restrictions de réseau que les demandes de page normales.
  La réponse du favicon ne doit pas dépasser 1 MiB, quel que soit le format de l'image. Le PNG doit avoir une largeur et une hauteur respectivement inférieures à 256 pixels, et un nombre total de pixels inférieur à 65 536. Les candidats qui dépassent ces limites ne sont pas utilisés ; un autre candidat ou l'icône initiale est alors choisi.
  Cette restriction s'applique uniquement au processus de décodage des icônes pour la barre de titre, l’application et la fenêtre. Les éléments normaux comme `<img>` dans la page sont quant à eux confiés au traitement d’images par CEF.
  Dans la barre de titre `"muon"`, il est possible d’utiliser des formats d’images tels que SVG, afin que le navigateur puisse les afficher. En revanche, dans la barre de titre `"native"`, seuls les images qui peuvent être lues en format PNG sont utilisées.
  Dans Linux, dans le cas de `"native"`, il peut arriver que les spécifications relatives au barre de titre ne soient pas correctement reflétées.
- `keybind` Il est possible de spécifier `devtools`, `reload`, `hardReload`, `fullscreen`, `zoomIn`, `zoomOut`, `resetZoom`, `recycle`.
  La valeur est une chaîne de caractères où la clé modifiée est liée à la clé `+`, comme dans `"ctrl+shift+i"`.
  Les clés de modification peuvent utiliser `shift`, `ctrl`/`control`, `alt`, `meta`/`cmd`/`command`/`super`.
  Les clés peuvent être utilisées pour les valeurs `f1` à `f24`, `a` à `z`, `0` à `9`, `plus`, `equal`, `minus`, `backspace`, `tab`, `enter`/`return`, `escape`/`esc`, `space`, `insert`, `delete`/`del`, `home`, `end`, `pageup`, `pagedown`, `left`, `right`, `up`, `down`.
  Une chaîne de caractères vide, une désignation seule avec clé de modification, la duplication d'un même raccourci entraîne une erreur de configuration.
- `allowUnsafeJavaScriptParentAccess` est une configuration de compatibilité qui réduit la sécurité. En général, il n'est pas nécessaire de spécifier ce paramètre.
  Lorsqu'une liste n'a pas été spécifiée ou est vide, l'accès JavaScript depuis la fenêtre pop-up vers la page parent n'est pas autorisé.
  Dans ce cas, la popup s'ouvre en tant qu'écran indépendant équivalent à `noopener`, et `window.open()` renvoie `null`.
  Même lorsque `noopener` ou `noreferrer` est spécifié sur la page, `window.opener` devient `null`, indépendamment du contenu de la liste d'autorisation.

## Clé linux

`linux.desktop` est les métadonnées de l'entrée de bureau Linux destinées à la version distribuée.
Cette configuration n’est utilisée que lors des builds de `muon build` et `muon pack`. Elle est exclue des configurations dynamiques insérées dans `muon-core` ou launcher.

```json
{
  "linux": {
    "desktop": {
      "desktopId": "com.example.my-app",
      "name": "My App",
      "comment": "Example app",
      "iconPath": "icons/app.png",
      "categories": ["Utility"],
      "startupNotify": true
    }
  }
}
```

| Clé | Type | Valeur par défaut | Description |
| :------------------------ | :--------- | :------------------------- | :------------------------------------------------------------------------- |
| `desktop.desktopId` | `string` | Generé à partir de `appId` | `.desktop` Nom du fichier, `StartupWMClass`, ID de l’application Wayland, et WM_CLASS de X11. |
| `desktop.name` | `string` | Nom de `package.json` | C'est le nom de l'application affiché dans le lanceur. |
| `desktop.comment` | `string` | `package.json.description` | C’est l’entrée `Comment` de la zone de travail. |
| `desktop.iconPath` | `string` | `iconPath` ou l'icône par défaut pour muon | C'est une override d'icône PNG utilisée uniquement sur les cibles Linux. |
| `desktop.categories` | `string[]` | `["Utility"]` | Catégorie du menu de bureau. |
| `desktop.startupNotify` | `boolean` | `true` | C’est l’entrée `StartupNotify` de la zone de travail. |

- `desktop.iconPath` ne prend en charge que `.png`. Le fichier PNG entré est normalisé lors de la compilation, et est placé dans le répertoire de distribution Linux sous le nom de `muon-desktop-icon.png`.
- Si on omet `desktopId`, on utilise simplement `appId` qui est valide comme ID d'application D-Bus. Pour les autres cas, on génère un ID stable à partir de la hash de `appId`. Si vous activez les notifications et que vous devez indiquer `desktopId`, il est nécessaire d'avoir une valeur valide comme ID d'application D-Bus.
- Lorsque l'application démarre depuis un fichier portable (.tar.gz), `muon-launcher` prépare CEF dans le répertoire `<packageName>/<target>` de destination, place le profil CEF dans `profile/` au même niveau de répertoire, et génère ou met à jour `~/.local/share/applications/<desktopId>.desktop`.
  Les `Exec` et `TryExec` de cette entrée desktop indiquent le chemin absolu vers l'emplacement d'expansion. `Icon` est généralement le chemin absolu vers l'image à expander. Si les notifications sont activées, l'image est enregistrée dans le thème d'icônes de l'utilisateur, et `desktopId` est utilisé.
- Lorsque le système redémarre dans le même emplacement, le CEF préparé est réutilisé. Si le système est démarré à partir d'une distribution déployée dans un autre répertoire, la préparation du CEF et la mise à jour de l'entrée desktop sont effectuées pour chaque emplacement de déploiement.
- AppImage prépare le runtime dans le répertoire d'état de l'utilisateur, et enregistre l'original AppImage pour les menus et l'automatisation efficace. Le lieu d'enregistrement est mis à jour lors de l'exécution direct après le déplacement ou le changement de nom. Veuillez consulter [Création et exécution](./muon-cli-advanced-topics.md#créer-et-exécuter-une-appimage).
- `muon pack --type deb` génère `/usr/share/applications/<desktopId>.desktop` et `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png`.
  Le runtime installé via deb contient `muon-install.json`, et `muon-launcher` ne crée pas de nouvelle entrée de bureau dans le répertoire home de l’utilisateur.
  Seules les entrées muon-managed user desktop existantes sont mises à jour vers l'endroit d'installation de deb. Lorsque la notification est invalide, on lance `/usr/bin/<packageName>`. Lorsque la notification est valide, on lance `/usr/lib/<packageName>/<target>/<launcher>`. Lorsque la notification est valide, l'enregistrement de l'exécution de D-Bus est également configuré. [Enregistrement des notifications à la distribution](./package-install-location-advanced-topics.md#enregistrement-des-notifications-à-la-distribution)
- La passe relative est résolue à partir du répertoire du fichier qui définit les valeurs.
  L'option CLI/Vite se trouve au niveau du répertoire racine du projet, `muon.json` correspond au répertoire contenant le fichier de configuration.
- L’ordre de résolution des icônes Linux est : CLI/Vite option `linuxDesktop.iconPath` ou `--linux-icon`, `muon.json` `linux.desktop.iconPath`, uniformisation `iconPath`, `project.json.iconPath`, icône par défaut muon.
- L'ordre de résolution des métadonnées de bureau Linux est défini pour chaque champ par l'option CLI/Vite, `linux.desktop` de `muon.json`, `package.json`, et les valeurs par défaut.

## Clé windows

`windows.resource` est les métadonnées de ressources pour la version distribuée de Windows PE/NSIS.
Cette configuration n'est utilisée que lors des builds de `muon build` et `muon pack`, et est exclue des configurations d'exécution intégrées dans `muon-core` ou le lanceur.
`windows.codeSigning` Il est également utilisé uniquement lors de la compilation. Il n’est pas intégré aux paramètres d’exécution.

```json
{
  "windows": {
    "resource": {
      "iconPath": "icons/app.png",
      "productName": "My App",
      "fileDescription": "My App",
      "companyName": "Example Inc.",
      "version": "1.2.3",
      "copyright": "Copyright Example Inc."
    },
    "codeSigning": {
      "command": "signtool",
      "args": ["sign", "/fd", "SHA256", "{path}"],
      "targets": ["runtime", "launcher", "nsisInstaller", "nsisUninstaller"]
    }
  }
}
```

| Clé | Type | Valeur par défaut | Description |
| :--------------------- | :------- | :------------------------- | :----------------------------------------------------------------------- |
| `resource.iconPath` | `string` | `iconPath` ou l'icône par défaut pour muon | C'est un override de l'icône PNG utilisé uniquement pour les appareils Windows. |
| `resource.productName` | `string` | Nom de `package.json` | C'est le ressource de la version Windows `ProductName`. |
| `resource.fileDescription` | `string` | `package.json.description` | C'est le ressource de la version Windows `FileDescription`. |
| `resource.companyName` | `string` | `package.json.author` | C'est le ressource de la version Windows `CompanyName`. |
| `resource.version` | `string` | `package.json.version` | C'est `FileVersion`/`ProductVersion`. La valeur fixe est normalisée en 4 éléments. |
| `resource.copyright` | `string` | `package.json.copyright` | C'est le ressource de la version Windows `LegalCopyright`. |
| `resource.language` | `number` | `1033` | ID de langue de la ressource version et de la ressource icon. |
| `resource.codePage` | `number` | `1200` | C'est la page de code de la version resource. |
| `codeSigning.command` | `string` | Aucun | C'est un commande de signature externe qui s'exécute pour chaque fichier concerné. |
| `codeSigning.args` | `string[]` | Aucun | C'est l'argument du commande de signature. `{path}` est obligatoire. |
| `codeSigning.targets` | `string[]` | Tous les signataires | Vous pouvez choisir parmi les options `runtime`, `launcher`, `nsisInstaller`, `nsisUninstaller`. |

- `resource.iconPath` ne prend en charge que `.png`. Le muon génère automatiquement les fichiers `.ico` nécessaires pour Windows PE/NSIS lors de la compilation.
- La passe relative est résolue à partir du répertoire du fichier qui définit les valeurs.
  L'option CLI/Vite se trouve au niveau du répertoire racine du projet. `muon.json` représente le répertoire contenant le fichier de configuration, et `project.json` représente à nouveau le répertoire racine du projet.
- L’ordre de résolution des icônes Windows est : CLI/Vite option `windowsResource.iconPath` ou `--windows-icon`, `muon.json` `windows.resource.iconPath`, uniformisation `iconPath`, `project.json.iconPath`, icône par défaut muon.
- L'ordre de résolution des métadonnées des ressources Windows est, pour chaque champ, la valeur par défaut de l'option CLI/Vite, `muon.json`, `windows.resource`, `project.json`, `package.json`.
  Cependant, si `--package-version` est spécifié par `muon pack`, alors dans `resource.version`, la valeur de `--package-version` sera utilisée à la position de `package.json.version`.
  La version de ressource Windows explicite définie par `--windows-version`, `muon.json` et `project.json` est toujours préférée par rapport à `--package-version`.
- L’ordre de résolution de Windows Code Snipering est : CLI/API option, `build.windowsCodeSigning` du plugin Vite, `windows.codeSigning` de `muon.json`.
  `command` ne concerne pas le traitement de signature implémenté par le muon. Il s’agit plutôt de spécifier `signtool` et les scripts de wrapper nécessaires pour la signature, qui sont fournis par le système de contrôle de qualité ou par les développeurs.
  `args` de `{path}` est la route du fichier cible de signature, `{target}` est le muon target comme `windows-amd64`, et `{kind}` est remplacé par le type cible de signature.
- `version` est le cas de `1.2.3`. Dans ce cas, la valeur fixe de PE et les paramètres `VIProductVersion` / `VIFileVersion` de NSIS deviennent `1.2.3.0`.
  Les chaînes de caractères `FileVersion` / `ProductVersion` contiennent le texte original `1.2.3`.
- `muon build` met à jour directement les ressources du fichier PE via `muon-builder resource`, après l’inclusion des configurations dans le launcher.
  La signature de CodeSinking est exécutée pour `runtime` et `launcher` après cette mise à jour du PE.
- `muon pack --type nsis` produit `Icon`, `UninstallIcon`, `VIProductVersion`, `VIFileVersion`, `VIAddVersionKey` depuis les métadonnées déjà résolues vers le script NSIS.
  Afin de synchroniser les informations de présentation de l’élément setup et de `Uninstall.exe`, pour NSIS, on utilise des directives NSIS plutôt que des traitements post-PE.
  Le code de `nsisInstaller` et `nsisUninstaller` est également exécuté via les paramètres `!finalize` / `!uninstfinalize` de NSIS.
  Les emplacements de suppression pour les clés de registre `Name` / `DisplayName` / installer path / uninstall dans NSIS sont distincts selon l'architecture Windows, mais les métadonnées des ressources Windows telles que `ProductName`, ainsi que les noms de fichiers de résultats, respectent les mêmes règles de métadonnées.

## Clé asset

Voici les paramètres d'asset pour la version de bureau. Dans la version Android, il est nécessaire de spécifier un répertoire, et les assets sont intégrés dans l'APK lors de la compilation.

| Clé | Type | Valeur par défaut | Description |
| :---------- | :------- | :------- | :------------------------------------------------------------------- |
| `sourcePath` | `string` | `assets` | `asset://` C'est un répertoire d'assets ou un fichier ZIP qui sera publié en tant que URL. |

- Si `sourcePath` est omis, `assets` situé dans le même répertoire que le fichier exécutable sera utilisé.
  La trajectoire relative est résolue en tant que trajectoire relative depuis `muon.json`.
  Si un répertoire est spécifié, son contenu peut être consulté sous la forme `asset://main/...`. Si un fichier ZIP est spécifié, le contenu du fichier ZIP peut être consulté de cette manière.

> Note : Pour les valeurs `signature` et `salt` qui ne sont pas mentionnées ici, il s’agit de valeurs qui sont calculées et insérées automatiquement lors du moment `muon build` ou `muon pack`.
> Les explications seront omises.

## Clé network

Les paramètres suivants s'appliquent aux communications de la page web de l'édition de bureau. Si vous spécifiez ces paramètres pour Android, une alerte sera affichée lors de la compilation. Les paramètres de sécurité de réseau et les autorisations Android sont appliqués aux communications via WebView. [Limites sur Android](./limitation.md#backend-android-webview)

| Clé | Type | Valeur par défaut | Description |
| :----------------- | :----------------- | :-------------- | :----------------------------------------------------------------------------------- |
| `allow` | `readonly string[]` | `["asset://**", "data:image/**"]` | Liste des patterns d’URL qui permettent l'ouverture. |
| `authorizedOrigin` | `readonly object[]` | `[]` | Permet une accès réseau supplémentaire aux demandes provenant de l’origine spécifiée. |
| `localAccess.allowInsecureLocalhost` | `boolean` | `false` | Ignore les erreurs de certificat HTTPS invalide de localhost. |
| `localAccess.loopbackOrigins` | `readonly object[]` | `[]` | C’est l’origine qui donne les droits d’accès au réseau loopback. |
| `localAccess.localNetworkOrigins` | `readonly object[]` | `[]` | C'est l'origine qui donne les droits d'accès au réseau local. |

- `allow` fait partie de la liste blanche.
  Lorsque vous spécifiez une table vide, toutes les accès réseau qui incluent des assets locaux ne seront plus autorisés.
  `data:` Le URL du protocole fait également partie de cette liste. Par défaut, `data:image/**` autorise les données d’image. Cependant, une liste explicite de `allow` remplace les valeurs par défaut. Par conséquent, si cela est encore nécessaire, veuillez inclure ce modèle dans la liste.
  `data:**` inclut également `data:text/html,...`, donc si un HTML généré à partir d’une entrée douteuse est chargé, cela peut entraîner l’exécution de tout type de HTML ou JavaScript, la falsification de l’interface utilisateur, ainsi que l’accès à des réseaux autorisés.
  Dans les patterns d’URL, on peut utiliser `*` et `**`.
  `*` ne dépasse pas les séparateurs `:`, `/`, `?`, `#`, tandis que `**` correspond à tous les caractères suivants.
  Les majuscules et minuscules des modèles sont distingués.
- Pour chaque élément de `authorizedOrigin`, il est obligatoire d’indiquer `scheme` et `domain`. Lorsque nécessaire, on indique également `port`.
  - `scheme` et `domain` sont normalisés en lettres minuscules.
  - `domain` ne peut pas inclure `:`, `/`, `?`, `#`, `*`.
  - Si on spécifie `port`, il est nécessaire que ce soit un entier compris entre `1` et `65535`.
  - Cette configuration a un comportement similaire à celui de la transférabilité des autorisations. Par conséquent, veuillez spécifier uniquement des origines fiables, comme des fournisseurs de reconnaissance dignes de confiance, afin que les requêtes proviennent de tels fournisseurs.
- Les éléments `localAccess.loopbackOrigins` et `localAccess.localNetworkOrigins` sont également identiques aux éléments `scheme`, `domain`, `port`.
  Comme CEF ne contrôle que les autorisations d'accès au réseau local demandées par la page, l'URL de destination réelle doit également être autorisée par `allow`.
  Les droits d'accès au réseau local intégré de l'ancien CEF ne sont autorisés que si le même origine figure dans les deux listes.
- `localAccess.allowInsecureLocalhost` active la gestion des erreurs de certificat limitées à localhost dans le processus de navigateur Chromium.
  `allow` La permission de destination et l'accès au réseau local ne sont pas fournis.
  Sauf si vous devez vous connecter à l'endpoint HTTPS localhost qui utilise une certification de développement invalide, laissez-la invalide.
  Comme pour les autres paramètres de type « scalar », les valeurs du fichier de configuration chargé ultérieurement suppléent les valeurs précédentes. Dans tous les cas où ces paramètres sont omis, la valeur effective est donc `false`.
  `muon build` remplit la valeur de `muon.json`, et est donc également appliqué à la version distribuée.

## Clé plugin

Les valeurs par défaut de la table correspondent à celle de la version de bureau. Dans la version Android, les plugins externes sont inclus dans l'APK, et `pages` ne permet que l'utilisation sur le processeur principal issu des assets. [Configuration des plugins Android](./android.md#importations-en-mode-validate)

| Clé | Type | Valeur par défaut | Description |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `path` | `string` | `"./plugins"` | C'est le dossier qui recherche les fichiers plugins externes. |
| `mode` | `"validate" \| "simple"` | `"validate"` | Espace de noms des plugins et méthode d'exposition des fonctions. |
| `pages` | `readonly string[]` | `["asset://main/**"]` | C'est une liste d’URL permettant de faire référence à l'espace de noms de plugins et aux fonctions depuis la page. |
| `plugins` | `readonly object[]` | `[]` | Voici la liste des plugins à activer. |
| `plugins[].name` | `string` | Aucun | C'est le nom de l'extension à activer. |
| `plugins[].config` | `readonly object` | `{}` | C'est la chaîne de caractères key-value qui est passée lors de la mise en place des plugins. |
| `plugins[name="internal"].config["fs.readFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readFile` La limite d’enregistrement par lecture est spécifiée en unités de byte. |
| `plugins[name="internal"].config["fs.readTextFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readTextFile` Spécifie le maximum de bytes raw lus par étape. |
| `plugins[].allow` | `readonly string[]` | Aucun | `simple` Liste des autorisations pour la publication des chemins de fonction en mode public. |
| `plugins[].imports` | `readonly object[]` | Aucun | `validate` Liste des autorisations par module import utilisé dans le mode. |
| `plugins[].imports[].sources` | `readonly string[]` | Aucun | C'est la route relative d'importer glob provenant du chemin du projet. |
| `plugins[].imports[].packages` | `readonly string[]` | Aucun | Liste de noms de paquets NPM auxquels appartient l'importateur. |
| `plugins[].imports[].allow` | `readonly string[]` | Aucun | C'est la passe globale de la fonction plug-in qui est autorisée par cette règle d'import. |

- Si un chemin relatif est spécifié pour `path`, il sera résolu en tant que chemin relatif depuis `muon.json`.
- Lorsque `mode` contient `"validate"`, seules les fonctions d'extension générées par des outils tels que Vite peuvent appeler les fonctions d'extension qui implémentent des modules virtuels avec des capacités.
  `"simple"` Dans ce cas, nous publierons comme d’habitude `window.muon` ainsi que l’objet espace de noms situé en dessous sur la page.
- `pages` se contente de contrôler si une API de plugin doit être intégrée dans la page.
  `"validate"` Ici, il s’agit d’un bridge non séquentiel utilisé pour l’appel de capacités. `"simple"` Dans ce cas, la hiérarchie de niveau `window.muon` est l’objet de l’injection.
  Pour charger des pages et des ressources secondaires dans la version de bureau, il est nécessaire de donner les autorisations séparément via `network.allow`.
- Dans la version de bureau, si on omet `plugins`, les fonctions plug-in ne seront pas publiées. Dans le mode `simple` de la version Android, si on l'omette, les fonctions intégrées correspondantes seront publiées. Si on spécifie une table vide, les fonctions intégrées ne seront pas non plus publiées.
  Pour activer les plugins intégrés, spécifiez `"internal"` pour `name`.
  Pour activer des plugins externes, spécifiez le nom du fichier sans son extension dans `name`.
  Par exemple, dans le cas où on utilise `muon_fs_dialogs_gtk3.so`, `name` correspond à `"muon_fs_dialogs_gtk3"`.
  `"internal"` est le nom de la réservation, il ne peut pas être utilisé comme nom de plug-in externe.
  Il est impossible de spécifier le même `name` plusieurs fois.
- `plugins[].config` est la table de configuration qui est transmise à ce plugin lors de la mise à jour initiale.
  Si rien n'est spécifié ou si c'est `{}`, cela sera considéré comme une configuration vide.
  La clé ne peut pas être une chaîne vide. De plus, ni la clé ni la valeur ne peuvent contenir le caractère NUL.
  Seuls les chaînes de caractères peuvent être spécifiées dans la propriété value. Il est possible de spécifier des chaînes de caractères vides ou contenant des sauts de ligne. Cependant, spécifier object, array, number, boolean ou null entraînera une erreur de configuration.
  La signification et l'interprétation des valeurs de plusieurs lignes, des séparateurs de globes/règles normales, etc., relèvent de la responsabilité de chaque plug-in.
- Les `fs.readFile.maxBytes` et `fs.readTextFile.maxBytes` des plugins intégrés spécifient respectivement les limites maximales de lecture de bytes raw par `muon.fs.readFile` et `muon.fs.readTextFile`.
  La valeur doit être une chaîne de chiffres ASCII représentant un entier décimal non signé. Le nombre complet doit appartenir à l’intervalle `uint64_t`. Les zéros initiaux sont acceptés.
  Chaînes de caractères vides, symboles, espaces, virgules, notation exponentielle, suffixes d'unité, overflow sont incorrects.
  Lorsque ni l'un ni l'autre n'est spécifié, la valeur est de 64 MiB (`67108864` byte). `"0"` est également valide ; dans `readFile()`, seules les ranges vides sont autorisés, tandis que dans `readTextFile()`, seule la source vide est autorisée.
  Les valeurs incorrectes ne sont pas redirigées vers la valeur définie, et une erreur de mise en place du plugin intégrée suivant le nom de clé correspondant `must be an unsigned decimal byte count` se produit.
  La configuration est définie lors de la mise en place du plugin, et ne change pas pendant son exécution. Les modifications sont reflétées lors du redémarrage ou du recyclage.
  Les deux configurations s'appliquent indépendamment uniquement aux fonctions correspondantes, et ne constituent pas une quota qui combine plusieurs opérations. `readTextFile()` autorise la source jusqu'à la limite supérieure ; en cas de dépassement, il ne se réduit pas, et rejette le flux avant la vérification UTF-8/NUL.
- `plugins[].allow` est une liste blanche qui permet de publier les chemins de fonctions détenus par les plugins dans une hiérarchie de `window` en mode `simple`.
  C'est obligatoire dans le mode `simple`, et ne peut pas être spécifié dans le mode `validate`.
  On peut spécifier des patterns comme `muon.fs.*`.
  `*` ne dépasse pas la séparation de `.`, et `**` correspond à tous les caractères suivants.
  Les majuscules et minuscules des modèles sont distingués.
  Pour permettre d'appeler une fonction depuis la page, il est également nécessaire d'autoriser l'injection d'un bridge API vers la page concernée avec `plugin.pages`.
- `plugins[].imports` est une autorisation d'import pour le mode `validate`.
  `validate` Dans le mode de détermination des entrées de plugins, il est obligatoire et l'array vide est interdit. Dans le mode `simple`, cette détermination n'est pas possible.
  `sources` est un glob qui correspond au chemin d’importation relatif depuis le répertoire racine du projet Vite. `packages` représente la correspondance parfaite avec les `name` obtenus en cherchant le `package.json` le plus proche depuis l’importeur.
  Le fichier `package.json` du projet lui-même n'est pas considéré comme faisant partie des `packages`, mais est traité comme un fichier de source normal.
  `sources` et `packages` peuvent être spécifiés l’un ou les deux. Si les deux sont spécifiés, alors la sélection correspondant à l’un ou l’autre sera autorisée.
  La règle import qui ne spécifie aucun de ces deux cas est une erreur de configuration.
- `plugins[].imports[].allow` est le chemin de fonction autorisé par `validate` en mode.
  Il doit être obligatoire et l'tableau vide est interdit.
  On peut utiliser la même syntaxe de glob que celle utilisée pour `plugins[].allow`. Sur le bureau, la syntaxe de glob spécifiée pour la vérification des droits au niveau runtime est transmise telle quelle.
  D'autre part, lors de la génération de l'exportation nommée de modules virtuels tels que `muon:executor`, il est développé en chemin de fonction spécifique par le côté Vite.
  La liste des fonctions des plugins intégrés est déroulée depuis le catalogue détenu par muon-ui. Sur le bureau, le wildcard des plugins externes est Vite lors de dev/build, où `muon-plugin-inspector` charge le plugin et collecte les métadonnées à partir de `muon_init_plugin()`.
  L'inspecteur utilise `plugins[].config` et `signature`/`salt` pour initialiser et valider la signature, mais ne appelle pas le corps de la fonction publique.
  Si wildcard ne peut être transformé en aucune export nommée concrète, cela entraînera une erreur côté Vite.
  Dans Android, l'ensemble des fonctions JSON distribuées par les fournisseurs de plugins externes et le SHA-256 par ABI sont utilisés pour déployer les autorisations de chaque plugin vers des chemin de fonction spécifiques. Veuillez consulter [Plugins externes pour Android](./android.md#plugins-natifs-précompilés) pour les instructions de configuration.

> Note : `capabilities` est une valeur générée lors de la construction du programme. Sur le bureau, `signature` et `salt` sont également calculés et insérés à `muon build` ou `muon pack`. Sur Android, ces deux éléments ne sont pas spécifiés ; on utilise donc le SHA-256 selon l’ABI.
> Les explications seront omises.

## Clé log

| Clé | Type | Valeur par défaut | Description |
| :------------------- | :------- | :--------- | :--------------------------------------------------------------- |
| `level` | `string` | `"info"` | C'est le niveau de journal de référence pour toutes les sources de journal. |
| `output.type` | `string` | `"stderr"` | C'est l'endroit où les logs sont émis. |
| `output.path` | `string` | Aucun | C'est la chemin du fichier de sortie utilisé dans le cas où `output.type` est égal à `"file"`. |
| `sources.muon` | `string` | `"info"` | C'est le niveau de journalisation de l'objet muon. |
| `sources.cef` | `string` | `"warning"` | C'est le niveau de journal des logs internes de CEF/Chromium. |
| `sources.console` | `string` | `"debug"` | C'est le niveau de journalisation pour les sorties de la console JavaScript. |
| `sources.plugin` | `string` | `"info"` | C'est le niveau de journalisation pour les sorties des plugins natifs. |

- Le niveau de journal peut être spécifié comme `"debug"`, `"info"`, `"warning"`/`"warn"`, `"error"`, `"fatal"`, `"off"`.
Les logs provenant de la source spécifiée avec `off` ne seront pas affichés.
- Si on spécifie `level`, le niveau de référence de toutes les sources de logs sera ajusté à cette valeur.
  De plus, si on spécifie `muon`, `cef`, `console`, `plugin` pour `sources`, on peut superposer individuellement uniquement la source cible.
  Même si seule la source `sources` est spécifiée, les sources non spécifiées seront alignées sur la source actuelle `level` avant d’être modifiées individuellement.
  Par conséquent, si vous souhaitez maintenir les valeurs par défaut `cef: "warning"` ou `console: "debug"`, veuillez indiquer explicitement `sources` si nécessaire.
- On peut spécifier `"stdout"`, `"stderr"`, `"file"` pour `output.type`.
  Dans l'environnement POSIX, on peut également utiliser `"syslog"`.
  Dans un environnement Windows, on peut également utiliser `"debug"` et `"eventlog"`.
- `output.type` est le cas de `"file"`. Dans ce cas, `output.path` est obligatoire.
- Le chemin relatif est résolu en tant que chemin relatif depuis `muon.json`, et le directoire parent est créé si nécessaire.
  L'affichage des fichiers se fait par ajout ultérieur.
- `output.type` lorsque `"file"` n'est pas le cas, spécifier `output.path` entraînera une erreur de configuration.

## Clé cdp

Voici les paramètres de débogage à distance pour la version de bureau. Pour la version Android, il est possible d'omettre `cdp.enable` ou de spécifier `false`.

| Clé | Type | Valeur par défaut | Description |
| :------- | :-------- | :----- | :----------------------------------------------- |
| `enable` | `boolean` | `false` | Active le protocole Chrome DevTools Protocol. |
| `port` | `number` | `9222` | Port d’écoute du protocole DevTools Protocol. |

- En mettant `cdp.enable` à `true`, il devient possible de se connecter depuis les outils externes comme DevTools ou les clients CDP.
  Il s'agit de configurations destinées au développement et au débogage. Veuillez les activer uniquement lorsque cela est nécessaire dans les builds distribués.
- `port` doit être un entier de `1024` à `65535`.

## Clé launcher

| Clé | Type | Valeur par défaut | Description |
| :--------------------- | :------- | :--------- | :---------------------------------------------------------------------------------------------------- |
| `defaultVersionPolicy` | `string` | `"tested"` | C’est une politique de version CEF que l’on utilise lorsque `versionPolicy` n’est pas stocké dans `muon-launcher.ini`. |

> Note : Le `appId` qui n'est pas mentionné ici sera calculé et inséré automatiquement au moment du `muon build` ou du `muon pack`.
> Lorsque vous définissez un service Node.js, muon génère `launcher.nodeRuntime` à partir de la correspondance entre `engines.node` et muon pour chaque service. Si vous spécifiez cette valeur dans les paramètres de l'utilisateur, cela entraînera une erreur de build.
