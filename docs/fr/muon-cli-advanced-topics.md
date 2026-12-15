# muon CLI

Pour les versions Android de `prepare`, `build` et `pack --type apk`, veuillez consulter [Compiler et distribuer une application Android](./android.md). Les instructions suivantes s'appliquent uniquement à la version desktop. Les sujets concernés par `--all` ne s'appliquent également qu'à la version desktop.

muon est essentiellement conçu pour être utilisé avec le plugin Vite, mais il est également possible de développer sans utiliser ce plugin.
Dans ce cas, utilisez le commande CLI `muon`.

## Lancement direct avec muon run

Si vous ne souhaitez pas utiliser le serveur de développement de Vite, et que vous voulez ouvrir localement le répertoire d'assets généré directement via muon, vous pouvez utiliser `muon run`

```bash
npx muon run
```

- `muon run` ne lance pas le serveur de développement de Vite. Par conséquent, `muon run` ne fonctionne pas avec HMR.
- Lorsqu'il y a au moins une définition pour `server.proxy` de Vite, le proxy ne peut être utilisé que via le serveur de développement Vite, et ne fonctionne pas pour les applications lancées. Par conséquent, `muon run` affiche une alerte dans le flux de sortie stderr.
- Si `--assets` est spécifié, l'objet local spécifié est lancé directement, comme d'habitude.
- Si `--assets` est omis et que `vite.config.*` contient uniquement les plugins muon et Vite, alors `muon run` exécute `vite build` avant le lancement.
  Lire les valeurs `build.outDir` et `base` de Vite, placer la sortie de la construction sous `.muon/run/assets/main/`, puis exécuter muon en utilisant cette valeur `.muon/run/assets` comme `asset.sourcePath`.
  Par exemple, dans le cas de `base: "/foo/"`, le résultat est placé dans `.muon/run/assets/main/foo/`, et si `muon.json` n'a pas `browser.startPage`, alors `asset://main/foo/index.html` est ouvert.
- Si le plugin Vite ou muon n'est pas disponible, les problèmes seront résolus dans l'ordre suivant : `--assets`, `muon.json`, `asset.sourcePath`, `assets/`.
  Dans le cas de `asset://main/index.html`, veuillez noter que `assets/main/index.html` est consulté. La partie nom d'hôte de l'URL est traitée comme une sous-directory.
- Si le plugin muon Vite est présente uniquement dans le fichier `vite.config.*`, alors `muon run` lit les valeurs `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost` et `build.configPath`.
- Si le même élément est spécifié via l'option CLI, la priorité est donnée à l'CLI, et `open` est ignoré par rapport à `muon run`.
  `build: false` entraîne une erreur lors de l’exécution de l’exécutable Vite-backed sans `--assets`. Cependant, si `--assets` est spécifié, l’exécutable de l’asset désiré sera lancé comme d’habitude.
- L’ordre de priorité de `allowInsecureLocalhost` est celui de `--allow-insecure-localhost`, suivi de l’option de plug-in Vite explicitée par `muon.json`, et enfin de `network.localAccess.allowInsecureLocalhost` et `false`.
  Les flags CLI ne sont activés que lors de la configuration ; il n’existe pas de format CLI en sens négatif.
- Spécifiez `--no-debugger` pour désactiver les réglages de développement par défaut de muon DevTools, du raccourci de redémarrage et de CDP.
- Pour ignorer l'erreur de la certification HTTPS de développement localhost, spécifiez `--allow-insecure-localhost`.
  Si cette flag raw est transmise directement au muon-launcher destiné à la distribution, elle sera de nouveau rejetée avant le lancement.
  Si cet état est nécessaire dans la build de distribution, veuillez définir `network.localAccess.allowInsecureLocalhost` dans `muon.json`.
- `muon run` prépare CEF avant le lancement. Si vous avez défini un service Node.js, préparez également Node.js, et utilisez `runtimes/node/bin/node` dans l'état (et `node.exe` sur Windows).

