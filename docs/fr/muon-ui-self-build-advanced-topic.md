# Compilation de muon-ui à partir des sources

Installer les paquets nécessaires.

```bash
apt-get update
apt-get install -y \
  build-essential ca-certificates cmake curl dbus file g++-mingw-w64 \
  git libasound2-dev libdrm-dev libgbm-dev libgtk-3-dev \
  libnss3-dev libxss-dev ninja-build wine xvfb
apt-get install -y \
  nodejs npm
```

- Node.js est testé pour la version 24. Il peut également être installé depuis [nvm](https://github.com/nvm-sh/nvm).

Pour la compilation et les tests complets du corps muon, qui comprend les composants Android, il est également nécessaire de disposer de JDK 17 à 25 ainsi que du SDK Android. Les tests ont été effectués avec JDK 25.0.3. Après avoir effectué l'étape [Préparation de l'application Android](./android.md#prérequis), ajoutez le NDK et CMake nécessaires pour créer les composants natifs du corps muon. Pour les utilisateurs de l'application muon standard, cette mise à jour n'est pas nécessaire.

```bash
android --sdk="$ANDROID_HOME" sdk install ndk/29.0.14206865 cmake/4.1.2
```

## Organisation du code source

Les fonctionnalités d'exécution sont placées dans `core/`, les fonctionnalités de coordination avec la CLI et Vite, ainsi que les fonctions de build et de distribution des applications, sont placées dans `ui/`. Chacun des `common/` correspond à des traitements communs, tandis que `cef/` et `android/` correspondent à des traitements spécifiques au backend. Les tests sont placés dans les niveaux `common-test/`, `cef-test/` et `android-test/` qui correspondent au même niveau que l'implémentation.

Dans `builder/`, on trouve les outils de build natifs ; dans `node/`, on trouve le code utilisé pour exécuter les services Node.js. Le code source du paquet npm pour les utilisateurs `muon-ui` se trouve dans le répertoire `ui/`.

## Compiler et tester

```bash
npm install
npm run build
npm run test
```

Lancez muon depuis la page de débogage.

```bash
npm run dev
```

## Tests sur un appareil Android

Le test complet comprend la construction de l’APK et les tests statiques. Pour les tests sur les terminaux, veuillez exécuter les commandes suivantes après une connexion ADB. L’émulateur teste les versions API 37・x86_64・16 KiB, tandis que le Pixel 6 teste les versions API 37・arm64-v8a・4 KiB.

```bash
ANDROID_SERIAL=emulator-5556 npm run test:android --workspace muon-android-tester
ANDROID_SERIAL=your-pixel6-serial npm run test:android:pixel6 --workspace muon-android-tester
```

Les applications indépendantes qui ne utilisent que les distributions npm sont testées en ce qui concerne la CLI publique/Vite, la signature, le stockage, le redémarrage, et la conservation des données après mise à jour. L'application de test spécifique sur l'terminal `dev.muon.e2e.publicconsumer` est réécrite pour les tests.

```bash
npm run build --workspace muon-ui
mkdir -p .run/android-e2e
npm pack --workspace muon-ui --pack-destination .run/android-e2e
ANDROID_SERIAL=your-device-serial node ui/android-test/test-packaged-application.mjs .run/android-e2e/muon-ui-0.0.1.tgz
```

Veuillez utiliser le nom tgz correspondant à la version réelle. Si vous ajoutez `--plugins`, générez d’abord le plugin de test avec `npm test --workspace muon-android-tester`. Le résultat sera placé dans `core/android-test/.build/plugins/<abi>/`. Lorsque vous utilisez `--validate`, la vérification des droits en mode validate sera également effectuée. La même application indépendante sera également testée dans un émulateur de 16 KiB lors du processus de CI.

## Tests de bout en bout des binaires Windows

Pour le test e2e du binary Windows, il est nécessaire d'avoir une machine Windows 11 (amd64) avec un agent distant [agent-rover](https://github.com/kekyo/agent-rover/) démarré. Des machines virtuelles peuvent également être utilisées. Node.js est également nécessaire dans la chaîne de déploiement. Le test est effectué avec Node.js 24. Après l'installation, redémarrez agent-rover et assurez-vous que la nouvelle chaîne de déploiement est prise en compte.

Pour la connexion, utilisez la configuration standard d’agent-rover 0.11.0. Suivez les instructions de [Configuration de connexion du formulaire README](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#接続設定ファイル) et enregistrez l'endroit de connexion dans le dossier `~/.agent-rover` du répertoire home de l'utilisateur qui lance le test. Si cela est déjà fait, il n'est pas nécessaire de copier l'hôte et le token dans les variables d'environnement.

Préparez également un agent pour Windows à la version 0.11.0. Pour les mises à jour depuis la version 0.10.0, démarrez l'agent sur Windows, remplacez les fichiers distribués et redémarrez l'ordinateur. Veuillez consulter le document [instructions officielles de mise à jour](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#windows-エージェントの更新).

Voici un exemple de fichier de configuration.

```ini
[win11]
test-agent.example.com=<access-token>
```

Avec le `npm test` normal, nous exécutons également des tests visuels pour Windows i686・amd64, ainsi que des tests sur le matériel pour l'installateur. Les commandes permettant d'exécuter uniquement des tests sur le matériel sont les suivantes.

```bash
npm run test:windows-e2e --workspace muon-core-tester
npm run test:windows-nsis-e2e --workspace muon-ui
```

Par défaut, on utilise la section `win11`. Si vous choisissez une autre section, veuillez spécifier `MUON_E2E_AGENT_SECTION=vm` dans la commande. Le SDK s’occupe de la sélection de la destination de connexion et de la répétition des tentatives. Le SDK donne la priorité à `.agent-rover` situé dans le répertoire de travail lors de l'exécution, donc veuillez faire attention à la priorité des fichiers du même nom dans le workspace npm.

Si aucun fichier de configuration n'est disponible, ou si le SDK ne parvient pas à établir une connexion, la raison sera affichée et les tests sur le véhicule réel seront ignorés. Les erreurs liées à la construction, à la transmission ou à la vérification après la connexion constituent des échecs lors des tests. Pendant la construction locale et à la fin de chaque sœur, la connexion au véhicule réel est libérée.

Le répertoire de travail sur l'ordinateur physique peut être modifié via `MUON_E2E_REMOTE_WORK_DIR`. Si Node.js n'est pas dans le PATH de l'ordinateur physique, les fichiers d'exécution utilisés pour le processus de test supplémentaire peuvent être spécifiés via `MUON_E2E_REMOTE_NODE_PATH`. Les tests d'écran vérifient automatiquement les routes de communication IPv4 pour CDP et HTTP. Dans les réseaux où il est nécessaire de spécifier séparément l'adresse de retour vers le serveur HTTP, on peut utiliser `MUON_E2E_REMOTE_HTTP_HOST`.

## Création des paquets

```bash
# Prerequisities
sudo apt-get install -y podman
sudo podman run --rm --privileged docker.io/multiarch/qemu-user-static --reset -p yes

# Verify QEMU is working:
podman run --rm --platform linux/arm64 docker.io/library/debian:trixie-slim uname -m
# Should output: aarch64
```

Avant de générer le paquet, préparez l'image de conteneur pour la build. Cette étape correspond à la build native et
Pour intégrer les dépendances nécessaires à la vérification des plateformes dans les images Podman dédiées à chaque cible, à chaque génération de paquet
On peut réduire le temps nécessaire pour installer les paquets apt dans chaque conteneur.

```bash
# Build prerequisite images
./prereq.sh
```

Par la suite, les commandes suivantes permettent de construire tous les fichiers binaires pour les différentes plateformes, et de générer les paquets NPM.

```bash
npm run pack
```

L'entrée pour la génération de paquets est `build_package.sh`. Si vous souhaitez passer directement les options de génération, veuillez exécuter `build_package.sh`.

- Il faut beaucoup de temps pour construire et tester le code natif pour toutes les architectures qui sont supportées (il peut prendre plus de 30 minutes).

### Compilation de référence pour Linux et dépendances

Les distributions Linux sont construites dans un conteneur Debian 12 créé par `prereq.sh`. Le GCC 12 et `scripts/linux-baseline.Containerfile`, qui définit l'environnement de base pour les bibliothèques partagées, sont utilisés. GTK et GLib sont liés aux paquets système du conteneur, et lors de l'exécution, les bibliothèques système de la distribution sont utilisées. Il n'y a pas de processus pour ajouter aux distributions des bibliothèques partagées liées à GTK, des modules d'entrée, des lecteurs d'images, ni des données de configuration.

Si vous mettez à jour CEF ou l'environnement de référence, veuillez créer à nouveau l'image et les documents de distribution. Si vous voulez juste vérifier amd64, ajoutez `--arch amd64` aux deux commandes.

```bash
bash prereq.sh --force
bash build_package.sh --target dist
```

Dans le fichier `core/cef/dist-linux-*/linux-dependencies.json` pour chaque objet, on stocke les CEF utilisés lors de la build, les exigences des bibliothèques, l'environnement de référence, ainsi que les conditions de dépendance liées au fichier deb. Le `.json.txt` du même endroit est la version lisible. Si les symboles requis et les bibliothèques nécessaires ne peuvent pas être résolus pendant le processus de construction, une erreur sera signalée.

Ces informations de dépendance sont enregistrées dans `ui/dist/runtime/<target>/`. Lors du paquetage de l'application, il n'est pas nécessaire de récupérer CEF à nouveau, car cette information est combinée avec les composants natifs de l'application elle-même. Même si la politique de sélection CEF en temps d’exécution est modifiée, le CEF de l'entrée d'analyse ne change pas.

Les vérifications avant la distribution de NPM, ainsi que la création d'AppImage, deb ou tar.gz depuis des applications indépendantes, peuvent être vérifiées avec les commandes suivantes. Après une build unique, veuillez spécifier `linux-amd64` à la fin de la commande de vérification.

```bash
npm run verify:package-runtime --workspace muon-ui
mkdir -p .run/linux-package-check
npm pack --workspace muon-ui --ignore-scripts --pack-destination .run/linux-package-check
node ui/cef-test/test-packaged-appimage.mts .run/linux-package-check/muon-ui-0.0.1.tgz linux-amd64 linux-armhf linux-arm64
```

Veuillez utiliser le nom tgz correspondant à la version réelle. Cette vérification installe les distributions NPM dans un répertoire temporaire et génère les trois formats depuis la CLI publique. Vérifiez que le fichier inclus ne contienne pas de licence, d'informations de dépendance, ni CEF. L'outil de génération d'AppImage valide et stocke les hachages. Dans le CI, la même vérification est exécutée à partir de la build de base amd64. Le `npm test` normal effectue également les tests de la version de développement. Par conséquent, veuillez terminer la phase de staging pour la distribution avant de créer le NPM.
