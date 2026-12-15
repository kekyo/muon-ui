# muon-plugin-sdk

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · Français · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

Ce SDK permet de développer des plugins et des services natifs en C/C++ pour muon-ui sous Linux et Windows avec CEF, ainsi que sous Android. Il fournit aussi une API TypeScript pour les services QuickJS. Vous pouvez utiliser les en-têtes publics et les bibliothèques de liaison propres à chaque cible sans télécharger les sources ni l’environnement de compilation de muon-ui.

Générez un modèle de service avec `npx muon-plugin init native/worker --kind service --name worker`. Pour définir un service en TypeScript, utilisez `defineService()` du module `muon-plugin-sdk/services`. Le [guide des services](https://github.com/kekyo/muon-ui/blob/main/docs/fr/services.md) explique comment obtenir et libérer des références, configurer le démarrage automatique, communiquer avec l’interface et appeler du code natif depuis QuickJS.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

Par défaut, le SDK utilise C++20 avec cardio, Make et pkg-config. Choisissez `--language c` pour le C99 ou `--build-system cmake` pour un modèle CMake personnalisé. Un système de compilation existant peut également utiliser l’environnement et le format de sortie du SDK.

`doctor` vérifie les outils, le NDK, les bibliothèques de la cible et les fichiers du SDK. Il indique les éléments manquants et la marche à suivre pour les installer. Les applications qui utilisent des plugins précompilés n’ont besoin ni du SDK de développement ni d’un compilateur natif.

Consultez le [guide de développement, d’installation et de distribution via npm](https://github.com/kekyo/muon-ui/blob/main/docs/fr/muon-plugin-sdk.md) et les [exemples autonomes](examples/README_fr.md). Utilisez la même version du SDK et de muon-ui. Les cibles prises en charge sont Linux (amd64, armhf, arm64), Windows (i686, amd64) et Android (arm64-v8a, x86_64).