Contrairement à l'utilisation du plugin Vite, il est possible de gérer naturellement la division des pages en fonction du nom de l'asset hôte.
Par exemple, `asset://main/index.html` et `asset://sub/index.html` sont traités comme des origines différentes par CEF.
Si l'on souhaite effectuer une séparation de sécurité de haut niveau, ou si l'on souhaite l'appliquer également à la filtration par la liste blanche des muon.
Pour plus de détails, veuillez consulter le chapitre sur les permissions des assets locaux.

> Remarque : Même en utilisant le plugin Vite, la séparation des noms d'hosts d'assets fonctionne. Cependant, par défaut, tous les fichiers de contenu générés par Vite sont placés sous le dossier `main/`. Par conséquent, si vous utilisez différents noms d'hosts, il est nécessaire de configurer le processus de build de Vite ou de le faire manuellement.

## Compilation en vue de la distribution

La génération de la build pour la distribution peut également être effectuée depuis la CLI `muon`.

```bash
npx muon build
```

Si le plugin muon Vite est incluse dans `vite.config.*`, `muon build` lit les arguments de `muon({ ... })`, et utilise les mêmes paramètres de build que `vite build`.
Cependant, si les options CLI sont spécifiées, ces paramètres seront superposés.

Si le plugin muon Vite n’est pas configurée, `muon build` ne lance pas automatiquement le script npm pour la création de contenu, ni `vite build`. Les assets existants sont alors regroupés dans le répertoire de distribution.
Dans ce cas, les sources d'actifs sont résolues dans l'ordre `asset.sourcePath` de `--assets`, `muon.json` de `assets/` (de même que pour `muon run`).

`asset.sourcePath` est traité comme un chemin relatif depuis le dossier où se trouve le fichier de configuration, ou comme un chemin absolu.
Si l'origine de l'asset est un répertoire, il est enregistré dans le fichier `assets.zip`. Si c'est un fichier ZIP, il est copié directement dans le dossier de distribution `assets.zip` et signé.
De plus, si on spécifie des fichiers normaux tels que `README.md` ou `LICENSE` dans `files` de `package.json`, les fichiers qui répondent aux conditions sont copiés directement dans le répertoire de distribution.
Si le paramètre `build.distributionFiles` du plugin muon Vite est spécifié, cette liste sera utilisée à la place de `files` de `package.json`.

Lorsque vous définissez un service Node.js dans l'application de bureau, `muon build` et `muon pack` contiennent le code du service et les paquets dépendants à exécuter. Le lanceur de distribution prépare Node.js qui répond aux conditions de version de chaque service lors de l'exécution. Les mises à jour sont reflétées lors de la prochaine exécution.

Lorsque vous spécifiez un cible, utilisez `--target linux-amd64` comme indiqué. Si vous souhaitez générer toutes les cibles associées, utilisez `--all`.
En l’absence du plugin muon Vite, le cible non spécifié `muon build` correspond au cible de l’hôte en cours d’exécution.

Voici des exemples de configuration des options telles que le nom et l'icône à attribuer au fichier d'application muon généré lors de la construction

```bash
npx muon build --icon icons/app.png --windows-version 1.2.3
npx muon build --icon icons/app.png --linux-name "My App"
```

- `--icon` correspond à la spécification de l’icône statique pour l’application muon. Elle servira de source commune pour les icônes affichées dans le bar de titre lors du lancement, que ce soit sur Windows PE/NSIS, sur le bureau Linux, ou ailleurs.
- Sur les systèmes Windows cibles, on peut superposer les métadonnées des ressources Windows pour le lancement et l’installateur NSIS, à l’aide des éléments `--windows-icon`, `--windows-product-name`, `--windows-file-description`, `--windows-company-name`, `--windows-version`, `--windows-copyright`.
  `--windows-icon` est un override d’icône spécifique au système d’exploitation Windows.
  La même valeur peut également être spécifiée comme `windows.resource` pour `muon.json`.
