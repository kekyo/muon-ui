# Référence des plugins intégrés à muon

Dans ce chapitre, afin de rendre l'espace de noms des plugins et les chemins de fonctionnement plus clairs, les API sont représentées sous la forme `window.muon.*`.
C'est également l'arbre d'objets qui sera réellement publié avec `plugin.mode: "simple"`.
Dans le mode `validate` défini, on importe et utilise les fonctions depuis le module virtuel correspondant.

Le backend WebView d'Android ne révèle que certaines parties des API de bureau mentionnées dans ce chapitre. Pour les fonctions disponibles sur Android et les comportements spécifiques à la plateforme, veuillez consulter [Limites du backend Android WebView](./limitation.md#backend-android-webview) et [Guide Android](./android.md#configuration-et-api-de-muon). Les fonctions non révélées ne sont pas remplacées par des no-op.

Par exemple, `window.muon.executor.spawn` permet `muon.executor.spawn` en utilisant `plugin.plugins[].imports` ou Vite `pluginAccess.plugins[].imports`, puis importe `muon:executor` à partir de `spawn`

```ts
import { spawn } from "muon:executor";
```

## Serveurs HTTP et WebSocket sous CEF

`window.muon.server.createServer(options)` crée un serveur loopback qui appartient à la page d’origine de création. L’origine d’import dans le mode validate est `muon:server`, et les autorisations nécessaires sont `muon.server.createServer`. HTTP est géré via la méthode Fetch, tandis que WebSocket est géré via les gestionnaires de connexion. Une authentification par token Bearer peut être spécifiée, et elle peut également être utilisée pour l’exposition des informations via le MCP. Ce service n’est pas compatible avec Android. [Lancement, authentification, durée de vie, coordination avec le MCP](./local-server.md)

## Notifications et fonctionnalités propres à Android

Les notifications locales pour Android, Windows et Linux sont gérées via `muon.notifications`. La barre de système d'Android, les permissions de notification et les canaux, ainsi que l'écran de configuration de l'OS se trouvent sous `muon.android`. La version CEF ne met pas à disposition de `muon.android`.

| L'espace de noms du mode simple | L’origine d’import dans le mode validate | Utilisation |
| --- | --- | --- |
| `window.muon.notifications` | `muon:notifications` | Publication de l'avis, annulation, événements d'opération |
| `window.muon.android.systemBars` | `muon:android.systemBars` | Barres système et zone sûre |
| `window.muon.android.notifications` | `muon:android.notifications` | Autorisations et canaux de notification Android |
| `window.muon.android.settings` | `muon:android.settings` | Fenêtre de configuration de l'OS concernant l'application |

