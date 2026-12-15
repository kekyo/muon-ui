# Téléchargement et mise à jour de CEF

Le fichier de jeu binaire de CEF est réputé pour sa très grande taille.
De plus, si des vulnérabilités sont découvertes dans CEF, le binôme CEF sera mis à jour. Si l'application muon est distribuée telle quelle, cela entraînera une mise à jour de l'ensemble de l'application muon, en raison de la mise à jour du binôme CEF.

Ainsi, la version de bureau de muon effectue le téléchargement des fichiers nécessaires lors de l'exécution de l'application muon, afin de réduire la taille de ces fichiers et de simplifier l'actualisation des binaires CEF.
Si vous définissez [Services Node.js](services.md) dans l'application de bureau, nous préparerons également une exécution Node.js qui satisfait à `engines.node` dans `package.json` de chaque service.
`muon build` et `muon pack` contiennent le code du service, les paquets dépendants en temps d’exécution, ainsi que les conditions de version de Node.js nécessaires. Le fichier exécutable est préparé par le lanceur.

Si les binaires CEF nécessaires manquent en local, muon les télécharge automatiquement depuis le site de distribution officiel de CEF lors de l’exécution de `npm run dev`, de la compilation de `muon-core` ou du lancement de l’application distribuée par l’utilisateur final.
Cela prend un peu de temps, mais le fichier tarball CEF téléchargé est enregistré localement. Par conséquent, la prochaine fois, nous utiliserons ce fichier enregistré.
Même lorsque Node.js runtime est nécessaire, il est téléchargé depuis le site de distribution officiel de Node.js lors de l’exécution de la lanceur pendant le développement ou après la distribution. Un même cache muon est alors réutilisé.
Si les deux sont nécessaires, CEF et Node.js sont préparés en parallèle. Les notifications de progression sont serialisées, permettant ainsi de mettre à jour une seule notification de progression de manière sécurisée pendant le téléchargement en parallèle.

- Le cache local est placé dans le répertoire `~/.cache/muon/` sur Linux, et dans le répertoire `$HOME\.cache\muon\` sur Windows.
- `MUON_CACHE_DIR` En spécifiant les variables d'environnement, il est possible de superposer le répertoire de sauvegarde.

Dans le répertoire de la trésorerie, sont stockés le catalogue, les informations de vérification, ainsi que les archives téléchargées.

```text
~/.cache/muon/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── cef_binary_<version>_<target>_minimal.tar.bz2
    └── node
        └── <version>
            └── node-<version>-<target>.<archive-extension>
```

Pour les informations de sortie de Node.js, utilisez le `https://nodejs.org/dist/index.json` officiel. Les archives sélectionnées sont vérifiées par SHA-256 et indiquées dans le `SHASUMS256.txt` de la même version.
Lors de l’utilisation des services Node.js, il est nécessaire de choisir les versions officielles adaptées aux plateformes concernées, afin que celles-ci répondent à toutes les exigences liées aux paramètres `engines.node` et muon de chaque service.
Sans spécifier `engines.node` pour aucun service, nous utiliserons la dernière version LTS qui répond aux conditions. Si aucune version LTS correspondante n'est disponible, les préparatifs échoueront.
Même si l’un des services spécifie `engines.node`, nous donnons la priorité à la version LTS la plus récente qui répond aux conditions. Si aucune version LTS correspondante n’existe, nous choisissons la version la plus récente parmi toutes les versions qui répondent aux conditions.

Dans l'output de `muon build` ou le runtime normal pour l'installateur, le répertoire `dist-muon/<target>` distribué est traité comme des données source uniquement pour lecture.
Lorsque l'utilisateur final lance l'application, `muon-launcher` stocke l'ensemble du dist dans le répertoire d'état de l'utilisateur au niveau de `runtime/`, avant son exécution. Là, le binaire CEF et, si nécessaire, le runtime Node.js sont déployés, avant que `muon-core` ne soit lancé.
La runtime de Node.js est placée dans un `runtimes/node/` distinct de la racine de l'application, et son contenu se limite à `LICENSE` et `bin/node` (et `bin/node.exe` sur Windows).
Les fichiers tels que npm et Corepack inclus dans l'archive de formule ne sont pas placés dans le runtime.
Le profil CEF est placé dans le `profile/` de la même route d'état de l'application

- Linux : `$XDG_STATE_HOME/<appId>/runtime/` et `$XDG_STATE_HOME/<appId>/profile/`, ou `$HOME/.local/state/<appId>/runtime/` et `$HOME/.local/state/<appId>/profile/`
- Windows : `%LOCALAPPDATA%\<appId>.<arch>\runtime\` et `%LOCALAPPDATA%\<appId>.<arch>\profile\`. `<arch>` correspond à `amd64` ou `i686`.

Lors de la préparation au démarrage, on détermine la version de CEF et l'actualisation du catalogue en suivant le élément `muon-launcher.ini` du répertoire d'état de l'utilisateur.
La politique de version CEF de ce fichier est spécifique à CEF, tandis que la version Node.js est déterminée à partir des exigences de runtime intégrées.
Pour plus d’informations sur ces sujets, veuillez consulter un chapitre distinct.

Les distributions portables `muon pack --type zip` et `muon pack --type tgz`/`tar.gz` sont une exception.
Lorsque l'on lance l'application de démarrage située directement sous `<packageName>/<target>`, `muon-launcher` prépare CEF et les modules de runtime Node.js nécessaires de manière in-place dans le même répertoire, et `muon-core` lance également cette application en utilisant ce répertoire comme répertoire de travail.
Dans les distributions portables, lors de la compilation, `browser.profilePath` est fixé à `profile`. Par conséquent, le profil CEF est créé dans le répertoire `profile/` directement sous l'emplacement d'expansion.
Le répertoire d'état de l'utilisateur n'est pas utilisé pour le temps d’exécution et le profil.
Cependant, le cache des archives CEF et Node.js téléchargées est conservé dans le répertoire système `MUON_CACHE_DIR` ou par défaut `~/.cache/muon/`, comme d'habitude.

Les paquets deb Linux standard utilisent également le répertoire d'état utilisateur « runtime », qui est le même que celui de l'installateur standard mentionné ci-dessus.
Seuls les paquets deb générés à partir de `muon pack --type deb --linux-sandbox=setuid` sont une exception. Le helper privilegié appartenant au root prépare le CEF et les versions de Node.js nécessaires pour le runtime système.
Pour configurer ce système de démarrage, il est nécessaire d'avoir les droits d'administrateur. En contrepartie, le fichier `cef-sandbox` nécessaire pour CEF sous Linux est complètement activé.

Si vous avez distribué un paquet deb avec setuid créé avec Muon 0.10.0 à 0.41.0 inclus, recréez-le avec une version de Muon qui inclut la version corrigée de `muon-runtime-helper` et invitez les utilisateurs à mettre à jour le paquet installé. Les mises à jour automatiques de CEF ne mettent pas à jour le `muon-runtime-helper` fourni dans le deb. Le premier démarrage après la mise à jour peut prendre plus de temps que d’habitude, car Muon reconstruit l’environnement d’exécution du système.