- Lors de l'exécution de Windows Code Sniffer, spécifiez `--windows-sign-command`, `--windows-sign-arg` répétable, `--windows-sign-target`.
  Pour `--windows-sign-arg`, il est nécessaire de disposer de `{path}` qui sera remplacé dans les fichiers concernés par la signature. De plus, `{target}` et `{kind}` peuvent également être utilisés.
  Si on spécifie `--no-windows-code-signing`, alors `windows.codeSigning` de `muon.json` sera désactivé.
- Sur le système cible Linux, les métadonnées de l’entrée de bureau peuvent être modifiées par les valeurs `--linux-desktop-id`, `--linux-name`, `--linux-comment`, `--linux-icon`, `--linux-categories`, `--linux-startup-notify`.
  `--linux-icon` est une icône override spécifique aux systèmes d’exploitation Linux.
  La même valeur peut également être spécifiée comme `linux.desktop` pour `muon.json`.

> Remarque : Si le plugin Vite n'est pas utilisée, et que les assets générés sont enregistrés directement via la CLI muon, la CLI elle-même ne résout pas le problème des modules virtuels (la référence au plugin muon par l'intermédiaire de `import`).
## Créer et exécuter une AppImage

AppImage est un fichier unique pour Linux qui peut être lancé sans utiliser d'installateur. Il est créé pour chaque CPU avec les commandes suivantes.

```bash
npx muon pack --type appimage --target linux-amd64
npx muon pack --type appimage --target linux-armhf
npx muon pack --type appimage --target linux-arm64
```

Le point de génération est `artifacts/<packageName>-<version>-<target>.AppImage`. Même en omettant `--type`, le format de génération pour Linux inclut AppImage. Ce n'est pas possible pour Windows et Android.

Pour créer cet environnement, il est nécessaire de disposer de Linux, Node.js, les programmes `readelf` et `file` de `binutils`, ainsi que d'un shell standard et des programmes de la bibliothèque coreutils. Sur Debian et Ubuntu, on peut installer les logiciels manquants avec `apt-get install binutils file`. Il peut également être généré pour ARM depuis les hôtes amd64. La version fixe d’appimagetool et le programme de démarrage pour la CPU cible sont obtenus lors du premier paquet, et un test SHA-256 est effectué. À partir de maintenant, on utilisera à nouveau `$XDG_CACHE_HOME/muon/appimage` ; si rien n’est spécifié, on utilisera `~/.cache/muon/appimage`. On peut spécifier un autre emplacement de sauvegarde à `MUON_APPIMAGE_TOOLS_DIR`. [appimagetool](https://github.com/AppImage/appimagetool/tree/1.9.1) [Programme de démarrage](https://github.com/AppImage/type2-runtime/tree/20251108)

Distribuez les fichiers adaptés à la CPU qui effectue l'exécution, et lancez-le avec les droits d'exécution nécessaires.

```bash
chmod +x ./my-app-1.0.0-linux-amd64.AppImage
./my-app-1.0.0-linux-amd64.AppImage
```

CEF n'est pas inclus dans le paquet. Lors de la première démarrage, le lancer existant obtient CEF, et les applications qui utilisent les services Node.js obtiennent également la version nécessaire de Node.js. La politique de sélection de CEF est la même que celle de deb. Les valeurs autres que `tested` peuvent également être utilisées. Les versions prêtes à l'emploi et les caches obtenus sont réutilisés. Cependant, lorsqu'une version non obtenue est choisie, ou lorsqu'un catalogue nécessaire n'est pas disponible, une communication est nécessaire. Ce n'est pas une forme qui garantit le démarrage hors ligne dès la première utilisation.

Le cache partagé de l'archive obtenue est stocké dans `$XDG_CACHE_HOME/muon/` ; si ce n'est pas spécifié, il est stocké dans `~/.cache/muon/`. Vous pouvez spécifier un autre emplacement de stockage via `MUON_CACHE_DIR`.