L'API de notification n'est inclus que dans les applications buildées avec `notifications.enabled: true`. Il est également nécessaire d'autoriser les fonctions. Dans le mode validate, par exemple, on spécifie `muon.notifications.post` comme `imports[].allow`. Pour les builds qui désactivent les notifications, veuillez également supprimer l'import de la fonction de notification et la configuration d'autorisation. [Configuration de la build de l'annonce](./muon-json-reference.md#clé-notifications)

### API de notification commune

| Fonction | Valeur de retour | Comportement |
| --- | --- | --- |
| `post(options)` | `Promise<void>` | Spécifiez `id` dans la même application pour publier ou mettre à jour. |
| `cancel(id)` | `Promise<void>` | Annuler la notification spécifiée. Les IDs inexistants seront également acceptés. |
| `getCapabilities()` | `Promise<MuonNotificationCapabilities>` | Obtenir les fonctions correspondantes et les raisons de l'environnement. |
| `getStatus(category?)` | `Promise<MuonNotificationStatus>` | Avoir accès au statut actuel des publications |
| `watchEvents(listener)` | `Promise<MuonNotificationWatcher>` | Sur cette page, vous pouvez enregistrer les nouvelles actions que vous avez effectuées. |
| `getPendingEvents()` | `Promise<readonly MuonNotificationEvent[]>` | Achat des événements non reçus par ordre décroissant. Ne les supprime pas uniquement en les achetant. |
| `acknowledgeEvent(eventId)` | `Promise<void>` | Vérifier l'acceptation des événements traités et les supprimer de la liste non acceptées. |

Les champs obligatoires pour `post()` sont `id`, `title` et `body` de la chaîne de caractères. `category` est un identifiant qui indique l'utilisation ; lorsqu'il est omis, on utilise `notifications.defaultCategory`. Sur Android, il est associé aux canaux déjà enregistrés. Sur CEF, il est possible de spécifier n'importe quelle catégorie d'utilisation, et il n'est pas nécessaire de configurer des canaux spécifiques pour Android.

```ts
import { getCapabilities, post } from "muon:notifications";

const capabilities = await getCapabilities();
await post({
  id: "order-42",
  title: "Order ready",
  body: "Your order is ready to collect.",
  category: "orders",
  data: { orderId: 42 },
  ...(capabilities.actions.state === "supported"
    ? { actions: [{ id: "view", title: "View order" }] }
    : {}),
});
```

Les valeurs maximales pour `id` et `category` sont de 128 unités, pour `title` de 1024 unités, et pour `body` de 4096 unités de code UTF-16. Le `body` peut être vide. On peut passer des valeurs pouvant être représentées en JSON dans `data`. L'étendue maximale est de 16 KiB en UTF-8, avec une profondeur de 64. Les données d'événement lors de l'omission sont `null`. Les fonctions et les références circulaires ne peuvent pas être conservées. `actions` ne peut concerner au maximum 3 éléments. Chaque `id` et `title` représente une chaîne de caractères pouvant aller jusqu’à 128 éléments, et ces chaînes ne doivent pas être vides. L’identifiant de l’opération ne peut pas être répété dans la notification.

`post()` ne demande pas implicitement de permission. Si une invalidation est détectée, si une catégorie non enregistrée est spécifiée sur Android, ou si un bouton d'ajout non compatible est spécifié, le Promise sera rejeté. Le succès indique que la demande d'envoi vers l'OS est terminée, mais cela ne garantit pas l'affichage de bannières ou la visibilité pour les utilisateurs. Les politiques d'annulation et de conservation des notifications de l'OS s'appliquent également. [Autorisations de notification pour Android](https://developer.android.com/develop/ui/views/notifications/notification-permission) [Spécification des notifications Linux](https://specifications.freedesktop.org/notification/latest/)

Les éléments de `getCapabilities()` correspondent à `{ state, reason }`. `state` est l’un des `supported`, `unsupported` ou `unknown`. `reason`, qui n’a pas besoin d’explication, correspond à `null`.

| Élément | Fonction de vérification |
| --- | --- |
| `interaction` | Envoi d'opérations de notification pour les applications en cours d'exécution |
| `launch` | Lancement et gestion des applications terminées |
| `persistence` | Maintien de l'avis après la fin du processus normal |
| `actions` | Bouton d'ajout avec nom |
| `appStatus` | Obtenir la possibilité de publier pour l'ensemble de l'application |
| `categoryStatus` | Récupération des paramètres de système d'exploitation par catégorie d'utilisation |

La prise en charge des fonctionnalités et l'état actuel de la publication sont distincts. `getStatus()` renvoie `app` et `category`, et les `state` relatifs à l'état de la publication sont `enabled`, `disabled`, `unknown`. Lorsque les arguments sont omis, `category` devient `null`. La classification par défaut n'est pas recherchée de manière implicite. Si une classification est spécifiée, cette `id` sera également retournée. Sur Linux, il n'est pas possible d'obtenir des informations sur les états par catégorie ou par ensemble. Sur Windows, les états ne peuvent être obtenus que par catégorie, ce qui peut entraîner un résultat `unknown`. Ne considérez pas `unknown` comme étant autorisé.

### Événements de notification et accusé de réception

L'événement est `{ eventId, id, type, actionId, data }`. Le clic sur l'annonce normale renvoie `type: "activate"` et `actionId: null`, et le bouton ajout renvoie `type: "action"` ainsi que l'ID de l'opération spécifié. L'ID d'opération `"default"` permet également de distinguer les clics normaux. `data` est la valeur au moment de l'opération sur l'article.

Après avoir commencé la souscription, lisez la liste des commandes non reçues et traitez-les en supprimant les doublons avec `eventId`. Même si la callback se termine normalement, la confirmation de réception n'est pas effectuée automatiquement. L'appel à `acknowledgeEvent(eventId)` est effectué après que le traitement de l'app soit terminé. Comme l'app se termine entre le traitement et la confirmation de réception, des commandes peuvent être redéposées. Par conséquent, pour des processus qui ne peuvent pas être exécutés en double, comme la confirmation des commandes, il est également nécessaire d'utiliser le `eventId` sauvegardé pour éviter les doublons.

`watchEvents()` ne rediffuse pas les événements existants, mais ne notifie que les nouvelles actions. Les écouteurs sont appelés dans l'ordre, pour chaque abonnement. Ils peuvent être désactivés via le champ `close()` de la valeur retournée, et également lors de la suppression de la page. Même après désactivation, les notifications et les événements non reçus restent présents. Il peut arriver que le même événement soit envoyé à plusieurs pages, et la confirmation de réception s'applique à l'ensemble de l'application. Les appelants déjà lancés ne sont pas annulés.

Il existe une limite pour le stockage. Les publications non traitées et les événements non reçus ne peuvent occuper au maximum 256 places. Lorsque les places sont pleines, de nouvelles publications sont refusées. Les publications non traitées expirent après 30 jours, et les événements non reçus expirent après 30 jours. Seuls les notifications supprimées par l'OS ou l'utilisateur ne libèrent pas les places. Les identités inutilisées doivent donc être annulées via `cancel()`. La mise à jour de la même identité annule les anciennes publications non traitées, tandis que les événements reçus sont conservés. Il n'est pas possible de créer de nouveaux événements à partir des actions effectuées tardivement sur les postes anciens.

Sur Linux, il peut arriver que des notifications de nouveautés et de mises à jour se superposent temporairement pendant une mise à jour. La publication dans le système d'exploitation et le stockage local ne constituent pas une seule et même opération. Lors de la mise à jour d'un APK Android, le système d'exploitation peut supprimer les notifications existantes. Aucune république automatique n'est effectuée. Pour les mises à jour qui conservent le même ID d'application et les mêmes données, il est possible d'obtenir les événements non reçus qui ont été stockés. L'effacement ou la suppression des données n'est pas inclus dans cette conservation. [Changement de la paire d'Android et suppression des notifications](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

Pour les conditions de démarrage de CEF, ainsi que les procédures de mise à jour et de suppression, veuillez consulter [Enregistrement des notifications à la distribution](./package-install-location-advanced-topics.md#enregistrement-des-notifications-à-la-distribution).

### Barres système et zone sûre sous Android

| Fonction | Valeur de retour | Comportement |
| --- | --- | --- |
| `configure(options)` | `Promise<void>` | Exigences concernant l'affichage des barres haut/bas, la couleur des icônes, et l'agencement du contenu |
| `getState()` | `Promise<MuonAndroidSystemBarsState>` | Avoir accès aux valeurs requises `requested` et aux valeurs rapportées par l'OS `actual` |
| `getInsets()` | `Promise<MuonAndroidSystemBarsInsets>` | Attendre les informations de l'écran initiale, obtenir les marges actuelles |
| `watchInsets(listener)` | `Promise<MuonAndroidInsetsWatcher>` | Abonnez-vous aux changements de marges au début et par la suite. Vous pouvez annuler cet abonnement via `close()`. |

`configure()` est une mise à jour partielle. On spécifie `visible` et `icons: "light" | "dark"` pour `statusBar` et `navigationBar`. Les valeurs omises sont conservées. `contentLayout` correspond à `safe-area` ou `edge-to-edge`. Les éléments non correspondants ou les valeurs incorrectes sont rejetés, et l’ensemble des exigences n’est pas appliqué de manière partielle. Dans les API 24 et 25, il n’est pas possible de spécifier des icônes de couleur foncée pour la barre de navigation.

`requested` est la valeur requise par l'application et ne change pas lors de l'affichage temporaire par le swipe de l'utilisateur. `actual` est la valeur rapportée par les API publiques d'Android. Avant la mise à l'échelle, `visible` et `icons` de chaque barre deviennent `null`. Il s'agit parfois de valeurs rapportées comme « non affiché » plutôt que de mesures de l'affichage sur l'écran. Avant l'API 29, cela inclut également une approximation basée sur les informations Insets d’AndroidX. [WindowInsets.isVisible](https://developer.android.com/reference/android/view/WindowInsets#isVisible(int)) [InsetsController sous Android](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/InsetsController.java)

`browser.enterFullscreen()` fait que les éléments supérieurs et inférieurs ne sont pas affichés, `exitFullscreen()` partage l'état en tant que demande d'affichage des éléments supérieurs et inférieurs. Ces opérations ne modifient ni la couleur des icônes ni leur disposition. La fin de `configure()` est l'application de la demande, et non la fin de l'animation de l'OS.

Insets représente la distance depuis les bords de l’écran. `top`, `right`, `bottom`, `left` sont retournés en pixels CSS. `systemBars` correspond aux barres qui sont affichées, `displayCutout` aux zones défectueuses comme les noirs, `systemGestures` aux zones de réservation pour les gestes, et `ime` correspond au clavier logiciel. `safeArea` est la valeur maximale pour chaque bord de la barre et de la sortie. La zone de clavier et les zones de gestes ne sont pas automatiquement combinées.

Dans `safe-area`, la partie native assure la zone de sécurité, et l'écart supplémentaire de la partie Web `contentSafeArea` devient 0. Dans `edge-to-edge`, la disposition se fait sur la partie Web. Les variables CSS `--muon-safe-area-top`, `--muon-safe-area-right`, `--muon-safe-area-bottom`, `--muon-safe-area-left` correspondent à `contentSafeArea`, et elles sont mises à jour lors de la rotation ou du zoom. Dans la version Android, ne superposez pas la même marge que cette variable avec `env(safe-area-inset-*)` dans le CSS.

```css
.app-controls {
  padding: var(--muon-safe-area-top, 0px)
    var(--muon-safe-area-right, 0px)
    var(--muon-safe-area-bottom, 0px)
    var(--muon-safe-area-left, 0px);
}
```

Pour la configuration de l'emplacement et de la barre lors de l'initialisation, veuillez consulter [Guide Android](./android.md#barres-système-et-zone-sûre).

### Autorisations et canaux de notification Android

| Fonction | Comportement |
| --- | --- |
| `getCapabilities()` | Obtenir la situation de la correspondance de `channels` propre à Android |
| `ensureChannel(options)` | Enregistrer le canal et retourner les paramètres sauvegardés sur l'OS |
| `getChannel(id)` | Récupère la configuration du canal actuel. Si elle n'est pas enregistrée, `null` |

L'autorité de notification est consultée via `muon.permissions.getState("notifications")` et demandée via `muon.permissions.request("notifications")`. Pour les API inférieurs à 33, les deux renvoient `"not-required"`. Il est également possible que les notifications soient désactivées dans les paramètres de l'OS. Pour vérifier si une publication est possible, veuillez consulter `app.state` dans `muon.notifications.getStatus()`. [Autorisations de notification pour Android](https://developer.android.com/develop/ui/views/notifications/notification-permission)

Les canaux peuvent être utilisés à partir de l'API 26. Pour s'inscrire, il faut spécifier `id`, `name`, `importance: "min" | "low" | "default" | "high"`, et `description` peut être omis. Les paramètres d'utilisateur des canaux existants ne sont pas modifiés. La valeur retournée est `{ id, name, description, importance, enabled }`, et l'importance désactivée est `none`. Dans les API 24 et 25, les opérations sur les canaux sont refusées, et les messages ne peuvent être envoyés que pour la catégorie d'utilisation déclarée lors de la build. [Spécifications de canal Android](https://developer.android.com/develop/ui/views/notifications/channels)

### Écrans de paramètres Android

`isAvailable(target)` retourne la possibilité d'utiliser l'écran lui-même. `open(target, options?)` ouvre l'écran depuis l'Activity principale, et retourne `{ requestedTarget, target, fallbackUsed }`. Ce n'est pas une API qui retourne le fait de modifier les paramètres de configuration. Veuillez récupérer les autorisations et l'état à nouveau après la réintégration.

On peut spécifier `"app-details"`, `"notifications"` et `{ type: "notification-channel", channelId }` pour `target`. L'écran des canaux nécessite des ID enregistrés depuis l'API 26. Si il n'y a pas d'écran spécifique aux notifications, le changement vers les informations de l'application n'est effectué que lors de la spécification de `{ fallback: "app-details" }`. Les écrans spécifiques aux notifications de l'API 24 et 25 ne sont pas compatibles. Si l'Activity ne peut être utilisée ou si il n'y a pas de destination de transition, le Promise sera rejeté. [Fenêtre de configuration Android Action](https://developer.android.com/reference/android/provider/Settings)

## Espace de noms muon.services

`window.muon.services` permet de gérer les services enregistrés dans `muon.json`. Dans le mode `validate`, ils sont importés depuis `muon:services`. L’utilisation de ces services nécessite des autorisations comme `muon.services.*`.

| Fonction | Valeur de retour | Description |
| --- | --- | --- |
| `acquire(id)` | `Promise<MuonServiceHandle>` | En attendant le lancement, cette page obtient les références qu'elle possède. |
| `getState(id)` | `Promise<MuonServiceState>` | On obtient les paramètres et l’état d’exécution, sans augmenter le nombre de références. |
| `watchState(id, listener)` | `Promise<MuonServiceWatcher>` | Il surveille l’état sans augmenter le nombre de références. La surveillance se termine à `close()`. |
| `setAutostart(id, enabled)` | `Promise<void>` | Sauvegarder les paramètres des utilisateurs et modifier la référence permanente du serveur. Les références aux autres pages restent inchangées. |

Le manche possède `call(method, args, options?)`, `subscribe(event, listener)`, `release()`. Chaque fois qu'il est obtenu, il devient une référence indépendante, et est également récupéré lors de la suppression de la page. Pour les types de paramètres, la durée de vie de la callback, les événements, et le comportement après OFF, veuillez consulter [guide des services](services.md).

## Espace de noms muon.browser

`window.muon.browser` permet de contrôler la fenêtre de navigateur muon active et l’affichage de la page.

| Fonction | Arguments | Valeur de retour | Description |
| :-------------------- | :------------------ | :-------------- | :--------------------------------------------------------------- |
| `reload()` | Aucun | `Promise<void>` | L'page actuelle est ré-chargée. |
| `hardReload()` | Aucun | `Promise<void>` | Ignorer le solde et réapprendre la page actuelle. |
| `toggleFullscreen()` | Aucun | `Promise<void>` | Changer en mode écran plein. |
| `enterFullscreen()` | Aucun | `Promise<void>` | Mettez en mode écran plein écran. |
| `exitFullscreen()` | Aucun | `Promise<void>` | Arrêtez l'affichage en plein écran. |
| `zoomIn()` | Aucun | `Promise<void>` | Augmentez le niveau de zoom de la page. |
| `zoomOut()` | Aucun | `Promise<void>` | Je réduis le niveau de zoom de la page. |
| `resetZoom()` | Aucun | `Promise<void>` | Rétablit le niveau de zoom de la page au valeur initial. |
| `show()` | Aucun | `Promise<void>` | Affiche la fenêtre actuelle. |
| `hide()` | Aucun | `Promise<void>` | Désactiver la fenêtre actuelle. |
| `focus()` | Aucun | `Promise<void>` | Je focus l'écran actuel. |
| `blur()` | Aucun | `Promise<void>` | Désactive la focale de la fenêtre actuelle. |
| `minimize()` | Aucun | `Promise<void>` | Minimiser la fenêtre actuelle. |
| `maximize()` | Aucun | `Promise<void>` | Maximiser la fenêtre actuelle. |
| `restore()` | Aucun | `Promise<void>` | Rétablit la fenêtre minimisée ou maximisée à son état normal. |
| `getWindowBounds()` | Aucun | `Promise<MuonWindowBounds>` | Obtenir la zone de la fenêtre de niveau supérieur actuelle. |
| `setWindowBounds(bounds)` | `bounds: MuonWindowBounds` | `Promise<void>` | Veuillez demander une modification de la zone de la fenêtre de niveau supérieur actuelle. |
| `setContextMenuItems(items, handler?)` | `items: MuonBrowserContextMenuItem[]`, `handler?: (command) => void` | `Promise<void>` | Veuillez enregistrer l'élément personnalisé à ajouter au menu du contexte natif. |
| `clearContextMenuItems()` | Aucun | `Promise<void>` | Supprimez les éléments du menu de contexte personnalisé déjà enregistrés. |
| `createTray(options, handler?)` | `options: MuonBrowserTrayOptions`, `handler?: (event) => void` | `Promise<string>` | Création d'un élément système de bureau propriétaire du navigateur. |
| `setTrayMenu(id, items, handler?)` | `id: string`, `items: MuonBrowserTrayMenuItem[]`, `handler?: (event) => void` | `Promise<void>` | Remplace le menu des items de la barre de démarrage du système et les gestionnaires d’événements. |
| `setTrayIcon(id, iconPath)` | `id: string`, `iconPath: string` | `Promise<void>` | Remplace les icônes PNG des éléments de la zone de travail système. |
| `setTrayTooltip(id, tooltip)` | `id: string`, `tooltip: string \| null` | `Promise<void>` | Cela permet de configurer ou de désactiver les informations de l'onglet système. |
| `removeTray(id)` | `id: string` | `Promise<void>` | Supprimez l'élément de la zone de travail système. |
| `setTitleBarVisibility(visible)` | `visible: boolean` | `Promise<void>` | Changer l'affichage/non affichage du titre de la fenêtre. |
| `setTitleBarIcon(path)` | `path: string \| null` | `Promise<void>` | Cela permet de configurer ou de désactiver l'icône du barre de titre de la fenêtre actuelle. |
| `close()` | Aucun | `Promise<void>` | Fermer la fenêtre actuelle. |
| `shutdown(exitCode?)` | `exitCode?: number` | `Promise<void>` | Arrêtez l'application dans son intégralité, y compris le service. Si `exitCode` est omis, il s'agit de `0`. |
| `recycle()` | Aucun | `Promise<void>` | Fermer le processus muon. Si l’origine de l’exécution correspondante est disponible, le processus se réenclenche automatiquement. |

- `reload()`, `hardReload()`, `close()`, `shutdown()`, `recycle()` impliquent l'annulation du contexte de la page ou la fin du processus, ce qui peut entraîner la disparition de l'environnement d'exécution côté JavaScript avant que le Promise renvoyé ne puisse être observé.
- `recycle()` se redémarre automatiquement uniquement lorsque l’origine de l’exécution correspond au code de fin de recyclage, comme `muon-launcher` ou `muon run`. `shutdown(88)` est rejeté car il s’agit d’un code de fin de réservation pour le recyclage.
- `close()` Interrompt la boîte de dialogue des fichiers modals que possède la fenêtre cible, puis ferme la fenêtre.
- Les limites de `getWindowBounds()` et `setWindowBounds()` ne se situent pas dans la zone d’affichage du navigateur, mais dans la zone de l’écran de premier niveau, qui comprend également la barre de titres personnalisée muon et le cadre natif.
  Les unités de coordonnées et de taille sont les mêmes que celles des coordonnées d’écran DIP, utilisées dans CEF Views.
  `setWindowBounds()` Dans ce cas, on spécifie des nombres entiers sûrs de la plage des nombres entiers de 32 bits pour `x`, `y`, `width`, `height`. De plus, `width` et `height` doivent être supérieurs ou égaux à 1.
  Dans Wayland, la disposition des fenêtres de niveau supérieur est gérée par le compositor, ce qui peut entraîner l'ignorance ou l'ajustement des exigences de position et de taille.
  Si un contrôle de position strict est nécessaire, veuillez utiliser le backend X11 (par exemple: `--ozone-platform=x11`).
- `setContextMenuItems()` conserve une seule inscription par fenêtre de navigateur, et est remplacée lors d’une nouvelle appelée.
  La navigation principale, la fin de la navigation du navigateur, l'enregistrement est annulé avec `clearContextMenuItems()`.
  Les items courants peuvent être spécifiés comme `id`, `label`, `enabled`, `placement`, `when`, tandis que le séparateur doit être spécifié comme `type: "separator"`.
  `placement` est l’un de `"start"`, `"afterEdit"`, `"end"`. Lorsqu’il est omis, il s’agit de `"end"`.
  On peut spécifier des conditions booléennes `editable`, `selection`, `link`, `image`, `canCopy`, `canPaste` dans `when`.
  `id` ne peut pas utiliser de caractères vides, de caractères de contrôle, ni de caractères commençant par `muon.` ou `standard.`.
- `createTray()` conserve les éléments de la liste par unité de fenêtre de navigateur. Ils sont supprimés lors de la navigation principale, de la fin de l’exécution du navigateur, et de `removeTray()`.
  Les éléments de liste en cours de vie sont au maximum 16 par fenêtre de navigateur, soit un total de 64 éléments pour l'ensemble du processus. Les demandes de création dépassant cette limite sont rejetées avant que les ressources natives ne soient mises à disposition.
  Si on omet `options.id`, le muon génère et retourne une ID unique.
  `id` ne peut pas utiliser de caractères vides, de caractères de contrôle, ni de caractères commençant par `muon.` ou `standard.`.
  Les éléments du menu correspondent aux éléments habituels, `type: "separator"`, `type: "checkbox"`, `type: "radio"`.
- `setTitleBarVisibility()` permet de changer l’affichage ou l’invisibilité du bouton de titre personnalisé muon.
  Dans le bar de titrage natif de Linux X11, vous pouvez définir si les informations relatives à l’affichage/d’affichage des décorations natives doivent être affichées dans le gestionnaire des fenêtres.
  Cette indication dépend de la gestionnaire de fenêtres et peut ne pas être reflétée dans les environnements non compatibles.
- `setTitleBarIcon()` reçoit l’asset path de l’icône, et si `null` est spécifié, l’icône de la barre de titre de la fenêtre actuelle est désactivée.
  Dans `path`, on spécifie un chemin d’asset relativement à `main`, comme `asset://main/` dans `"asset://main/icons/app.png"`, ou un chemin d’asset absolu, comme `"icons/app.png"`.
  Le PNG doit avoir des données encodées de moins de 1 MiB, une largeur et une hauteur de moins de 256 pixels chacune, et un nombre total de pixels de moins de 65 536. Ces restrictions s'appliquent également aux fichiers PNG spécifiés par `createTray()` et `setTrayIcon()`.
  `"muon"` Dans la barre de titre, il est possible de spécifier les formats d’images que le navigateur peut afficher, comme SVG.
  Avec la barre de titre `"native"`, la Promise est rejetée si le format choisi n’est pas PNG.

```js
await window.muon.browser.zoomIn();
await window.muon.browser.resetZoom();
const bounds = await window.muon.browser.getWindowBounds();
await window.muon.browser.setWindowBounds({
  ...bounds,
  width: 960,
  height: 640,
});
await window.muon.browser.setContextMenuItems(
  [
    {
      id: "app.searchSelection",
      label: "Search Selection",
      placement: "afterEdit",
      when: { selection: true },
    },
    { type: "separator", placement: "end" },
  ],
  (command) => {
    console.log(command.id, command.selectionText);
  },
);
const trayId = await window.muon.browser.createTray(
  {
    id: "main",
    icon: "icons/app.png",
    tooltip: "Ready",
    menu: [
      { id: "open", label: "Open" },
      { type: "separator" },
      { id: "quit", label: "Quit" },
    ],
  },
  async (event) => {
    if (event.type === "activate" || event.id === "open") {
      await window.muon.browser.show();
      return;
    }
    if (event.type === "menu" && event.id === "quit") {
      await window.muon.browser.shutdown(0);
    }
  },
);
await window.muon.browser.setTrayTooltip(trayId, "Running");
await window.muon.browser.setTitleBarVisibility(false);
await window.muon.browser.setTitleBarIcon("icons/app.png");
await window.muon.browser.shutdown(0);
await window.muon.browser.recycle();
```

## Espace de noms muon.launcher

`window.muon.launcher` gère les paramètres d’actualisation du catalogue runtime qui seront utilisés lors de l’exécution suivante `muon-launcher`.
Les paramètres sont sauvegardés dans le répertoire `muon-launcher.ini` de la dépendance runtime, et ne affectent pas les services CEF ou Node.js qui sont en cours d'exécution.

| Fonction | Arguments | Valeur de retour | Description |
| :---------------------- | :----------------------------------------------------------------------------- | :------------------------------- | :------------------------------------------------------------------- |
| `getSettings()` | Aucun | `Promise<MuonLauncherSettings>` | Retourne les paramètres du lancer actuellement valides. |
| `setSettings(settings)` | `MuonLauncherSettingsPatch` | `Promise<void>` | Sauvegarde les politiques de version CEF et les intervalles de mise à jour du catalogue de runtime à utiliser lors de la prochaine démarrage. Les éléments pour lesquels `null` a été spécifié suppriment la configuration explicite. |
| `triggerUpdate()` | Aucun | `Promise<void>` | Lors de l'exécution de la prochaine version `muon-launcher`, une tentative d'actualisation du catalogue du CEF et de Node.js concernés sera effectuée. |

```js
await window.muon.launcher.setSettings({
  cefVersionPolicy: "compat-latest",
  catalogRefreshIntervalSeconds: 604800,
});
await window.muon.launcher.triggerUpdate();
```

- `cefVersionPolicy` et `cefExactVersion` sont spécifiques à CEF. La version de Node.js est choisie lors de la compilation à partir des exigences de runtime de Node insérées dans le launcher. Cette API ne dispose pas de paramètres de politique de version pour Node.js.
- `catalogRefreshIntervalSeconds` et `triggerUpdate()` s’appliquent au catalogue concerné pour les préparations de runtime de la prochaine fois. Le catalogue Node.js ne s’applique que lorsque l’application nécessite l’exécution de Node.js.
- Les mises à jour du catalogue et les remplacements de runtime ne se déroulent pas pendant l'exécution. Le CEF actuel et tous les services Node.js continuent de fonctionner normalement, et les modifications seront répercutées lors de la prochaine démarrage de la launcher.

## Espace de noms muon.environments

`window.muon.environments` gère les informations d'environnement du processus muon, ainsi que les paramètres permettant d’afficher l’interface utilisateur au début de la session de l’utilisateur. L’exécution automatique des services est gérée séparément par `muon.services.setAutostart()`. Si l’une des services est activée pour une exécution automatique, l’affichage automatique de l’interface utilisateur peut être désactivé, mais l’enregistrement de l’exploitation du système opère toujours.

| Fonction | Arguments | Valeur de retour | Description |
| :---------------------- | :----------------- | :-------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `getVariables()` | Aucun | `Promise<Record<string, string>>` | Récupère les variables de dépendance du processus actuelles. |
| `getConfigValues()` | Aucun | `Promise<Record<string, string>>` | Récupère la valeur effective de l'application de niveau supérieur `config`. |
| `getCommandLine()` | Aucun | `Promise<string[]>` | Retourne la ligne de commande enregistrée lors de l’exécution de muon. Si elle est disponible, inclut également `argv[0]`. |
| `getProcessId()` | Aucun | `Promise<number>` | Récupère l'ID de processus native muon. |
| `getRuntimeInfo()` | Aucun | `Promise<MuonRuntimeInfo>` | Répond à l'information de runtime adaptée à l'arrière actuel. |
| `getAutostart()` | Aucun | `Promise<boolean \| undefined>` | Retourne la configuration permettant l’affichage automatique de l’interface utilisateur au début de la session utilisateur. En cas de détermination impossible, la valeur est `undefined`. |
| `setAutostart(enabled)` | `enabled: boolean` | `Promise<void>` | Activer ou désactiver l'affichage automatique de l'interface utilisateur. Les paramètres d'activation automatique des services ne sont pas modifiés. |

- `getRuntimeInfo()` renvoie un type qui se divise en `backend`.
  Dans le cas `backend === "cef"`, on retourne les informations de build de muon-core traditionnelles, les informations de référence CEF, ainsi que les informations CEF en cours d'exécution. `muonCore` contient `version`, `gitCommitHash`, `buildDate`, `gitCommitDate`, et la date est présentée sous la forme ISO 8601.
  Dans le cas de `backend === "android-webview"`, la version du système d'exploitation Android/le niveau d'API, l'ABI, l'ID/application/version, et le paquet/version du fournisseur WebView sont renvoyés. Il n'existe pas de champ spécifique à CEF.
- Les fonctions environment publiées dans le backend de WebView d'Android sont `getVariables()`, `getConfigValues()`, `getProcessId()`, `getRuntimeInfo()`. `getCommandLine()`, `getAutostart()`, `setAutostart()` ne sont pas publiées.
- L'Android peut régenrer les processus d'application. Par conséquent, ne utilisez pas les ID de processus ou les informations de runtime comme ID d'installation ou ID de session permanent.
- `getAutostart()` et `setAutostart()` utilisent un backend de plateforme adapté au source de lancement lors de l’exécution.
  Dans les postes de travail POSIX, on utilise XDG Autostart ; sur Windows, on utilise l’entrée de registre Run du utilisateur actuel.

Sous Windows, la commande de démarrage automatique, guillemets compris, est limitée à 260 unités de code UTF-16. Windows utilise UTF-16 pour représenter les chaînes. La plupart des caractères japonais comptent pour une unité et de nombreux émojis pour deux. Au-delà de la limite, `setAutostart(true)` est rejeté avec `Windows Run command is too long` et la commande n’est pas enregistrée. [Limites de la clé de registre Run](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys)

```js
const variables = await window.muon.environments.getVariables();
const config = await window.muon.environments.getConfigValues();
const processId = await window.muon.environments.getProcessId();
const runtimeInfo = await window.muon.environments.getRuntimeInfo();

if (runtimeInfo.backend === "android-webview") {
  console.log(runtimeInfo.apiLevel, runtimeInfo.webViewVersion);
} else {
  const commandLine = await window.muon.environments.getCommandLine();
  const autostart = await window.muon.environments.getAutostart();
  console.log(runtimeInfo.muonCore.version, runtimeInfo.cefRuntime.version);
  console.log(commandLine);
  if (autostart !== true) {
    await window.muon.environments.setAutostart(true);
  }
}
```

Dans le mode `validate`, permettre `muon.environments.getConfigValues` à l'élément import, et utiliser le `muon:environments` module virtuel.

```ts
import { getConfigValues } from "muon:environments";

const config = await getConfigValues();
const baseUrl = config.apiBaseUrl;
```

## Espace de noms muon.executor

`window.muon.executor` regroupe les fonctions qui exécutent les fonctionnalités externes liées au muon.
Par exemple, on peut lancer un sous-processeur ou appeler une fonction spécifiée dans la bibliothèque dynamique.

Ces fonctionnalités sont très puissantes, et ne bénéficient pas de protection par les interfaces de sécurité de muon ou du CEF.
Il est possible d'exécuter les fichiers exécutables de n'importe quel chemin, ainsi que le code natif de n'importe quelle bibliothèque dynamique, sans aucune restriction.

Il est nécessaire de faire attention lors de leur utilisation. Si ces fonctionnalités ne sont pas nécessaires, veuillez ne pas les inclure dans la liste blanche correspondant à `muon.json`.

| Fonction | Arguments | Valeur de retour | Description |
| :------------------ | :---------------------------------- | :----------------------------- | :----------------------------------------- |
| `spawn(options)` | `options: MuonExecutorSpawnOptions` | `Promise<MuonExecutorProcess>` | Lancez le sous-processeur et retournez le contrôleur. |
| `loadLibrary(path)` | `path: string` | `Promise<MuonAdhocLibrary>` | Lire `.so` / `.dll`, et retourner le contrôleur pour FFI temporaire. |

### Exécution de processus enfants

`MuonExecutorSpawnOptions`:

| Propriété | Type | Description |
| :--------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `command` | `string` | Chemin du fichier exécutable, ou nom du fichier exécutable résolu à partir de `PATH`. Obligatoire. Les chaînes de caractères vides ou les caractères NUL ne sont pas autorisés. |
| `args` | `readonly string[]` | Ces sont des arguments de ligne de commande. L'interprétation de shell n'est pas effectuée, et chaque élément est transmis directement au sous-processeur. |
| `cwd` | `string` | C'est le répertoire de travail du processus fils. |
| `env` | `Record<string, string>` | C'est la valeur qui supplante les variables d'environnement. Elle est fusionnée avec l'environnement du processus actuel. Les chaînes de caractères vides, `=` et les caractères NUL ne peuvent être inclus. |
| `daemon` | `boolean` | Spécifie si le programme doit se lancer en tant que démon. Si cela est omis, la valeur est `false`. |
| `onStdout` | `(chunk: Uint8Array) => void` | Lire les blocs de sortie standard un par un. Si cette option est spécifiée, `stdout` n'est pas inclus dans le résultat de `wait()`. |
| `onStderr` | `(chunk: Uint8Array) => void` | Les blocs d’erreur standard sont reçus séquentiellement. Si cette option est spécifiée, `stderr` n'est pas inclus dans le résultat de `wait()`. |

`MuonExecutorProcess`:

| Propriété ou fonction | Type | Description |
| :------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------------- |
| `processId` | `number` | C'est l'ID du processus enfant qui s'est lancé. |
| `writeStdin(data)` | `(data: string \| BufferSource) => Promise<void>` | Les données sont écrites une par une dans la sortie standard. Les chaînes de caractères sont encodées en UTF-8, et sont traitées dans l’ordre de leur appel. |
| `closeStdin()` | `() => Promise<void>` | Après avoir traité les écritures inachevées, fermez l'entrée standard. |
| `wait()` | `() => Promise<MuonExecutorSpawnResult>` | Attendons la fin du processus de route. Reutilisons le même Promise. |
| `kill()` | `() => Promise<void>` | Cela demande la fin de tout le arbre de processus géré par le pilote en cours de connexion. |
| `release()` | `() => Promise<void>` | Libère le contrôle natif. La manière de gérer le processus varie selon `daemon`. |

`MuonExecutorSpawnResult`:

| Propriété | Type | Description |
| :---------- | :----------- | :------------------------------------------------------------------- |
| `processId` | `number` | C'est l'ID du processus enfant qui s'est lancé. |
| `exitCode` | `number` | Code de sortie du processus enfant. La promesse est résolue même si ce code est différent de zéro. |
| `stdout` | `Uint8Array` | C'est la série de bits collectée en tant qu'entrée standard lorsque `onStdout` n'est pas spécifié. |
| `stderr` | `Uint8Array` | C'est une série d’octets collectée en tant qu'erreur standard lorsque `onStderr` n'est pas spécifié. |

Dans le cas de `daemon: false`, le muon possède le arbre de processus qui s'est lancé.
Lors de la fin naturelle du processus de route, `release()`, de la libération du contexte, ou de la fin de muon, le arbre de processus restant est terminé.

Dans le cas de `daemon: true`, `release()`, la libération du contexte, ou lors de la fin de l'exécution de muon, aucun signal n'est envoyé, et le arbre de processus en cours est détaché.
`wait()` est résolu en fonction de la fin du processus racine, quel que soit le mode utilisé, et libère automatiquement les touches.
Par conséquent, dans `daemon: true`, les processus descendants restants sont détachés même après la fin du processus racine.
Cependant, pendant que le manche est connecté, `kill()` met fin à l'ensemble de la arborescence de processus, quel que soit le mode.

Lors de la libération du manche, les sorties et les backends standard côté muon sont également fermés.
Les processus détachés peuvent signaler un échec de l'écriture dans l'EOF de l'entrée standard, ou dans la sortie standard et l'erreur standard.
Il est impossible de se reconnecter au processus de libération.

Sur Linux, lors de l'exécution, le groupe de processus créé au moment de l'exécution est traité comme un arbre de processus.
Le processus lui-même est hors de la portée de la gestion si il quitte ce groupe.
Dans Windows, les processus appartenant à un Job Object sont gérés.

Dans Windows, on peut spécifier une longue route d'archive dans `command`. Veuillez séparer les arguments dans `args`. Dans le cas de simples noms de commande, ils sont recherchés comme d'habitude. Pour `cwd`, veuillez spécifier un répertoire de travail qui ne contient que 260 unités de code UTF-16 après la résolution. L'ensemble des arguments que le sous-processeur lui-même reçoit et les fichiers qu'il gère sont limités par les spécifications du programme. [Lancement des processus Windows et répertoire de travail](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory)

```js
const child = await window.muon.executor.spawn({
  command: "node",
  args: ["script.js"],
  onStdout: (chunk) => console.log(new TextDecoder().decode(chunk)),
});

await child.writeStdin("input text");
await child.closeStdin();

const result = await child.wait();
console.log(result.exitCode);
```

Par exemple, si l'on souhaite continuer le processus même après la fin de muon, on spécifie `daemon: true`

```js
const service = await window.muon.executor.spawn({
  command: "node",
  args: ["service.js"],
  daemon: true,
});

await service.release();
```

### Chargement de bibliothèques dynamiques et appel de fonctions

`loadLibrary()` charge la bibliothèque dynamique spécifiée et permet d’appeler les points d’entrée présents dans cette bibliothèque.

En utilisant le manche reçu (`MuonAdhocLibrary`), il est possible de déterminer l'entrée de fonction dans la bibliothèque et d'obtenir l'objet de fonction JavaScript.
À travers cet objet de fonction, on peut appeler les fonctionnalités de la bibliothèque dynamique.

`MuonAdhocLibrary`:

| Fonction | Type | Description |
| :-------------------------------- | :----------------------------------------------------------- | :---------------------------------------------------------------- |
| `getFunction(name, signature)` | `<T>(name: string, signature: MuonAdhocSignature) => Promise<T>` | Résout le symbole native et retourne une fonction proxy JavaScript asynchrone. |
| `release()` | `() => Promise<void>` | Refuse les appels nouveaux et libère la bibliothèque après l'achèvement des appels en cours. |

Il est nécessaire de spécifier, à l'aide du paramètre `getFunction()`, quel type de signature (types des arguments et de la valeur retournée) la fonction de l'entrée cible supporte.
Par conséquent, il est impossible d'appeler les points d'entrée des signaux inconnus.

`MuonAdhocSignature` correspond à `{ argTypes, returnType }`. Pour les constantes de type, on peut spécifier les valeurs `voidType`, `boolType`, `int8Type`, `uint8Type`, `int16Type`, `uint16Type`, `int32Type`, `uint32Type`, `int64Type`, `uint64Type`, `float32Type`, `float64Type`, `stringType`, `pointerType`, `bufferViewType`, `usizeType`.
Les nombres entiers de 64 bits et `usize` sont transmis en tant que chaînes décimales dans JSON. Les arguments côté JavaScript peuvent contenir `number`, `bigint`, `string`.

L'exemple suivant montre comment appeler `malloc` et `free` à l'intérieur de `libc.so`

```ts
import {
  loadLibrary,
  pointerType,
  usizeType,
  voidType,
} from "muon:executor";

type MallocType = (size: MuonAdhocIntegerValue) => Promise<MuonNativePointer>;
type FreeType = (p: MuonNativePointer) => Promise<void>;

// Lire libc.so
const library = await loadLibrary("libc.so");
try {
  // Obtenir un objet de fonction pour malloc
  const malloc = await library.getFunction<MallocType>("malloc", {
    argTypes: [usizeType],
    returnType: pointerType,
  });

  // Obtenir un objet de fonction pour free
  const free = await library.getFunction<FreeType>("free", {
    argTypes: [pointerType],
    returnType: voidType,
  });

  // Appeler
  const p = await malloc(123n);
  await free(p);
} finally {
  await library.release();
}
```

- Toutes les fonctions d'entrée-sortie prennent en compte la signature générale de la valeur retournée, c'est-à-dire la valeur retournée de manière synchrone.
  Cependant, du côté JavaScript, l'objet de fonction retourné par `getFunction()` renverra toujours `Promise<T>`.
  En d'autres termes, l'fonction d'entrée est appelée de manière simultanée à l'intérieur, mais du côté JavaScript, il est nécessaire de s'attendre à ce que `Promise<T>` soit terminé avec `await`.
- L'appel de la fonction d'entrée est exécuté dans un thread de travail temporaire, donc même si la fonction bloque l'appel pendant une longue période, cela ne nuira pas au fonctionnement de muon.
  Cependant, si les bibliothèques chargées avec `loadLibrary()` sont libérées avec `release()`, il est nécessaire que toutes ces appels de fonctions avec `Promise` soient achevés. Si cela n'est pas le cas, `release()` sera mis en attente.

> Note : Cette fonction est conçue pour une utilisation très simple et temporaire.
> Par exemple, les pointeurs sur les valeurs retournées ou les arguments sont traités comme étant de type `MuonNativePointer`, et muon ne gère pas l’autorité.
> De plus, dans la définition des métadonnées de type traitées par `getFunction()`, il n'est pas possible de définir des structures ayant n'importe quelle structure.
> Lorsque vous traitez des propriétés de callback complexes, des instances ayant une durée de vie longue ou nécessitant une gestion stricte, ou lorsque l'échange de données par des structures est nécessaire, envisagez de l'implémenter comme un plugin muon standard.

## Espace de noms muon.fs

`window.muon.fs` gère le système de fichiers local.
Les `path`, `source`, `destination`, `target` de chaque fonction représentent les chaînes de caractères qui indiquent la position du fichier.
De nombreuses fonctions peuvent spécifier `{ signal?: AbortSignal }` comme dernier argument.
Si une signal déjà aborted est transmis, elle est immédiatement rejetée. Si l’opération est aborted pendant le traitement, une demande d’annulation de l’opération native est faite dans la mesure du possible.

Dans un environnement Linux, afin d'utiliser GIO/GVfs, on peut spécifier un chemin local ou un URI comme argument de fichier pour la fonction `muon.fs` normale.
Dans la boîte de dialogue des fichiers GTK, lorsque `gtk.localOnly: false` est le cas et que l'URI sur GVfs est retourné comme résultat de sélection, il est également possible de passer cet URI à la fonction normale `muon.fs`.
Dans les environnements autres que Linux, la fonction `muon.fs` normale gère des chemins dans le système de fichiers local.
La mise en œuvre actuelle du backend WebView d'Android ne gère que le chemin du système de fichiers réel autorisé par le système d'exploitation Android. L’URI `content://` est actuellement rejeté ; la méthode de désignation directe est une tâche à effectuer ultérieurement. `muon.fs.dialogs` ne sera pas publié sur Android tant que la fonctionnalité permettant de gérer ce URI n’est pas implémentée.

Dans Windows, on peut normalement lire et écrire des chemin longs, les utiliser pour la liste, la copie, le déplacement, l'effacement, la surveillance, etc. Il n'est pas nécessaire de modifier les opérations de gestion ou les paramètres du système d'exploitation pour les chemin longs. Les chemin relatifs sont résolus à partir des répertoires de référence existants. Le cible relatif `symlink()` est stocké dans le lien sous forme relative.

`realpath()` renvoie le chemin absolu normal lorsque l'objet correspondant peut être représenté. Il conserve les préfixes nécessaires pour représenter correctement les noms comme `\\?\` explicités dans l'entrée, ou les espaces finales, les points de suspension, etc. Le cible relatif renvoyé par `readlink()` reste également relatif. Veuillez ne supprimer pas manuellement les préfixes avant de passer le chemin renvoyé à la prochaine opération `muon.fs`. Veuillez également traiter les noms renvoyés par `readdir()` sans supprimer les caractères. [Contraintes de configuration de Windows et longueur des chemins](./limitation.md#chemins-longs-sous-windows)

| Fonction | Arguments | Valeur de retour | Description |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readFile(path, options?)` | `path: string`, `options?: { position?: number, length?: number, signal?: AbortSignal }` | `Promise<ArrayBuffer>` | Lire le fichier binaire. `position` est la position du début de lecture, `length` est le nombre de bits de lecture requis. Les deux doivent être des entiers sains non négatifs. |
| `writeFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { position?: number, signal?: AbortSignal }` | `Promise<void>` | On enregistre les données binaires. Lorsque `position` est omis, l'ensemble du fichier est remplacé ; lorsqu'il est spécifié, le contenu est écrit à cette position en octets. |
| `readTextFile(path, encoding, options?)` | `path: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<string>` | Lire le fichier de texte UTF-8. Le fichier doit être un UTF-8 valide qui ne contient pas de caractères NUL, et le nombre de bytes raw doit être inférieur à la limite de configuration. |
| `writeTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Remplacez tout le fichier en texte UTF-8. |
| `stat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | Récupérer les métadonnées en suivant les liens symboliques. Si le chemin n’existe pas, une réjection est effectuée. |
| `lstat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | Répond à les métadonnées sans suivre les liens symboliques. |
| `exists(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<boolean>` | Si la passe existe et est valide, on retourne `true`. En cas d'erreur de système de fichiers lors de l'inspection, on retourne `false`. |
| `access(path, options?)` | `path: string`, `options?: { mode?: readonly ("read" \| "write" \| "execute")[], signal?: AbortSignal }` | `Promise<boolean>` | Retourne `true` si un chemin existe et si toutes les modes d'accès spécifiées sont autorisées. Si `mode` est omis, seule la vérification de l'existence est effectuée. |
| `readdir(path, options?)` | `path: string`, `options?: { withFileTypes?: false, signal?: AbortSignal }` | `Promise<string[]>` | Retourne le nom de l'entrée du répertoire. |
| `readdir(path, options)` | `path: string`, `options: { withFileTypes: true, signal?: AbortSignal }` | `Promise<MuonFsDirent[]>` | Retourne le nom de l'entrée du répertoire et les métadonnées. |
| `mkdir(path, options?)` | `path: string`, `options?: { recursive?: boolean, signal?: AbortSignal }` | `Promise<void>` | Création du répertoire. `recursive` Si cela est omis, c'est `false`. |
| `rm(path, options?)` | `path: string`, `options?: { recursive?: boolean, force?: boolean, signal?: AbortSignal }` | `Promise<void>` | Supprime un fichier ou un répertoire. La suppression du arbre de répertoires nécessite `recursive: true`. `force: true` empêche l’erreur de manque de chemin. |
| `unlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Supprime le fichier ou le lien symbolique. Pour les dossiers, il est rejeté. |
| `rmdir(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Supprimez le répertoire vide. |
| `rename(oldPath, newPath, options?)` | `oldPath: string`, `newPath: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Renommer ou déplacer la passe. |
| `copyFile(source, destination, options?)` | `source: string`, `destination: string`, `options?: { overwrite?: boolean, signal?: AbortSignal }` | `Promise<void>` | Copiez normalement le fichier. `overwrite` Si cela est omis, il s’agit de `true`. |
| `appendFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Ajoutez les données binaires à la fin du fichier. Si le fichier n’existe pas, créez-le. |
| `appendTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Ajoutez le texte UTF-8 à la fin du fichier. Si le fichier n'existe pas, créez-le. |
| `truncate(path, length?, options?)` | `path: string`, `length?: number`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Réduire ou étendre le fichier à la longueur spécifiée en octets. `length` est un entier safe non négatif. Si cela est omis, c'est `0`. |
| `truncate(path, options)` | `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | `options` est passé en deuxième argument, et le fichier est réduit à 0 octets. |
| `realpath(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | Retourne une passe absolue normalisée. Si la passe ou un composant n’existe pas, une réjection est effectuée. |
| `readlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | Retourne la destination de la liaison symbolique. |
| `symlink(target, path, type?, options?)` | `target: string`, `path: string`, `type?: "file" \| "dir" \| "junction"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Création de liens symboliques. `type` Si cela est omis, c'est `"file"`. `"dir"` et `"junction"` créent des liens de répertoire. |
| `symlink(target, path, options)` | `target: string`, `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | Passer `options` en troisième argument, afin de créer un lien vers le fichier. |
| `watch(path, listener, options?)` | `path: string`, `listener: (event: MuonFsWatchEvent) => void \| Promise<void>`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsWatcher>` | Le chemin spécifié, et pour les répertoires, il surveille les éléments directement sous le répertoire et retourne un watcher. |

- La couche native limite la lecture pour chaque appel de `readFile()`. La limite par défaut est de 64 MiB (`67108864` octets).
  Si `length` dépasse la limite, `Promise` sera rejeté avant l'accès au fichier.
- Si `length` est omis, tous les bytes allant de `position` jusqu'à la fin du fichier doivent être inclus dans la plage limite. Il n'est pas fait de manière implicite de réduction jusqu'à cette limite.
  Si `length` se trouve dans la limite maximale et que `position` se trouve après la fin du fichier, alors on retourne un `ArrayBuffer` vide. Dans le cas de `length: 0`, on ne peut pas accéder au fichier non plus, donc on retourne un `ArrayBuffer` vide.
- Pour `readTextFile()`, la couche native limite séparément le nombre d’octets bruts lus à chaque appel. La limite par défaut est de 64 MiB (`67108864` octets).
  Les sources qui dépassent la limite supérieure peuvent être acceptées, mais celles qui dépassent cette limite ne seront pas compressées. Avant la vérification UTF-8/NUL ou la transformation en chaîne de caractères, `Promise` sera rejeté.

L'upper limit peut être modifié via la configuration des plugins intégrés de `muon.json`. La signature de l'API JavaScript ne change pas.

```json
{
  "plugin": {
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        }
      }
    ]
  }
}
```

`fs.readFile.maxBytes` et `fs.readTextFile.maxBytes` sont des chaînes représentant des entiers décimaux non signés en octets. Les chaînes vides, signes, espaces, séparateurs décimaux, notations exponentielles et suffixes d’unité sont interdits. Chaque valeur doit être dans la plage `uint64_t`. Les zéros initiaux et `"0"` sont acceptés.
Lorsque `fs.readFile.maxBytes` est égal à `"0"`, seule la chaîne vide réussit. Lorsque `fs.readTextFile.maxBytes` est égal à `"0"`, seule la source vide réussit. Les valeurs incorrectes ne sont pas redirigées vers la valeur par défaut, ce qui entraîne l'échec de la mise à jour des plugins intégrés.
Les deux limites sont indépendantes et s'appliquent respectivement uniquement aux fonctions correspondantes. Aucune n'est la somme de plusieurs opérations de quota.

`MuonFsStats`:

| Propriété ou méthode | Type | Description |
| :------------------ | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| `type` | `"file" \| "directory" \| "symlink" \| "blockDevice" \| "characterDevice" \| "fifo" \| "socket" \| "other"` | Catégorie de poste. |
| `size` | `number` | C'est la taille en octets du fichier normal. Pour les autres cas, c'est `0`. |
| `mtimeMs` | `number` | C'est l'heure de mise à jour finale. Il est exprimé en millisecondes de l'époque Unix. |
| `readonly` | `boolean` | C'est `true` lorsque aucun bit d'autorisation d'enregistrement n'a été défini. |
| `isFile()` | `() => boolean` | `type === "file"` renvoie `true` dans ce cas. |
| `isDirectory()` | `() => boolean` | `type === "directory"` renvoie `true` dans ce cas. |
| `isSymbolicLink()` | `() => boolean` | `type === "symlink"` renvoie `true` dans ce cas. |

- `MuonFsDirent` est un type qui contient `name: string` ajouté à `MuonFsStats`.
- `name` est le nom d'élément relatif provenant du répertoire lu.

`MuonFsWatchEvent`:

| Propriété | Type | Description |
| :---------- | :-------------------------------- | :----------------------------------------------------------------- |
| `eventType` | `"rename" \| "change" \| "error"` | C'est le type de notification. La création et la suppression sont notifiées comme `"rename"`. |
| `filename` | `string \| null` | C'est le nom de l'entrée modifié. Pour une modification de l'objet lui-même, c'est `null`. |
| `message` | `string` | C'est le message d'erreur pour le cas `eventType === "error"`. |

- La version Android attend que des notifications de modification arrivent depuis le système d'exploitation. Même si les objets surveillés sont remplacés ou supprimés, la surveillance continue. Si trop de notifications non traitées s'accumulent dans le système d'exploitation, une notification indique la différence entre l’état au dernier contrôle et l’état actuel. Si la surveillance ne peut continuer, une notification `error` est envoyée pour mettre fin à la surveillance. [notifications et restrictions de notify](https://man7.org/linux/man-pages/man7/inotify.7.html)
- La version de bureau vérifie régulièrement l'état des parcours et vous informe des différences par rapport à la dernière fois.
- `MuonFsWatcher` possède `close(): Promise<void>`.
- `close()` peut être appelé plusieurs fois sans problème.
- Si `listener` de `watch()` génère une exception ou rejette un résultat `Promise`, l'erreur est ignorée.
  Si la création du watcher échoue avant d’être terminée, `watch()` sera rejeté. Si l’échec se produit après la création, le watcher sera fermé.
- Vous pouvez maintenir jusqu’à 16 observateurs du système de fichiers à la fois par contexte d’exécution JavaScript sur ordinateur ou par WebView sous Android.
  Si le débit dépasse la limite maximale dans la version de bureau, `watch()` sera rejeté par `"Filesystem watcher limit exceeded"` avant le début de la première capture d'image.

```js
await window.muon.fs.writeTextFile("/tmp/muon-note.txt", "hello\n", "utf8");
const text = await window.muon.fs.readTextFile("/tmp/muon-note.txt", "utf8");

const entries = await window.muon.fs.readdir("/tmp", { withFileTypes: true });
for (const entry of entries) {
  console.log(entry.name, entry.isDirectory() ? "dir" : entry.type);
}

const watcher = await window.muon.fs.watch("/tmp/muon-note.txt", (event) => {
  console.log(event.eventType, event.filename);
});
await watcher.close();
```

## Espace de noms muon.fs.dialogs

`window.muon.fs.dialogs` affiche la boîte de dialogue des fichiers natifs.
La fonction de cet espace de noms ne crée ni modifie de fichiers ou de dossiers, mais ne retourne que les chemins ou URI choisis par l'utilisateur.

Le résultat de sélection de Windows peut prendre une courte autre nom sous forme 8.3 ou un chemin avec `\\?\`, selon le shell du système d'exploitation. La notation des caractères ne correspond pas nécessairement à celle de la boîte de réception spécifiée. Veuillez transmettre le chemin reçu directement à `muon.fs`. La gestion des longs chemin de la lecture/écriture de fichiers et du shell est une contrainte distincte. [Explication concernant le shell de Microsoft](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

| Fonction | Arguments | Valeur de retour | Description |
| :---------------------------- | :---------------------------------- | :------------------------ | :---------------------------------------------------------------------------- |
| `selectFile(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | Un dialogue sera affiché pour choisir un fichier. Pour annuler, sélectionnez `null`. |
| `selectFiles(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | Un dialogue s'affiche pour sélectionner plusieurs fichiers. En cas de suppression, il s'agit d'une table vide. |
| `selectDirectory(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | Un dialogue sera affiché pour choisir un répertoire. Pour annuler, sélectionnez `null`. |
| `selectDirectories(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | Un dialogue s'affiche pour sélectionner plusieurs dossiers. En cas de suppression, il s'agit d'un tableau vide. |
| `selectSaveFile(options?)` | `options?: MuonFsSaveDialogOptions` | `Promise<string \| null>` | Un dialogue s'affiche pour choisir le lieu de sauvegarde. Pour annuler, sélectionnez `null`. |

Options communes

| Propriété | Type | Description |
| :------------ | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal` | `AbortSignal` | Signal qui interrompt l'opération de dialogue. |
| `title` | `string` | C’est le titre du dialogue. |
| `defaultPath` | `string` | C'est le chemin de représentation initial ou l'URI. Dans GTK, le URI GVfs est également accepté dans le cas de `gtk.localOnly: false`. |
| `buttonLabel` | `string` | L'étiquette du bouton de décision. |
| `modal` | `boolean` | Cela détermine si la vue de la fenêtre d'appel est désactivée pendant que le dialogue est affiché. Si cela est omis, la valeur est `true`. Dans le cas de `true`, le dialogue est annulé lorsque la fenêtre concernée se ferme. |
| `showHidden` | `boolean` | Si Backend est disponible, les fichiers cachés seront affichés. |
| `filters` | `readonly { name: string, extensions: readonly string[] }[]` | C'est un filtre de type de fichier. `extensions` peut être spécifié comme `"png"`, `".png"`, `"*.png"`, `"*"`. Chaque filtre nécessite un `name` non vide et au moins un extension. |
| `gtk` | `MuonFsGtkDialogOptions` | C'est une option propre à GTK. |
| `win32` | `MuonFsWin32DialogOptions` | C'est une option propre à Win32. |

`MuonFsSaveDialogOptions` Par conséquent, en plus des options communes, vous pouvez spécifier ce qui suit.

| Propriété | Type | Description |
| :----------------- | :-------- | :------------------------------------------------------------- |
| `defaultName` | `string` | C'est le nom du fichier initial que l'on affiche dans la boîte de dialogue de sauvegarde. |
| `confirmOverwrite` | `boolean` | Veuillez vérifier avant de remplacer les fichiers existants. Si cela est omis, il s'agit de `true`. |

Options propres au GTK

| Propriété | Type | Description |
| :-------------- | :------------------ | :--------------------------------------------------------------------------------------------------- |
| `localOnly` | `boolean` | Se limite uniquement aux fichiers locaux. Lorsqu'il est omis, il s'agit de `false`, et l'URI peut être retourné depuis la localisation GVfs. |
| `createFolders` | `boolean` | Dans la boîte de dialogue de sélection de dossier et de sauvegarde correspondante, la création de dossier est autorisée. |
| `mimeTypes` | `readonly string[]` | C'est une filtre de type MIME supplémentaire. Chaque élément est une chaîne de caractères non vide. |

Options propres à Win32

| Propriété | Type | Description |
| :------------------- | :-------- | :--------------------------------------------------------------------- |
| `forceFilesystem` | `boolean` | Permettre de sélectionner uniquement les éléments shell qui sont basés sur un système de fichiers. |
| `noDereferenceLinks` | `boolean` | Il renvoie non pas les références aux raccourcis ou aux liens, mais les éléments liés eux-mêmes. |
| `dontAddToRecent` | `boolean` | Ne vous ajoutez pas l'endroit sélectionné aux documents que vous avez utilisés récemment. |
| `noValidate` | `boolean` | Permet d'entrer des cheminnes qui ne passent pas la vérification de shell normale. |
| `strictFileTypes` | `boolean` | Limite le nom du fichier entré aux types de fichiers définis. |
| `pathMustExist` | `boolean` | Il est nécessaire qu'il existe un chemin de sélection. |
| `fileMustExist` | `boolean` | Veuillez indiquer que les fichiers sélectionnés existent. |

```js
const path = await window.muon.fs.dialogs.selectFile({
  title: "Open image",
  filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg"] }],
});

if (path !== null) {
  const image = await window.muon.fs.readFile(path);
  console.log(image.byteLength);
}
```
