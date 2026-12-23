# Services en arrière-plan

Le service muon est une unité d'exécution qui continue les traitements nécessaires même après la fermeture de l'écran. Dans les versions CEF pour Linux et Windows, on peut choisir entre les modes d'exécution native, QuickJS et Node.js. Dans la version Android, on peut utiliser native et QuickJS.

| `runtime` | Implémentation et fonctionnalités disponibles | Backends compatibles |
| --- | --- | --- |
| `native` | C/C++ et SDK de services publics | CEF・Android |
| `quickjs` | JS/TS et les plugins natifs explicitement autorisés par l'application | CEF・Android |
| `node` | JS/TS, API intégrés de Node.js, dépendant de npm | CEF |

Les services sont enregistrés en leur donnant un nom dans `muon.json`. Plusieurs services peuvent être enregistrés dans la même application. On peut obtenir le nom du service à partir de l’écran et appeler les méthodes correspondantes. Le cycle d’exécution d’un service est défini par le temps écoulé entre le lancement et l’arrêt du service. Les services dont la configuration permanente est activée dans `autostart` continuent d’exécuter même après que l’écran libère la référence qui les relie. L’écran ne se ferme pas simplement à cause de la fin du service.

Vous pouvez tester l'exemple de sauvegarde des caractères depuis l'écran, de réouverture de la page et de retour au texte, avec [Créer un service de notes avec QuickJS](quickjs-service-tutorial.md).

## Quand utiliser un Web Worker, un Service Worker ou un service muon