Le contenu de l'AppImage est destiné uniquement à la lecture. CEF, Node.js : le répertoire de démarrage est préparé à `$XDG_STATE_HOME/<appId>/runtime/`. Si ce répertoire n'est pas spécifié, on utilise `~/.local/state/<appId>/runtime/`. Le profil suit la configuration `browser.profilePath` de l'application. Après avoir déplacé l’AppImage, il est nécessaire de le lancer directement depuis ce nouvel emplacement. Cela permetra de mettre à jour le menu ainsi que les destinations de lancement automatique valides. Il n'est pas nécessaire d’activer à nouveau l'arrêt automatique. [Suppression de l’endroit de conservation et de l’enregistrement](./package-install-location-advanced-topics.md)

Pour le démarrage normal, il est nécessaire de disposer de la fonction FUSE du noyau et de l'autorisation d'utilisation. Comme le programme de démarrage utilisé par muon contient statiquement les bibliothèques de l'espace d'utilisateur de FUSE, il n'est pas nécessaire d'implémenter `libfuse2` séparément. Dans les environnements où FUSE n'est pas disponible, veuillez utiliser l'exécution de déploiement. [Configuration de type2-runtime](https://github.com/AppImage/type2-runtime/blob/20251108/README.md) [Exécuter l’opération](https://docs.appimage.org/user-guide/troubleshooting/fuse.html)

```bash
./my-app-1.0.0-linux-amd64.AppImage --appimage-extract-and-run
```

Pour les menus et l'exécution automatique, insérez le chemin du fichier AppImage original ; cette valeur ne sera pas enregistrée. Si vous souhaitez lancer l'application depuis une session qui ne peut pas utiliser FUSE, veuillez définir la variable d'environnement de la session `APPIMAGE_EXTRACT_AND_RUN=1`. La méthode setuid du sandbox CEF est spécifique à deb ; si vous spécifiez `--linux-sandbox=setuid` dans l'AppImage, cela entraînera une erreur lors de la compression. [Contraintes de sandbox](./limitation.md#limites-de-lactivation-du-bac-à-sable-cef-sous-linux)

### Environnement d’exécution sous Linux

Les critères de build pour les binôres distribués sont ceux de Debian 12. Pour l'exécution, il est nécessaire d'avoir GTK 3, GLib 2.74 ou supérieur, ainsi que les méthodes d'entrée correspondantes, le loader d'images et les données de configuration. Veuillez installer ces éléments comme des paquets de l'OS. La limite inférieure de GLib est celle utilisée par [API de création asynchrone de liens symboliques](https://docs.gtk.org/gio/method.File.make_symbolic_link_async.html) de muon.

GTK・GLib et ses modules associés utilisent des éléments provenant du système. Les méthodes d'entrée et les thèmes suivent également la configuration du lieu d'exécution. Pour les versions binaires distribuées pour amd64, arm64 et armhf, il est nécessaire d’utiliser glibc version 2.34 ou supérieure. Il est également nécessaire de disposer de C++ Runtime, NSS, ALSA, X11・Wayland, des pilotes de GPU, GBM, des certificats CA, et `curl`. Par exemple, pour un conteneur de configuration minimale, il ne suffit pas d'y placer uniquement un AppImage pour avoir les bibliothèques nécessaires à son exécution.

Les exigences minimales sont calculées à partir du CEF lors de la compilation de muon et de tous les composants natifs terminés. Les détails peuvent être trouvés à l'endroit `linux-dependencies.json` de la distribution NPM, identique à l'endroit `dist/runtime/<target>/linux-dependencies.json.txt`. Le fichier .deb contient ces informations ainsi que les conditions de dépendance déterminées à partir des composants natifs de l'application. Seuls les versions de GTK ou GLib suffisent pour garantir le fonctionnement sur n'importe quelle distribution.

Même si un CEF futur est choisi lors de l'exécution, les exigences calculées à partir du CEF de référence lors de la compilation seront utilisées. Les exigences supplémentaires propres à ce CEF ne seront pas réévaluées. Si le plugin native nécessite des bibliothèques encore plus récentes, veuillez également compiler le plugin en fonction de l'environnement concerné. [L'environnement de déploiement Linux de CEF](https://chromiumembedded.github.io/cef/branches_and_building.html)
