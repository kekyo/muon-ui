# Exemples autonomes de plugins et d’applications

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · Français · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

Vous pouvez copier ce répertoire en dehors du dépôt muon-ui. Dans `application`, exécutez `npm install`, puis vérifiez les prérequis avec `npx muon-plugin doctor --target linux-amd64`. Pour essayer le SDK et muon-ui avant leur publication, indiquez les deux archives tgz avec `npm install -D /path/to/muon-plugin-sdk.tgz /path/to/muon-ui.tgz`.

| Répertoire      | Utilisation illustrée                                                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `local`         | Plugin C++20 avec cardio réservé à l’application, compilé avec Make et pkg-config.                                                                                                         |
| `vendor-plugin` | Plugin C99 qui intègre une bibliothèque d’un autre répertoire à l’aide de CMake.                                                                                                           |
| `vendor-source` | Petite bibliothèque C autonome qui tient lieu de bibliothèque externe. Elle ne dépend ni de muon ni du SDK.                                                                                |
| `application`   | Application Vite qui utilise les sources locales des deux plugins et les appelle quand vous cliquez sur un bouton.                                                                         |
| `npm-package`   | Fichier package.json pour distribuer les binaires de `local` via npm.                                                                                                                      |
| `services`      | Services d’écho en C99, d’écho, d’événements et d’appel de plugins natifs avec QuickJS, de lecture et d’écriture de fichiers avec Node.js, ainsi que les déclarations de types TypeScript. |

Utilisez les exemples de services avec le [guide des services](https://github.com/kekyo/muon-ui/blob/main/docs/fr/services.md). Copiez `native-echo.c` à la place du fichier `service.c` généré avec `init --kind service --language c` et indiquez le fichier TypeScript dans le champ `entry` du service. Pour utiliser `quickjs-native.ts`, il faut le plugin compilé à partir du modèle habituel de `init --name counter` et l’autorisation d’appeler `muon.counter.increment`.

`node-files.ts` est un service Node.js pour CEF. Copiez-le avec `node-greeting.txt` dans un projet de service contenant un fichier `package.json`, puis renseignez `runtime: "node"`, `project` et `entry`. Le service utilise le contenu de la ressource pour répondre à `greet`. Lors de l’arrêt asynchrone, il enregistre le dernier nom dans son espace de données privé.

Dans `application`, exécutez `npm run dev` pour lancer l’application de développement. Compilez-la avec `npm run build` pour Linux, `npx muon build --target windows-amd64` pour Windows ou `npx muon build --target android` pour Android. Préparez aussi l’environnement de développement de chaque plateforme.

Si vous utilisez une bibliothèque tierce ou un sous-module réel, adaptez `VENDOR_SOURCE_DIR` dans `vendor-plugin/muon-plugin.build.json` et la cible de liaison CMake au projet externe. Laissez les sources externes intactes et placez le code d’intégration dans `vendor-plugin`. Générez les fichiers de sortie dans le répertoire indiqué par le SDK.

Pour essayer la distribution via npm, exécutez les commandes suivantes depuis `application`. Répétez la compilation pour chaque cible avant de créer le paquet.

```bash
npx muon-plugin build ../local/muon-plugin.build.json --target linux-amd64 --out ../npm-package
npx muon-plugin verify ../npm-package/muon-plugin.json --target linux-amd64
cd ../npm-package
npm pack
```

Installez l’archive tgz dans l’application avec `npm install`, puis remplacez la référence de counter par `"native": { "package": "muon-example-counter" }` pour utiliser le paquet npm précompilé. Vous pouvez empaqueter `vendor_counter` de la même façon. Si tous vos plugins proviennent de paquets précompilés, vous pouvez retirer le SDK des dépendances de développement.

Consultez le [guide](https://github.com/kekyo/muon-ui/blob/main/docs/fr/muon-plugin-sdk.md) pour la distribution des dépendances .so/.dll et des types publics, les droits d’accès et la configuration d’une compilation personnalisée.