Un [Web Worker](https://developer.mozilla.org/fr/docs/Web/API/Web_Workers_API/Using_web_workers) exécute les calculs dans un thread distinct pour que l’interface reste réactive. Ici, Web Worker désigne un worker dédié créé par une page.
Un [Service Worker](https://developer.mozilla.org/fr/docs/Web/API/Service_Worker_API) enregistré auprès du navigateur peut traiter les requêtes des pages.
Un service muon s’exécute dans un processus distinct de celui de l’interface.

| Solution | Exemple d’utilisation | Déclenchement | À la fermeture de la dernière page |
| --- | --- | --- | --- |
| Web Worker | Agréger un grand volume de données | La page appelle `new Worker(...)` | Il s’arrête à la fermeture de la page qui l’a créé. |
| Service Worker | Répondre hors ligne à partir du cache | Un événement tel que `fetch` | L’enregistrement persiste. Si le worker s’arrête, [l’événement suivant le relance](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope). |
| Service muon | Communiquer avec un périphérique connecté | La page appelle `acquire(id)` ou le service démarre automatiquement | Il s’arrête en temps normal. Il continue de fonctionner si `autostart` est activé. |

> Sous Android, les [conditions d’exécution des services de premier plan](#conditions-dexécution-sous-android) s’appliquent.

Prenons par exemple une application qui permet de rédiger des notes et de les envoyer par lots à un serveur. Voyons comment, une fois la fenêtre fermée, l’application peut continuer à envoyer les notes restantes une par une et recevoir de nouvelles notes d’autres applications sur le même ordinateur.

### Poursuivre l’envoi des notes après la fermeture de la fenêtre

Si un Web Worker envoie les notes une par une et que vous fermez la page pendant l’envoi de la première, il ne pourra pas envoyer la deuxième.

Pour confier l’envoi à un service QuickJS, autorisez la destination dans [`io.http.origins`](#fichiers-http-et-serveur-local-dans-les-services) et transmettez toutes les notes au service en une fois.
Le service doit appeler [`context.retainWork()`](#références-et-démarrage-automatique) avant de confirmer à la page qu’il a pris en charge l’envoi. Vous pouvez alors fermer la fenêtre. Le service continue d’envoyer les notes restantes même si `autostart` est désactivé.
À la fin de l’envoi, appelez la fonction renvoyée par `context.retainWork()`, y compris en cas d’échec.

### Recevoir des notes d’une autre application sur le même ordinateur

L’[événement `fetch`](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/fetch_event) d’un Service Worker permet de traiter les requêtes émises par le navigateur. Une requête HTTP envoyée directement par une autre application ne déclenche pas cet événement.

Activez `autostart` et accordez l’autorisation `io.server.listen` au service muon. Au démarrage du service, ouvrez un port sur `127.0.0.1` avec [`context.server.listen()`](#fichiers-http-et-serveur-local-dans-les-services). Le service peut alors continuer à accepter des connexions après la fermeture de la fenêtre.
Il peut par exemple utiliser le corps d’une requête `POST` comme contenu d’une nouvelle note.

## Votre premier service en TypeScript

J’ajoute le SDK aux applications muon existantes. Pour la compilation des services QuickJS et Node.js, il est nécessaire de disposer de Vite 8 ou plus.

```bash
npm install -D muon-plugin-sdk
```

`services/echo.ts` est créé. `interface` définit les méthodes qui peuvent être appelées, les types des arguments et des valeurs retournées, ainsi que les événements de notification. `start` est appelé à chaque démarrage du service, et retourne l’implémentation de la méthode ainsi que les procédures de fin.

```ts
import { defineService, defineServiceInterface } from 'muon-plugin-sdk/services';

export default defineService({
  interface: defineServiceInterface({
    schemaVersion: 1,
    methods: {
      echo: { parameters: ['string'], returns: 'string', errors: [] },
    },
    events: {},
  }),
  start: () => ({
    methods: { echo: (_call, text) => text },
    stop: async () => {},
  }),
});
```

On l'ajoute à `muon.json`. Si on omet `autostart`, il ne s'exécutera que pendant le temps pendant lequel il est obtenu de l'écran.

```json
{
  "services": {
    "echo": { "runtime": "quickjs", "entry": "services/echo.ts" }
  },
  "plugin": {
    "mode": "simple",
    "plugins": [{ "name": "internal", "allow": ["muon.services.*"] }]
  }
}
```

Buildez l'application qui comprend le service, puis exécutez le lanceur de l'endroit de génération.

```bash
npx muon build --target linux-amd64
```

Pour Windows, spécifiez `windows-amd64` ou `windows-i686` ; pour Android, spécifiez `android`. Sur Android, l'APK généré sera installé. Pendant le développement de CEF, vous pouvez exécuter la même définition de service depuis `npx muon run` ou `npx vite`. Dans Vite, les modifications apportées aux services sont également prises en compte. Pour plus d'informations, veuillez consulter [Démarrage et mise à jour en cours de développement](#démarrage-et-mise-à-jour-en-cours-de-développement).

Sur l’écran, la référence est obtenue avant d’être appelée. Une fois l’utilisation terminée, elle est libérée.

```ts
const services = window.muon.services;
if (!services) throw new Error('Service access is not enabled');
const handle = await services.acquire('echo');
try {
  const reply = await handle.call('echo', ['Hello']);
  console.log(reply);
} finally {
  await handle.release();
}
```

En mode `validate`, accordez à l’appelant l’autorisation `muon.services.*` via les paramètres habituels des plugins et importez les fonctions telles que `acquire` depuis `muon:services`. La définition du service et les droits de l’interface se configurent séparément.

## Transformer un service QuickJS en projet npm

Pour gérer les relations de dépendance entre les services, on spécifie `project` et `entry` dans l'application `muon.json`. `project` est le chemin relatif depuis un répertoire de `muon.json`, et `entry` est le chemin relatif depuis ce projet. Pour les services qui ne spécifient que `entry`, la position de `muon.json` sert de référence.

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "project": "./services/worker",
      "entry": "src/service.ts"
    }
  }
}
```

Les exemples inclus dans le SDK incluent des dépendances, des fichiers de verrouillage, des vérifications de type, ainsi que des configurations pour Vitest. Vous pouvez les copier depuis le SDK installé dans l'application et les tester dans le répertoire des services. En revenant au répertoire racine de l'application, vous pouvez utiliser les mêmes définitions avec `npx muon run`, `npx vite dev` et `npx muon build --target linux-amd64`.

```sh
mkdir -p services
cp -R node_modules/muon-plugin-sdk/examples/services/quickjs-project services/worker
cd services/worker
npm install
npm run typecheck
npm test
```

Pour `compilerOptions` dans `tsconfig.json`, on spécifie `"strict": true`, `"lib": ["ES2022"]`, `"types": ["muon-plugin-sdk/service-globals"]`. Le type de service peut être importé depuis `muon-plugin-sdk/services`. Le binaire résout les dépendances npm utilisées par le service et les regroupe en JavaScript. Pour QuickJS, veuillez choisir des dépendances qui fonctionnent uniquement en JavaScript. Si vous incluez des dépendances nécessitant les modules intégrés de Node.js ou des extensions natives, une erreur de diagnostic apparaîtra lors de la compilation.

## Récupérer les motifs de démarrage et d’arrêt

Le service appelle `start(context)` à chaque nouvelle exécution. `context.startReason` en indique la raison. Si l’interface se reconnecte en cours d’exécution, la même instance répond aux appels.

| Motif du démarrage | Événement déclencheur |
| --- | --- |
| `acquire` | Récupération de la référence depuis l'écran |
| `app-start` | Démarrage grâce à la configuration permanente lors de l'ouverture de l'application. Sur Android, cela inclut également les cas où le démarrage se fait avec les mêmes paramètres après redémarrage de l'appareil. |
| `login-autostart` | Lancement depuis l'enregistrement de login de l'ordinateur personnel |
| `autostart-enabled` | Opération de l'activation de la configuration de résidence pendant l'utilisation |
| `development-update` | Mise à jour du service en développement |

Lorsque l'arrêt commence, `context.signal` et `signal` de l'appel en cours sont annulés. `stop(info)` de la génération qui a réussi à se lancer est appelé une seule fois, et la raison pour laquelle il a été accepté pour la première fois entre dans `info.reason`. Veuillez passer `info.signal` lors du traitement de fin pour enregistrer le fichier. Si la date limite a été obtenue, vous pouvez vérifier le nombre de millisecondes restantes dans `info.remainingMs`.

| Motif de l’arrêt | Événement déclencheur |
| --- | --- |
| `reference-released` | J'ai libéré la dernière référence. |
| `app-exit` | Demandé la fin de l'application dans son ensemble |
| `session-ending` | La fin de la session d'utilisateur du PC est confirmée, ou une notification de fin du terminal a été reçue sur Android. |
| `development-update`, `development-exit` | Mise à jour du service en cours de développement, ou fin du commande de développement |
| `execution-timeout` | L'OS a notifié la date d'expiration de l'exécution du service |
| `host-stop` | L'hôte a reçu une demande de fin générale. |

Par exemple, il est possible de noter séparément l'heure à laquelle le service s'est lancé lors de l'login du PC, et l'heure à laquelle la notification de fin de session a été reçue. Dans cet exemple, on spécifie `read-write` pour `io.fs.data` du service. Pour essayer le lancement lors de l'login, veuillez activer la configuration permanente du service.

```ts
import { defineService, defineServiceInterface } from 'muon-plugin-sdk/services';

export default defineService({
  interface: defineServiceInterface({ schemaVersion: 1, methods: {}, events: {} }),
  start: async (context) => {
    if (context.startReason === 'login-autostart') {
      await context.fs.writeText('login-start.txt', new Date().toISOString(), {
        signal: context.signal,
      });
    }
    return {
      methods: {},
      stop: async (info) => {
        if (info.reason === 'session-ending') {
          await context.fs.writeText('session-end.txt', new Date().toISOString(), {
            signal: info.signal,
          });
        }
      },
    };
  },
});
```

Sur Windows et Linux, les services continuent de fonctionner lorsque la vérification de la fin de la session est annulée. Pour les notifications de session sur Linux, un portail de bureau correspondant est nécessaire. Sur Android, les hôtes de services en cours d'exécution gèrent les notifications reçues. Lorsque l'hôte ne peut pas notifier la fin de la session en raison d'une panne ou d'une coupure de courant, `stop` n'est pas appelé. [Avertissement de fin de Windows](https://learn.microsoft.com/en-us/windows/win32/shutdown/wm-endsession) [Notification des sessions Linux](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Inhibit.html) [Notification de fin de l'Android](https://developer.android.com/reference/android/content/Intent#ACTION_SHUTDOWN)

## Fichiers, HTTP et serveur local dans les services

Pour chaque service, les opérations utilisées sont autorisées par les `io` de `muon.json`. Les autorisations affichées sur l'écran ne sont pas transmises. L'exemple suivant autorise la lecture et l'écriture dans la zone privée, la lecture des valeurs initiales au sein du projet, la communication HTTP vers un seul origin, ainsi que l'attente dans le mode loopback. Un origin est une combinaison de modèle, nom d'hôte et port.

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "project": "./services/worker",
      "entry": "src/service.ts",
      "io": {
        "fs": { "data": "read-write", "assets": { "initial": "assets/initial.bin" } },
        "http": { "origins": ["https://api.example.org"] },
        "server": { "listen": true }
      }
    }
  }
}
```

- Dans `context.fs`, `readBytes` et `writeBytes` utilisent des `Uint8Array`, tandis que `readText` et `writeText` traitent du texte UTF-8. Les noms de fichiers sont des chemins relatifs à l’espace de stockage. L’espace par défaut `data` est réservé au service. L’écriture remplace le fichier de manière atomique. Un échec avant le remplacement laisse le contenu initial intact. On peut également utiliser `mkdir`, `list` et `rename`. Le maximum de fichiers est de 1 MiB.
- `context.fs.readBytes('initial', { area: 'assets' })` L'initialisation établie est lue. Le clé de `assets` est le nom logique, et la valeur est un fichier au sein du projet. Les zones supplémentaires sont spécifiées pour chaque nom dans `fs.directories`, comme indiqué par `{"path":"/absolute/path","access":"read"}`. `read-write` permet également l'enregistrement. L'API commune rejette les chemins et les liens qui ne se trouvent pas dans les zones.

  Dans l'exemple du mécanisme « retourner aux valeurs initiales », on lit l'asset intégré et on remplace le fichier spécifique au service. `context` est l'argument de `start`, et `call` est le premier argument du mécanisme public.

  ```ts
  const initial = await context.fs.readBytes('initial', {
    area: 'assets',
    signal: call.signal,
  });
  await context.fs.writeBytes('state.bin', initial, { signal: call.signal });
  ```

- `context.http.request({ url, method, headers, body, responseType, signal })` correspond à `status`, utilisez des noms en minuscule `headers`, et retourne `body`. Le texte de la requête est par défaut binaire, mais devient du texte UTF-8 avec `responseType: 'text'`. Les réponses 4xx et 5xx peuvent également être lues comme des réponses HTTP. Le redirection est limité à 5 fois, et le lieu de redirection doit être un origine autorisée. En HTTPS, les certificats et les noms d'hôte sont vérifiés en fonction de la configuration de confiance de l'OS. Le texte de chaque requête et réponse est de 1 MiB, et le nombre de requêtes simultanées est limité à 8 par génération. `timeoutMs` est une période incluant des redirections. La valeur par défaut est 30000, et la plage de valeurs autorisée est de 1 à 120000.

  Cette méthode obtient l'état via GET, et si le résultat est 200, elle renvoie le contenu sous forme de chaîne de caractères. Si `errors: ['http-status']` est spécifié dans la déclaration de la méthode, les autres états peuvent être reçus comme erreurs par l'interface utilisateur. Lors de l'essai, veuillez remplacer `url` par l'URL réelle de l'API, et spécifier l'origine comme `io.http.origins`. Lorsque l'interface utilisateur annule l'appel, les demandes HTTP qui ont utilisé le même `signal` seront également annulées.

  ```ts
  const reply = await context.http.request({
    url: 'https://api.example.org/status',
    responseType: 'text',
    timeoutMs: 5000,
    signal: call.signal,
  });
  if (reply.status !== 200) {
    throw Object.assign(new Error('HTTP ' + reply.status), { code: 'http-status' });
  }
  return reply.body;
  ```

- `context.server.listen({ name, port, fetch, websocket, allowedOrigins, bearerToken })` attend sur le port 1025 de `127.0.0.1` à 65535. `fetch` reçoit les `method`, `url`, `headers` et `body` de la demande, puis renvoie le statut, la tête, le texte ou le contenu binaire. Lors de l'utilisation de WebSocket, la connexion est acceptée via `websocket.accept`, et des chaînes de caractères ou des valeurs binaires sont reçues via `message`. Le serveur vérifie Host et Origin, et si `bearerToken` est spécifié, la validation est également effectuée. La connexion est fermée via `close()` dans la valeur retournée. L'attente des services en arrière-plan se poursuit même après la fermeture de l'écran, et se termine lors de l'arrêt de cette génération.

  Ensuite, il s'agit du corps de `start`. Les textes HTTP et les messages WebSocket sont renvoyés tels quels. Si vous exécutez `curl --data hello http://127.0.0.1:43123/` tout en conservant la connexion au service, la réponse sera `hello`. Si vous vous connectez depuis un navigateur, veuillez spécifier l'origine de la page de connexion comme `allowedOrigins`.

  ```ts
  const listener = await context.server.listen({
    name: 'echo',
    port: 43123,
    allowedOrigins: ['https://app.example.org'],
    fetch: (request) => ({ body: request.body }),
    websocket: {
      accept: () => ({}),
      message: async (socket, data) => await socket.send(data),
    },
  });
  return { methods: {}, stop: async () => await listener.close() };
  ```

Lors de la connexion par HTTP vers un récepteur configuré pour le mode bearer, spécifiez `Bearer <token>` dans le header d’autorisation. Dans le client WebSocket du navigateur, spécifiez `muon.auth` comme sous-protocole, et une chaîne de caractères qui contient le token converti en Base64URL et précédée par `muon.bearer.`. [Exemple de validation avec WebSocket](local-server.md#authentification-websocket-depuis-un-navigateur)

Les échecs liés aux APIs communes peuvent être déterminés par `isServiceIoError(error)`. Si `error.code` est interdit, c'est `permission-denied` ; si la vérification du certificat échoue, c'est `tls-error` ; si le texte est trop long, c'est `size-limit` ; si le délai est écoulé, c'est `timeout` ; si la commande est annulée, c'est `cancelled`. Pour les opérations qui appellent directement les bibliothèques standard de Node.js ou le code natif, les droits de l'OS du processus sont appliqués. Le constructeur Android reflète dans les paramètres de sécurité réseau les hôtes qui ont accordé les autorisations `INTERNET` aux services utilisant la communication et qui permettent l'envoi de messages plainte. [Autorisations de communication Android](https://developer.android.com/develop/connectivity/network-ops/connecting) [Paramètres de sécurité réseau d'Android](https://developer.android.com/privacy-and-security/security-config)

Dans C++ v3, on commence la même opération avec `muon_service_context.io->request`. Par exemple, pour `fs.write`, on passe la région et le chemin en JSON, et le contenu dans un buffer binaire. La callback de fin est appelée une fois par le dispatcher du service. Le buffer des résultats est valable uniquement pendant la callback. Dans C++20, `muon::request_service_io` de `muon_service_io_cpp.h` retourne un résultat dont la propriété est détenue, et `cardio` peut attendre à l'intérieur du boucle. Dans le SDK de `examples/services`, il y a un exemple où les fonctionnalités de sauvegarde à la fin de l'exécution, les communications HTTP vers l'extérieur, et le serveur local sont implémentées en C et TS respectivement.

## Références et démarrage automatique

Le service fonctionne tant que l'écran possède des références. Si l'automatisation est activée, le hôte possède également une référence permanente pour chaque service.

Le service QuickJS peut appeler `const release = context.retainWork!()` lorsqu'il a accepté une tâche qui continue même après la fermeture de l’écran. Appellez `release()` lorsque le traitement est terminé ou en cas d’échec. Si plusieurs tâches sont acceptées, le même service continuera à fonctionner jusqu’à ce que chacune d’elles soit libérée. Cette spécification n’est valable que pour la génération d’exécution actuelle. Le fait que la fonctionnalité soit disponible ou non peut être vérifié via `context.retainWork`.

| Opération | Effet sur le service |
| --- | --- |
| `acquire(id)` | Obtenir la référence spécifique à cette appel, et attendre la fin de l'exécution si nécessaire. |
| `handle.release()` | Seule cette référence est libérée. Même si elle est répétée, cela ne diminue pas le nombre de références restantes. |
| Suppression de la page et rupture de la connexion avec l'interface utilisateur | Récupérer la référence de cette page et l'attente de démarrage |
| `setAutostart(id, true)` | Sauvegarder ON, et avoir une référence permanente. |
| `setAutostart(id, false)` | Sauvez l'OFF et libérez uniquement la référence permanente. |
| L'élimination de la dernière référence | Début de la procédure de fin du service |

Les `autostart: true` de `muon.json` sont les valeurs par défaut. Les valeurs modifiées par l'utilisateur sont prédominantes et conservées lors de la prochaine démarrage. Même si les mêmes valeurs sont répétées, le nombre de références ne change pas. Même en mode OFF, si une autre page possède des références, le système continue à fonctionner, et une récupération explicite ultérieure est également possible.

La fin de `setAutostart()` indique que les paramètres ont été sauvegardés et que les modifications concernant les références permanentes ont été effectuées. Il n'est pas nécessaire d'attendre la fin de l'exécution ou du démarrage. `release()` attend également la libération des références. Les commutateurs de l'écran et l'état d'exécution peuvent être affichés séparément comme suit.

```ts
const watcher = await services.watchState('echo', state => {
  checkbox.checked = state.autostart;
  status.textContent = `${state.state}: ${state.error}`;
});
await services.setAutostart('echo', checkbox.checked);
// When this panel is no longer used:
await watcher.close();
```

`getState(id)` et `watchState(id, listener)` ne augmentent pas le nombre de références. Les états sont `state`, `autostart`, `resident`, `clientReferences`, `generation`, `revision`, `error`. `state` est l'un des `stopped`, `starting`, `running`, `stopping`, `failed`. `generation` est l'identifiant pour chaque exécution, et `revision` est le numéro de modification des paramètres sauvegardés ; tous deux sont traités comme des chaînes de caractères. En cas de retard de surveillance, un message indique l'état le plus récent, mais cela ne constitue pas l'historique de toutes les transitions.

Lorsque le service se termine, le manche de cette génération devient invalide. Pour le réutiliser, il faut obtenir un nouveau manche avec `acquire()`. La répétition automatique après une tentative de démarrage échouée n'est pas effectuée. Veuillez vérifier la raison de l'état avant de récupérer à nouveau. Même si le manche est assigné à une variable JS, la référence ne augmente pas, et il ne faut pas utiliser que le GC comme motif pour la libération.

## Méthodes, fonctions de rappel et événements

Lorsque la définition du type de service est partagée avec l'écran, la déclaration de `defineServiceInterface()` est placée dans un fichier TS indépendant de l'implémentation. Sur l'écran, l'utilisation de `bindServiceClient(interfaceDefinition, handle)` permet de réaliser la correspondance des types à l'exécution, ainsi que la typification statique des arguments, des valeurs retournées et des événements. La libération du gestionnaire original est toujours gérée par l'appelant.

On utilise `bigint` pour les entiers `int64` et `uint64`, et `Uint8Array` pour `bytes`. Il est également possible de gérer des chaînes de caractères, des valeurs de vrai/faux, des entiers de 32 bits, des nombres flottants, ainsi que des tableaux de ces types. Les valeurs qui ne correspondent pas aux définitions de type sont rejetées. Les codes d’erreur propres aux méthodes sont listés dans `errors`. Dans les implémentations JS/TS, les erreurs ayant `code` et `message` sont gérées par l’émission d’une erreur.

Les méthodes peuvent être annulées via `call(method, args, { signal })`. Pour les méthodes de JS/TS, les informations d'appel sont transmises en premier argument, et l'annulation peut être confirmée à partir de ce `signal`. Implémentez les traitements d'entrée/sortie correspondant à l'annulation, et libérez les ressources mises en réserve lors de l'arrêt.

Dans la méthode publique `returns`, écrivez le type de valeur lorsque `Promise` le résout. Modifiez le `start` du premier service `echo` comme suit, et spécifiez `read-write` dans `io.fs.data`. L'implémentation retourne `Promise<string>`, donc déclarez `returns: 'string'` dans l'interface.

```ts
start: (context) => ({
  methods: {
    echo: async (call, text): Promise<string> => {
      await context.fs.writeText('last-echo.txt', text, { signal: call.signal });
      return text;
    },
  },
  stop: () => {},
}),
```

Lorsque `await handle.call('echo', ['Hello'])` retourne `'Hello'` à l'écran, cela se produit après la fin de l'enregistrement. En cas d'échec de l'enregistrement, vous pouvez recevoir une erreur via les `try` / `catch` de l'écran.

La fonction des arguments est une callback jusqu'à l'achèvement de la méthode parent. Elle ne peut pas être conservée et utilisée après l'achèvement ou la suppression de la méthode parent. Pour les notifications continues, on utilise des événements. Le côté service envoie une notification via `context.emit(name, value)` à `start`, et le côté interface utilisateur s'abonne via `handle.subscribe(name, listener)`.

```ts
const subscription = await handle.subscribe('progress', async value => {
  console.log(value);
});
// When the listener is no longer needed:
await subscription.close();
```

Les événements sont distribués dans l'ordre au sein du même abonnement. L'abonnement n'a pas de références de survie supplémentaires. L'abonnement se termine en raison de la libération du gestionnaire, de la coupure de connexion, de la rétention des notifications, etc., et est résolu par `subscription.closed` ou `undefined`.

## Implémentation en C/C++

Il est possible de créer des prototypes pour les services à partir du SDK public.

```bash
npx muon-plugin init native/echo --kind service --name echo --language c
npx muon-plugin build native/echo/muon-plugin.build.json --target linux-amd64 --out artifacts/echo
```

Les `service.c` ou `service.cpp` générés utilisent la tête publique `muon_service_api.h`. Déployez l'interface avec le factory depuis `muon_get_service_factory()`, et implémentez les processus de démarrage, appel de méthodes, annulation et arrêt. Les commentaires de l'ABI indiquent la propriété des arguments et des boucles de fin. Ne libérez pas les ressources de l'instance ou des boucles avant que le traitement asynchrone ne soit terminé.

Il faut construire la même source pour les cibles nécessaires, puis enregistrer le résultat `muon-plugin.json`. Les résultats destinés aux services doivent être distingués des résultats des plugins pour les pages.

```json
{
  "services": {
    "echo": {
      "runtime": "native",
      "artifact": "artifacts/echo/muon-plugin.json",
      "autostart": true,
      "config": { "label": "Background echo" }
    }
  }
}
```

Les traitements propres à OS doivent être implémentés pour chaque cible. Les API de service eux-mêmes ne dépendent pas de CEF ou JNI, et peuvent utiliser les mêmes sources C99 et C++20. Le `examples/services/native-echo.c` dans le SDK est un exemple de publication de méthodes. Pour la construction d’applications utilisant des produits natifs prêts à l’emploi, le compilateur natif n’est pas nécessaire.

Si vous souhaitez compiler également la source depuis l’application, spécifiez les paramètres de compilation du SDK dans `source` au lieu de `artifact`.

```json
{
  "services": {
    "echo": {
      "runtime": "native",
      "source": "native/echo/muon-plugin.build.json"
    }
  }
}
```

`source` et `artifact` ne peuvent pas être spécifiés en même temps. Si vous utilisez `source`, vous pouvez également spécifier `sysroot` pour la compilation croisée si nécessaire. Ces chemins se résolvent sur le répertoire `muon.json`. Veuillez préparer l'SDK et l'environnement de build du cible concerné. Pour les méthodes de build et la déclaration des bibliothèques dépendantes, veuillez consulter [Guide SDK](muon-plugin-sdk.md#compiler-avec-make-cmake-ou-un-système-personnalisé).

## Implémentation avec Node.js

Les services Node.js utilisent le même `defineService()` et la même API côté interface que les services QuickJS. Chaque service dispose de son propre processus enfant Node.js et peut continuer à fonctionner après la fermeture de l’interface selon les règles de gestion des références.

Pour le projet de service, placez `package.json` et installez le paquet npm à utiliser. Par exemple, `services/worker/package.json` peut être créé comme suit.

```json
{
  "name": "worker",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22.12" }
}
```

```bash
npm install --prefix services/worker muon-plugin-sdk
```

Copiez `examples/services/node-files.ts` et `node-greeting.txt` dans ce projet, et ajoutez les paramètres suivants à `muon.json`. Cet exemple lit les assets via l’API de fichiers de Node.js, et expose la méthode `greet`.

```json
{
  "services": {
    "worker": {
      "runtime": "node",
      "project": "services/worker",
      "entry": "node-files.ts",
      "autostart": true
    }
  }
}
```

`project` est basé sur le répertoire `muon.json`, et `entry` est basé sur ce projet. Les entrées et les sources locales sont placées au sein du projet. `autostart` et la chaîne de caractères `config` sont communs à d’autres méthodes d’implémentation. Node.js ne spécifie pas `artifact`, `source`, `plugins`. Si on spécifie `runtime: "node"` dans une build qui inclut Android, la build échoue car le service correspondant ne sera pas affiché.

Le TS est converti en module ES et distribué tout en conservant la configuration de répertoire relatif et les assets. Il est possible d'utiliser la lecture de fichiers basée sur `import.meta.url`. Les dépendances npm et les dépendances indirectes en temps d’exécution sont également configurées, donc veuillez installer à l'avance les dépendances disponibles sur l'OS concerné. Si les paquets nécessaires ne sont pas disponibles, la préparation échouera. Les scripts liés à `npm install` ou aux paquets ne sont pas exécutés lors du processus de compilation de muon.

muon prépare Node.js qui satisfait à l'ensemble de la plage de correspondance entre `engines.node` dans chaque service et muon dans `package.json`. Si les conditions ne sont pas compatibles, les projets et conditions de version concernés sont indiquées dans une erreur.

L'arrêt normal attend la fin du mécanisme et des appelbacks en cours, ainsi que la fin de l'asynchronisation du service `stop()`. L'exemple sauvegarde le dernier nom dans le dossier `context.dataDirectory` qui est passé à `start`. Ce dossier est une zone de données permanente réservée uniquement aux services. Les délais de démarrage et d'arrêt sont de 10 secondes chacun. Les dépassements de délai, la fin anormale des sous-procédures et les interruptions de communication sont signalés comme échecs.

## Appeler du code natif depuis QuickJS

Pour le service QuickJS `plugins`, indiquez clairement les plugins et fonctions que vous souhaitez utiliser. Les plugins sont des plugins C/C++ standard créés via [SDK public](muon-plugin-sdk.md).

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "entry": "services/worker.ts",
      "plugins": {
        "counter": {
          "native": { "manifest": "artifacts/counter/muon-plugin.json" },
          "allow": ["muon.counter.increment"]
        }
      }
    }
  }
}
```

Dans ce service, on peut utiliser `import { increment } from 'muon:counter'` et l'appeler via `await increment(41)`. Pour `native`, on peut spécifier l'un des `source`, `manifest` ou `package` identiques aux plugins normaux. La déclaration modulaire de TS est distribuée par les développeurs de plugins. `examples/services/quickjs-native.ts` et `counter.d.ts` dans le SDK sont des exemples d'utilisation.

Les permissions des plugins destinés à l'écran ne sont pas héritées. Si le même plugin est utilisé dans plusieurs services, les résultats et les paramètres doivent être communs, et les autorisations des fonctions peuvent être limitées par service. La méthode de pointeur raw ne peut être utilisée. Les chaînes de données de communication de service peuvent contenir des NUL, mais les chaînes de caractères C de l'ABI du plugin ne peuvent pas contenir de NUL. Les appels de callback de longue durée côté native ou les proxy de fonctions doivent être libérés lors de l'arrêt.

## Environnement d’exécution QuickJS

Chaque service dispose d'un environnement d'exécution JS indépendant. En plus des fonctionnalités JS standard, on peut utiliser `setTimeout`, `clearTimeout` et `console`. Si une déclaration de type est nécessaire, on ajoute `import type {} from 'muon-plugin-sdk/service-globals'`.

DOM, `window.muon`, les modules intégrés de Node.js, `fetch`, `setInterval` ne sont pas fournis. Pour communiquer avec les fichiers, vous pouvez utiliser les API communs autorisés par chaque service. Le bâtonnier regroupe les services et les modules dépendants en un seul fichier JS, et distribue les assets déclarés avec les services.

Dans le SDK `quickjs-project`, le paquet npm `base64-js` convertit les fichiers binaires en chaînes de caractères Base64. Si vous souhaitez les utiliser dans votre service, exécutez `npm install base64-js` dans le projet du service. [API de base64-js](https://github.com/beatgammit/base64-js#methods)

```ts
import { fromByteArray } from 'base64-js';

const bytes = Uint8Array.of(0, 128, 255);
console.log(fromByteArray(bytes)); // AID/
```

Les exemples de lecture de fichiers, d'envoi de requêtes HTTP, et de réponse via HTTP et WebSocket se trouvent dans [Fichiers, HTTP et serveur local dans les services](#fichiers-http-et-serveur-local-dans-les-services).

Les limites actuelles sont de 8 MiB pour le bundle JS, 64 MiB pour le tas JS et 1 MiB pour la pile. Chaque exécution de JS dispose de 2 secondes au maximum. Le démarrage et l’arrêt disposent chacun de 10 secondes. L’attente des entrées-sorties asynchrones est comptabilisée séparément du temps processeur utilisé par JS. Les dépassements et les erreurs d’exécution sont signalés comme des échecs du service. Un code natif impossible à arrêter ou un arrêt anormal du processus affecte aussi les autres services de ce processus.

## Démarrage et mise à jour en cours de développement

Dans CEF, on utilise les mêmes paramètres que dans la version distribuée, `services`. On peut alors démarrer l’écran local et les services via `npx muon run`. Dans les projets qui utilisent le plugin Vite de muon, les écrans et les services sont démarrés via `npx vite`. En cas d’échec de la préparation des services, une erreur sera affichée, et le démarrage de l’écran sera également annulé.

Vite surveille les modifications des sources de service, des assets, des configurations, des dépendances npm, des entrées de build native et des produits finis. Lorsque la nouvelle configuration est prête, redémarrez l'ensemble du service et réinitialisez la page. Procédez à la récupération du service lors de la mise à jour de la page. Redémarrez également les services qui ne sont pas concernés par ces modifications, et les anciens handlers seront désactivés. Ce monitoring des modifications n'est pas disponible pour `muon run`.

Le remplacement de modules à chaud (HMR) de Vite actualise les modules modifiés sans recharger toute la page. Une mise à jour limitée à l’interface ne redémarre pas l’hôte des services. Si la destruction de la page supprime la dernière référence à un service non résident, il s’arrête comme d’habitude. Tant qu’un service résident reste actif, la commande de développement continue d’attendre après la fermeture de l’interface. Appeler `muon.browser.shutdown()`, quitter Vite ou interrompre la commande de développement arrête tout l’environnement, services compris.

Pendant l'échec de la construction, le service ancien continue de fonctionner, et la mise à jour est réessayée lors de la prochaine édition. Si l'exécution ou l'arrêt échoue, une analyse est affichée, et la mise à jour peut être réessayée avec une édition modifiée. Dans ce cas, il n'est pas possible de réutiliser le contrôleur ancien. Les éditions successives sont traitées séquentiellement, et les processus et configurations qui ne sont plus utilisés après la mise à jour ou la fin sont récupérés.

Les profils de développement et les données des services sont séparés de l'application de distribution. Lors du redémarrage des services ou de l'interface utilisateur, les paramètres de démarrage automatique sont conservés. Cependant, lors de la fin des commandes de développement, les paramètres et les données de cette session sont supprimés. Aucun démarrage enregistré de l'OS n'est créé pendant le développement. Sur Android, il est possible d'utiliser les builds native et QuickJS, mais il n'est pas compatible avec le démarrage du développement sur les terminaux ou les preview en temps réel avec Vite.

## Interface de bureau et démarrage à l’ouverture de session

Sur les PC, les services sont exécutés dans un processus distinct de l'interface utilisateur. Même si toutes les fenêtres sont fermées, si une référence permanente existe, l'exécution continue, et il est possible de réouvrir l'application pour se reconnecter à la même génération d'exécution. `muon.browser.close()` ferme les fenêtres, tandis que `muon.browser.shutdown()` met fin à l'ensemble de l'application, y compris les services. Une fin explicite ne supprime pas les paramètres d'activation automatique, et ces paramètres sont appliqués à la prochaine démarrage normal.

`muon.environments.getAutostart()` et `setAutostart()` s'occupent de l'affichage automatique de l'interface utilisateur lors de l'inscription. Sur le côté du service, cela est configuré individuellement via `muon.services.setAutostart()`. Même si l'affichage automatique de l'interface est désactivé, si l'activation automatique de l'un des services est activée, alors l'enregistrement de l'activation lors de l'inscription est maintenu. Ce n'est pas un démon système ou un service Windows qui fonctionne jusqu'à la fin de la session utilisateur.

## Conditions d’exécution sous Android

Sur Android, les services sont exécutés dans un processus distinct de l’interface utilisateur. Chaque service dispose d’une description détaillée des opérations qu’il doit effectuer, ainsi que des notifications qui doivent être affichées pendant son exécution. Par exemple, un service qui communique avec des appareils connectés peut être configuré comme suit.

```json
{
  "android": {
    "foregroundServiceType": "connectedDevice",
    "notification": {
      "channelId": "device-work",
      "title": "Device connection",
      "text": "Communicating with your device"
    }
  }
}
```

Veuillez ajouter ce `android` à `services.<id>`. Choisissez un type qui correspond aux fonctionnalités réelles, et assurez-vous que ce type répond aux autorisations et conditions d'exécution requises. `specialUse` nécessite également un `specialUseSubtype` indiquant l'utilisation. Pour les types et conditions que vous pouvez déclarer, veuillez consulter [Liste des types de services Android](https://developer.android.com/develop/background-work/services/fgs/service-types).

Les restrictions de temps d'exécution Android s'appliquent également aux services en cours d'exécution, en fonction du type. [Arrêt de la période de service de base](https://developer.android.com/develop/background-work/services/fgs/timeout)

Par défaut, toutes les types déclarés lors de l'exécution du service sont activés, et des notifications sont affichées. Si vous souhaitez changer en fonction du processus, spécifiez `"on-demand"` dans `services.<id>.android.foregroundMode`. Avec cette configuration, vous pouvez se connecter au service depuis l'écran et vérifier son état. Les notifications s'affichent lorsque le service demande une exécution en mode prioritaire.

Dans le service QuickJS, après que l'utilisateur a autorisé les permissions sur l'écran, on appelle `await context.android.setForegroundServiceTypes(['connectedDevice'])` avant d'ouvrir les entrées. Si la caméra arrière est également utilisée, ajoutez `camera` à la déclaration et mettez à jour la catégorie en cours d'exécution en `['connectedDevice', 'camera']`. Une fois l'utilisation des périphériques USB terminée, passez `['camera']`, et lorsque toutes les entrées sont fermées, passez `[]`. Si une liste vide est passée, la notification disparaît. Si Android est jugé ne satisfaisant pas aux permissions supplémentaires ou aux conditions de démarrage, l'appel échoue avec `permission-denied`. [Conditions de démarrage des services de fond de l'Android](https://developer.android.com/develop/background-work/services/fgs/launch)

L'opération de fermeture de l'écran est différente de l'arrêt de l'application dans son ensemble par le système d'exploitation. Lorsqu'on arrête une application depuis les « Applications actives » sur Android, l'application entière se termine, et les retours d'arrêt ne sont pas garantis. muon ne évite pas l'arrêt du système d'exploitation pour des raisons liées au nombre de références. [Spécifications de l'arrêt par l'utilisateur](https://developer.android.com/develop/background-work/services/fgs/handle-user-stopping)

À partir d’Android API 30, l’hôte des services lit au démarrage l’historique des arrêts du système. `getState()` et `watchState()` le renvoient dans `lastHostExit`. On y trouve notamment le motif `reason`, le code système `reasonCode` et l’heure d’arrêt `timestampMs`. L’heure est une chaîne décimale représentant le nombre de millisecondes écoulées depuis l’époque Unix. La valeur est `null` en l’absence d’enregistrement, sur API 29 ou antérieure et sur ordinateur. [Spécifications d'ApplicationExitInfo](https://developer.android.com/reference/android/app/ApplicationExitInfo)

Ces informations indiquent les échecs antérieurs de l’ensemble du serveur de service. Les services qui fonctionnent sur le même serveur retournent les mêmes données. Il n’est pas nécessaire que chaque service fonctionne à ce moment-là. Pour connaître l’état de l’exécution actuel et les raisons des échecs, veuillez consulter `state` et `error`.

```ts
const state = await window.muon.services!.getState('echo');
if (state.lastHostExit) {
  console.log(state.lastHostExit.reason, state.lastHostExit.timestampMs);
}
```

### Démarrage automatique après le redémarrage de l’appareil

Après l'installation, ouvrez l'application une fois, et après redémarrage de l'terminal, vous pouvez lancer automatiquement le service lors de la première déverrouillage. muon utilise `services.<id>.autostart` (OFF lors de l'omission) comme valeur par défaut, et priorise la valeur ON ou OFF sauvegardée avec `muon.services.setAutostart(id, enabled)`. Si toutes les options sont OFF, le service ne sera pas lancé. Le service ON commence à fonctionner avant même que l'application ne s'ouvre, à condition que les conditions de démarrage d'Android soient remplies. Par la suite, même si l'écran s'ouvre ou que l'annonce de l'exécution est de nouveau affichée, les services déjà lancés continueront à fonctionner dans la même génération d'exécution. [Spécifications de l'avis de démarrage](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [Première démarrage après l’installation](https://developer.android.com/develop/background-work/services/alarms)

Dans l’APK créé par muon, l’exécution des services pour lesquels au moins l’un des types suivants est spécifié est reportée jusqu’à ce que l’écran de l’application s’affiche. [Restrictions d'initialisation selon le type d'Android](https://developer.android.com/about/versions/15/changes/foreground-service-types)

| Système d’exploitation de l’appareil | Types qui ne peuvent pas commencer à partir de l'avis de démarrage |
| --- | --- |
| Depuis Android 14 | `microphone` |
| Ajouté depuis Android 15 | `camera`, `dataSync`, `mediaPlayback`, `mediaProjection`, `phoneCall` |

Même pour les autres types de services, il peut arriver que les autorisations nécessaires pour les informations de localisation ne soient pas suffisantes, et que l'Android refuse de les lancer. muon conserve les paramètres de ce service activés, en enregistrant les raisons dans le champ `error` du champ `getState(id)`. Les autres services s'exécutent selon leurs propres conditions. Les services en attente réessayent lorsqu'ils ouvrent ou retournent à l'écran, donc ils peuvent être lancés si l'utilisateur autorise les autorisations nécessaires. [Conditions de démarrage depuis le fond d’écran](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) [Autorisations ajoutées à la compilation et demandées à l’exécution](android.md#autorisations-ajoutées-à-la-compilation-et-demandées-à-lexécution)

Si l'utilisateur arrête l'application de force, il est nécessaire de l'ouvrir à nouveau. Depuis Android 13, si l'utilisateur configure l'utilisation de la batterie de l'application en arrière-plan comme « limitée », Android suspend la distribution des notifications d'exécution jusqu'à ce que l'application se lance pour une autre raison. [Distribution lors de l'annulation de l'arrêt obligatoire](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [Restrictions sur l'utilisation des batteries](https://developer.android.com/about/versions/13/behavior-changes-13#battery-resource-utilization)
