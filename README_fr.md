# muon

Un framework multiplateforme pour créer des applications natives avec les technologies du Web.

![muon](./images/muon-120.png)

[![Project Status: WIP – Initial development is in progress, but there has not yet been a stable, usable release suitable for the public.](https://www.repostatus.org/badges/latest/wip.svg)](https://www.repostatus.org/#wip)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/muon-ui.svg)](https://www.npmjs.com/package/muon-ui)

---

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · Français · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

> Cette traduction automatique de l’[original japonais](./README_ja.md) peut contenir des erreurs. Les corrections par pull request sont les bienvenues.

## Qu’est-ce que muon ?

Avez-vous déjà voulu moderniser une ancienne application native dotée d’une interface graphique ?
Remplacer une application est un chantier complexe qui nous pose depuis longtemps des difficultés.

Les causes sont si diverses qu’aucune méthode ne résout tout d’un coup.
Pourtant, chacun aimerait pouvoir moderniser son application au moindre coût.

muon (/ˈmjuːɒn/) est un framework multiplateforme pour applications graphiques. Il utilise CEF (Chromium Embedded Framework) sous Linux et Windows, et WebView sous Android.
Vous connaissez sans doute déjà des projets comme [Electron](https://www.electronjs.org/).

Dans les grandes lignes, muon appartient à la même famille.
Avec muon, vous développez une application graphique locale comme une application web.

Vous pouvez ainsi créer des applications natives à l’aide de frameworks d’interface parmi les plus éprouvés et les plus répandus sur le Web, comme React ou Vue.

![vscode](./images/vscode.png)

Qu’est-ce qui distingue muon des autres frameworks ?

muon se concentre sur les applications graphiques qui s’exécutent en local.
Sur ordinateur, une liste d’autorisation limite l’accès aux ressources web externes.

Vous vous demandez peut-être à quoi bon utiliser CEF si vous ne pouvez pas consulter librement tous les sites du Web.
À nos yeux, c’est justement cet accès sans restriction qui rend les solutions existantes si complexes et difficiles à utiliser.

> Sous Android, les connexions de WebView sont régies par les autorisations Android et la configuration de sécurité réseau de l’application. [Limites sur Android](./docs/fr/limitation.md#backend-android-webview)

muon propose aussi un système de plugins entièrement asynchrone pour interagir avec des bibliothèques natives.
Seules les fonctions activées dans la configuration sont accessibles. Les capacités inutilisées restent désactivées.

WebGL, WebGPU, WebAssembly, les Web Workers et le stockage local fonctionnent comme dans CEF ou WebView.
Sur ordinateur, vous pouvez ouvrir les DevTools. La prise en charge de CDP (Chrome DevTools Protocol) permet de déboguer l’application dans VS Code ou de la piloter avec Playwright.
Vous pouvez également accéder aux DevTools à distance depuis Chromium ou Chrome en ouvrant `chrome://inspect/`.

Cette approche lève l’un des principaux obstacles à la migration d’applications natives GTK, Qt ou Windows vers le Web. Vous profitez ainsi de l’écosystème web pour créer des interfaces graphiques locales modernes.

muon réduit aussi le nombre d’étapes nécessaires pour créer une première application.
Pour une configuration minimale sur ordinateur, il suffit d’installer un paquet npm et d’ajouter une ligne au fichier de configuration.

Vous pouvez déployer votre application sous Linux, Windows et Android.

![android](./images/get-started-android.png)

> La compilation pour Android reste expérimentale. Nous travaillons à sa finalisation.

Sous Linux, vous pouvez produire un paquet deb, une AppImage ou une archive tar. Sous Windows, vous pouvez générer un programme d’installation avec Nullsoft Scriptable Install System (NSIS) ou une archive ZIP.

### Fonctionnalités

- Sur ordinateur, une liste d’autorisation limite l’accès aux ressources web externes.
- Le paquet npm vous permet de transformer votre projet web en application graphique native sans configuration complexe ni modifications importantes.
- Le rendu repose sur CEF sous Linux et Windows et sur WebView sous Android.
- Le plugin Vite prend en charge le remplacement de modules à chaud (HMR) sur ordinateur. L’aperçu se met à jour en temps réel pendant le développement.
- Vous pouvez créer des paquets pour Linux (deb, AppImage) et Windows (NSIS), ainsi que des versions portables.
- La compilation d’applications Android est disponible à titre expérimental.
- Sur ordinateur, vous pouvez ouvrir les DevTools et déboguer à distance via CDP.
- Une liste d’autorisation permet de limiter les fonctions des plugins accessibles à l’application.
- Un SDK autonome permet de développer des plugins en C/C++ et de les distribuer et les utiliser sous forme de paquets npm précompilés.
- Les plugins intégrés donnent accès aux fichiers locaux. Sur ordinateur, ils permettent aussi d’afficher une boîte de dialogue de sélection de fichiers, de lancer des processus enfants, de déplacer et de redimensionner les fenêtres.

### Prérequis

- Architectures prises en charge
  - Linux: amd64, armhf, arm64
  - Windows: i686, amd64
  - Android: arm64-v8a, x86_64
- Environnement de compilation
  - Node.js 20 ou version ultérieure
  - Vite 5 ou version ultérieure

---

## Démarrage rapide avec muon

Les étapes de cette section s’appliquent à Linux et à Windows.
Pour préparer le SDK et le JDK, configurer Vite, générer et signer un APK, consultez le guide [Compiler et distribuer une application Android](./docs/fr/android.md).

Créons une première application avec muon.
Utilisez un [modèle Vite](https://vite.dev/guide/) pour créer le projet « my-muon-app » comme d’habitude.

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

Nous avons choisi React et TypeScript pour cet exemple. Vous pouvez choisir un autre modèle, à condition d’activer TypeScript.
Installez les dépendances et lancez le serveur de développement.

```bash
cd my-muon-app
npm install
npm run dev
```

Une fois le serveur Vite démarré, cliquez sur le lien affiché pour ouvrir la page dans votre navigateur.

Installez muon dans ce projet.

```bash
npm install -D muon-ui
```

Le paquet npm ne contient pas les binaires de CEF. muon les télécharge depuis le CDN officiel au moment où il en a besoin.

Pour que Vite puisse compiler l’application muon, ajoutez le plugin muon à `vite.config.ts`.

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

Tout est prêt. Lancez muon.

```bash
npm run dev
```

Une fenêtre muon devrait s’ouvrir sur la page du modèle Vite.

![Get started](./images/get-started.png)

Si vous cliquez sur un bouton comme « Explore Vite », une nouvelle fenêtre affiche une page qui risque de vous décevoir.

![Forbidden](./images/forbidden.png)

C’est le signe que le filtre d’accès au réseau de muon fonctionne. La liste d’autorisation bloque l’accès au contenu des autres sites.

Appuyez sur `F12` pour ouvrir les DevTools de muon.

![muon DevTools](./images/devtools.png)

CDP (Chrome DevTools Protocol) est également activé. Vous pouvez piloter l’application avec Playwright ou la déboguer dans VS Code. Le chapitre sur les DevTools fournit plus de détails.

Pour préparer la distribution de votre application muon, exécutez cette commande.

```bash
npx muon pack
```

Les fichiers à distribuer pour Linux et Windows sont générés dans `artifacts/`. Sous Linux, vous pouvez distribuer une AppImage par architecture de processeur. Le guide [muon CLI](./docs/fr/muon-cli-advanced-topics.md#créer-et-exécuter-une-appimage) décrit la procédure et l’environnement requis.

---

## Documentation

Pour en savoir plus sur muon, consultez les guides suivants.

### Guides d’utilisation

- [Premiers pas avec muon](./docs/fr/getting-started.md)
- [Compiler et distribuer une application Android](./docs/fr/android.md)
- [Téléchargement et mise à jour de CEF](./docs/fr/cef-download-and-update.md)
- [muon DevTools](./docs/fr/muon-devtools.md)
- [Configuration des ressources locales](./docs/fr/local-assets.md)
- [Utilisation des plugins muon](./docs/fr/muon-plugins.md)
- [Services en arrière-plan](./docs/fr/services.md)
- [Créer un service de notes avec QuickJS](./docs/fr/quickjs-service-tutorial.md)
- [Serveurs HTTP et WebSocket locaux](./docs/fr/local-server.md)
- [Accès aux réseaux externes](./docs/fr/external-network.md)

### Sujets avancés

- [muon CLI](./docs/fr/muon-cli-advanced-topics.md)
- [Emplacements d’installation des paquets](./docs/fr/package-install-location-advanced-topics.md)
- [Versions de CEF et de son API](./docs/fr/cef-version-and-cef-api-version-advanced-topics.md)
- [Détails de la mise à jour des binaires de CEF](./docs/fr/cef-binary-update-details-advanced-topics.md)
- [Limites de la communication entre fenêtres](./docs/fr/window-communication-limitations-advanced-topics.md)
- [Autorisations des ressources locales](./docs/fr/local-asset-permissions-advanced-topics.md)
- [Empaquetage des ressources locales](./docs/fr/local-asset-packing-advanced-topics.md)
- [Autorisations d’accès par origine](./docs/fr/origin-based-permissions-advanced-topics.md)

### Références

- [Référence de muon.json](./docs/fr/muon-json-reference.md)
- [Référence du plugin muon pour Vite](./docs/fr/muon-vite-plugin-reference.md)
- [Référence des plugins intégrés à muon](./docs/fr/muon-built-in-plugin-reference.md)

### Implémentation de plugins muon

- [Développement de plugins muon](./docs/fr/muon-plugin-develop.md)
- [Développement de plugins externes avec le SDK autonome et distribution via npm](./docs/fr/muon-plugin-sdk.md)

### Autres sujets

- [Compilation de muon-ui à partir des sources](./docs/fr/muon-ui-self-build-advanced-topic.md)
- [Limites](./docs/fr/limitation.md)

---

## Licence

Ce projet est distribué sous licence MIT.
