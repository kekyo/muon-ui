# Serveurs HTTP et WebSocket locaux

Dans la version CEF de muon, une application peut utiliser `muon.server` pour démarrer un serveur HTTP et WebSocket accessible depuis le même ordinateur. Le code JavaScript du navigateur traite les requêtes. La partie native gère les connexions et l’authentification. Aucun environnement d’exécution Node.js n’est nécessaire. Cette fonctionnalité est indisponible sur Android.

Le protocole MCP permet d’exposer des informations et des opérations de l’application aux clients de grands modèles de langage (LLM). Reliez un SDK MCP compatible avec les navigateurs à ce serveur pour piloter l’application en cours d’exécution depuis un outil tel que Codex. Vous pouvez aussi vous en tenir à une API HTTP classique ou à WebSocket.

## Démarrer un serveur HTTP

Ajoutez `muon.server.createServer` aux autorisations des plugins. En mode validate, importez la fonction depuis `muon:server`. En mode simple, utilisez `window.muon.server.createServer`. [autorisations des plugins](./muon-plugins.md)

```ts
import { createServer } from "muon:server";

const server = await createServer({
  name: "automation",
  port: 8765,
  allowedOrigins: ["asset://main"],
});

const binding = await server.attach({
  fetch: async (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/status" && request.method === "GET") {
      return Response.json({ running: true });
    }
    return new Response("Not Found", { status: 404 });
  },
});

const address = await server.listen();
console.log(address.url); // http://127.0.0.1:8765

// Stop handling requests while keeping the listener.
await binding.detach();
// Release the listener and every connection.
await server.close();
```

`8765` et `/status` sont des exemples. Choisissez le port et le chemin adaptés à l’application. Appelez les fonctions `detach()` et `close()` qui figurent à la fin de l’exemple au moment où vous souhaitez arrêter le serveur.

| Option de création | Description |
| --- | --- |
| `name` | Un nom non vide qui ne se répète pas dans la même page. jusqu'à 128 octets en UTF-8 |
| `port` | Ports explicitement définis de 1025 à 65535. Pas de support pour l'allocation dynamique des ports. |
| `host` | Valeur par défaut `127.0.0.1`. Seule la valeur `127.0.0.1` est acceptée |
| `bearerToken` | Jeton partagé facultatif. En son absence, l’authentification Bearer est désactivée |
| `allowedOrigins` | Tableau des valeurs Origin des pages autorisées. Vide par défaut. Au plus 64 entrées de 2048 octets chacune |

L’identifiant Origin réunit le schéma, l’hôte et le port de la page, par exemple `asset://main` ou `http://localhost:5173`. La liste des origines autorisées exige une correspondance exacte. Les chemins, les paramètres de requête, les caractères génériques et `null` sont interdits.

À sa création, le serveur n’écoute pas encore. Enregistrez les gestionnaires avec `attach()` avant d’appeler `listen()`. Un seul ensemble de gestionnaires peut être enregistré à la fois par serveur. Si `listen()` échoue en raison d’un conflit de port, résolvez le conflit et réessayez.

Les requêtes après `detach()` auront un code 503. En utilisant à nouveau `attach()`, on peut continuer à utiliser le même récepteur. Le serveur créé après la méthode `close()` ne peut pas être réutilisé ; il doit être créé à nouveau. L’annulation et l’arrêt peuvent être appelés à plusieurs reprises.

## Portée des connexions et authentification

Les clients attendus sont limités au loopback IPv4. Le loopback est une adresse qui se connecte à soi-même au sein du même environnement réseau. Veuillez spécifier `http://127.0.0.1:<port>` pour les clients externes. Ce service n'est pas disponible pour IPv6, LAN publique, serveurs de validation TLS ou OAuth. Dans les WSL ou les conteneurs, le point de connexion au loopback peut varier d'un ordinateur à l'autre.

| Utilisation | Configuration |
| --- | --- |
| Utilisé depuis la CLI du même PC | En général sans Bearer. Les requêtes sans Origin sont acceptées |
| Utilisé par les clients situés dans le CEF | `allowedOrigins` et ajouter la configuration du réseau externe mentionnée plus loin. |
| Seule l'utilisation est autorisée pour les clients situés à l'intérieur de CEF. | Définir le Bearer conservé par l'application. Le port TCP lui-même est également accessible par d'autres processus locaux. |
| Accès depuis CEF et de l’extérieur | Utiliser le même serveur. Si vous définissez le bearer, fournir la même valeur aux clients externes. |

Sans Bearer, on fait confiance au même processus local PC. Nous ne faisons pas non plus de distinction entre les connexions provenant d'autres utilisateurs d’OS. Host accepte uniquement `127.0.0.1:<port>` ou `localhost:<port>`. Les requêtes ayant Origin sont vérifiées dans la liste d'autorisation. Cependant, comme les programmes locaux peuvent envoyer n'importe quel header, cette vérification n'est pas une étape de validation du processus.

Pour valider le bearer, générez et conservez un jeton difficile à déduire dans l'application, puis transmettez-le à `bearerToken`. Les caractères utilisables sont du format b64token selon la RFC 6750, c'est-à-dire de 1 à 4096 caractères ASCII. Par exemple, on peut le générer avec `crypto.randomUUID()`. Le client HTTP envoie `Authorization: Bearer <token>`. Pour les requêtes frauduleuses ou non soumises, il retourne 401 et `WWW-Authenticate: Bearer`. Ne incluez pas le jeton dans les URL ou les logs.

Il n’est pas possible de considérer toutes les requêtes sans origine comme provenant de la CLI. Il arrive que l'Origin ne soit pas attribué lors de la récupération des images par le navigateur ou de la navigation. Ne définissez pas de changement de statut pour GET/HEAD, utilisez être bearer ou des vérifications supplémentaires en fonction de l'utilisation de l'application. [Règles d’ajout de l’en-tête Origin dans le standard Fetch](https://fetch.spec.whatwg.org/#append-a-request-origin-header)

### Connexion depuis CEF

En plus de l'écoute côté `allowedOrigins`, la communication externe côté `muon.json` est autorisée. Voici la configuration pour se connecter au serveur spécifié depuis `asset://main`.

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "http://127.0.0.1:8765/**",
      "ws://127.0.0.1:8765/**"
    ],
    "localAccess": {
      "loopbackOrigins": [{ "scheme": "asset", "domain": "main" }]
    }
  }
}
```

`loopbackOrigins` est la désignation de la page d’origine de connexion. Si vous autorisez l’Origin pour développement, veuillez le distinguer des paramètres de l’application produit. [Configurations de réseau externe](./external-network.md)

La vérification préalable de CORS, qui est une requête OPTIONS, est validée et répondée par la partie native, sans appeler le gestionnaire de l'application. Pour la vérification préalable, aucune requête Bearer n'est demandée, et la validation est appliquée comme d'habitude pour la requête principale. Il est impossible de superposer l'autorisation CORS à la réponse de l'application. Ce mode de fonctionnement ne prend pas en charge le CORS avec `credentials: "include"` utilisant des cookies.

## Réponses HTTP et événements envoyés par le serveur (SSE)

On passe la requête standard à `fetch`, et on reçoit la réponse standard. En plus de JSON et de formats binaires, on peut utiliser des réponses séquentielles où `ReadableStream<Uint8Array>` constitue le contenu du message. SSE est un système qui envoie des événements sous forme texte de manière séquentielle en réponse à `Content-Type: text/event-stream`. L'exemple suivant est utilisé à la place de `attach()` dans l'exemple de démarrage.

```ts
const encoder = new TextEncoder();
const binding = await server.attach({
  fetch: () => {
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(encoder.encode('data: {"ready":true}\n\n'));
        controller.close();
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
    });
  },
});
```

Pour les émissions de longue durée, ajoutez des données en fonction des événements de l'application, et désactivez également l'abonnement lors de l'arrêt. muon lit les flux en fonction de l'avancement du transfert, et ne stocke pas les données non transmises de manière illimitée sur le côté natif. Gérez également la file d'attente de l'application elle-même en utilisant `pull()` ou `desiredSize`.

Pour les exceptions du handler avant le début de la réponse, on renvoie 500. En cas d'erreur de flux après le début, la communication est interrompue. Les dysfonctionnements de communication détectés, les annulations de registre et les arrêts sont effectués en utilisant le signal de demande, et le lecteur du flux de réponse est annulé. Le traitement asynchrone spécifique à l'application doit s'arrêter en fonction du signal. Seul le signal EOF de la partie réceptrice de TCP ne permet pas de distinguer les clients qui attendent une réponse ; il peut arriver que la détection de coupure avec un flux sans communication soit retardée.

HTTP traite une seule requête par connexion, et les fonctionnalités comme keep-alive ou pipelining ne sont pas disponibles. Il n'y a pas non plus de compatibilité directe avec `http.Server` de Node.js et Express.

## WebSocket

Enregistrez le handler pour le même `attach()` dans le `websocket`. `fetch` est également obligatoire. Voici un exemple où la connexion est autorisée uniquement avec `/echo`, au lieu de `attach()` dans l'exemple de démarrage.

```ts
await server.attach({
  fetch: () => new Response("Not Found", { status: 404 }),
  websocket: {
    accept: (request) => new URL(request.url).pathname === "/echo" ? {} : false,
    message: async (socket, data) => {
      await socket.send(data);
    },
  },
});
```

| Gestionnaire | Comportement |
| --- | --- |
| `accept(request)` | Renvoyez `false` pour refuser avec le code 403, `{}` pour accepter ou `{ protocol: "chat" }` pour choisir un protocole proposé par le client. |
| `open(socket)` | Après la connexion établie, appelé avant le premier message. À choisir. |
| `message(socket, data)` | Le texte est reçu sous forme de string, le binary sous forme d’Uint8Array. Choix libre. |
| `close(socket, event)` | Appel une fois à la fin. L'événement est `{ code, reason, wasClean }`. Optionnel. |

Les gestionnaires de connexion possèdent `id`, `request`, `protocol`, `send(data)`, `close(code?, reason?)`. `request` est l’objet identique à `accept`. Il est possible de consulter le chemin de la source de connexion ou l’Origin. signal annule la connexion lors de la détection de la coupure. L’Authorization du bearer et les informations de qualification spécifiques sont exclues de cette requête.

Les Promises `open` et `message` attendent dans l'ordre pour chaque connexion. D'autres connexions peuvent être traitées en parallèle. `send()` appelle après avoir attendu le message précédent, et la fin de l'opération indique que l'OS a accepté le message. La réception et le traitement du message de l'autre partie ne sont pas garantis. Les exceptions de handler se terminent avec 1011.

Même pendant l'exécution du gestionnaire, la réception avance d'un étape. Si aucun données n'est reçu, le gestionnaire détecte une fin ou une erreur du TCP et annule l'opération en envoyant un signal. Si des données ont déjà été reçues, le traitement des données reçues doit attendre la fin du gestionnaire. Par conséquent, la détection des coupures ultérieures peut être retardée. Les délais de traitement nécessaires doivent être définis par l'application.

La valeur par défaut de `close()` est code 1000, avec une raison vide. Le Promise se termine après l'envoi du cadre close, sans attendre la réponse de l'autre partie. Si le processus ne se termine pas dans un délai de 5 secondes, la communication est interrompue. Les valeurs valables sont celles comprises entre 1000 et 1011, à l'exclusion des valeurs 1004, 1005 et 1006, ainsi que les valeurs entre 3000 et 4999. La raison ne peut pas dépasser 123 octets en UTF-8. Les valeurs 1012 et 1014 ne sont pas prises en charge. [Validation du code de fermeture dans la version de Wslay utilisée](https://github.com/tatsuhiro-t/wslay/blob/release-1.1.1/lib/wslay_event.c#L554-L558)

Répond à ping pour pong, division de cadre, vérification du texte en UTF-8. Pas de compression ou d'extension fournie. Les notifications de coupure sans acceptation correcte de peer close se traduisent par code 1006, raison vide, `wasClean: false`. Code 1005 indique qu'il n'y avait pas de code pour peer close, et aucun de ces codes ne peut être utilisé pour l'envoi.

### Authentification WebSocket depuis un navigateur

S'il n'y a pas de Bearer, on peut utiliser le `new WebSocket(url)` standard. Si Bearer est présent, deux protocoles spécifiques sont fournis pour les API de navigateurs qui ne peuvent pas spécifier de header Authorization arbitraire. [Interface standard WebSocket](https://websockets.spec.whatwg.org/#the-websocket-interface)

```ts
const credential = "muon.bearer." + btoa(token)
  .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const socket = new WebSocket("ws://127.0.0.1:8765/echo", [
  "muon.auth",
  credential,
]);
```

`token` est le Bearer de lASCII configuré sur le serveur. Après vérification côté natif, les candidats aux informations d'identification sont retirés de la tête qui les transmet à l'application. Il ne le retourne pas non plus comme protocol de réponse. Si l'application ne sélectionne pas protocol, choisissez `muon.auth`. Si vous choisissez un autre protocol, veuillez également le prendre en compte par le client. Les clients externes peuvent utiliser l'Authorization standard, mais l'utilisation combinée des deux méthodes de validation est refusée.

## Exposer des outils MCP

Le traitement des requêtes spécifiques à MCP est configuré à l’échelle de l’application. Voici un exemple utilisant le SDK TypeScript 2.3.1 et Zod 4.6.7 que nous avons testés. [Serveur du SDK conforme aux standards du Web](https://ts.sdk.modelcontextprotocol.io/v2/serving/web-standard.html)

```sh
npm install @modelcontextprotocol/server@2.3.1 zod@4.6.7
```

```ts
import { createServer } from "muon:server";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

let value = "initial";
const handler = createMcpHandler(() => {
  const mcp = new McpServer({ name: "muon-app", version: "1.0.0" });
  mcp.registerTool("read_state", {
    description: "Read the current application value.",
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true },
  }, async () => ({ content: [{ type: "text", text: value }] }));
  mcp.registerTool("write_state", {
    description: "Set the application value.",
    inputSchema: z.object({ value: z.string().max(4096) }),
  }, async (input) => {
    value = input.value;
    return { content: [{ type: "text", text: value }] };
  });
  return mcp;
}, { responseMode: "sse" });

const server = await createServer({
  name: "mcp", port: 8765, allowedOrigins: ["asset://main"],
});
await server.attach({
  fetch: async (request) => new URL(request.url).pathname === "/mcp"
    ? await handler.fetch(request)
    : new Response("Not Found", { status: 404 }),
});
await server.listen();
```

Cet SDK crée un serveur MCP pour chaque demande, de sorte que l'état de l'application est conservé en dehors de la factory. À la fin, on appelle `await server.close()` et `await handler.close()`. Le mode de MCP est Streamable HTTP, et il ne s'agit pas d'une connexion WebSocket universelle.

Les exemples de configuration du Codex sont les suivants. Si le bearer est activé, ajoutez `bearer_token_env_var = "MUON_MCP_TOKEN"` au même champ, et définissez le token dans la variable d'environnement du même nom. La configuration de validation du côté client est également appliquée lors de l'exécution de l'outil. [Configuration de MCP du Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

```toml
[mcp_servers.muon_app]
url = "http://127.0.0.1:8765/mcp"
```

Voici un exemple de registration sans authentification avec le Claude Code : Si vous utilisez le bearer, vous pouvez spécifier Authorization dans l'élément `headers` de l'HTTP. [Configuration MCP du Code Claude](https://code.claude.com/docs/en/mcp)

```sh
claude mcp add --transport http muon-app http://127.0.0.1:8765/mcp
```

Dans le SDK client de CEF et Codex CLI 0.163.0, nous avons vérifié la récupération et l'actualisation des états avec et sans bearer. Les clients intégrés dans CEF ont spécifié MCP 2026-07-28, et nous avons également vérifié les négociations de méthode ancienne avec les clients externes. La vérification de la connexion réelle avec Claude Code a été omise. Ce n'est pas une preuve de compatibilité avec toutes les fonctionnalités SDK ou avec les versions futures.

## Durée de vie et limites

Le serveur appartient à la page d'origine. Il s'arrête lors de la transition de l'écran MPA, du redémarrage, de la destruction de la frame, ou de la fin de l'application fenêtre. La configuration de maintien des pages dans un SPA peut être utilisée de manière continue, mais il n'y a pas de spécification pour étendre la durée de vie de l'application dans son ensemble.

Lors de la désinscription, une réponse 503 est envoyée aux demandes effectuées avant le début de la réponse. Les connexions HTTP et SSE en cours ainsi que les connexions WebSocket sont également interrompues. Les anciennes demandes ne sont pas renvoyées pour une nouvelle inscription. Il peut arriver que la communication soit interrompue immédiatement après la mise à jour de l'application. Par conséquent, veuillez prendre des mesures pour éviter des actions redondantes en renouvelant les tentatives.

| Élément | Limite |
| --- | --- |
| Serveurs | 32 par application |
| Connexions et requêtes en attente | 32 par serveur |
| Corps de la requête HTTP | 1 MiB |
| En-têtes de requête HTTP | 32 KiB sur le réseau, jusqu’à 128 en-têtes. La cible de la requête est limitée à 8 KiB |
| Requête HTTP complète | 1 MiB + 64 KiB, corps et métadonnées compris |
| Corps de la réponse HTTP | Envoi en flux sans limite de taille totale |
| Message WebSocket | 1 MiB dans chaque sens |
| File d’attente d’envoi WebSocket | 1 MiB, jusqu’à 128 messages |
| Messages WebSocket conservés par opération de réception | 1 MiB, jusqu’à 32 messages |

Il n’existe pas de délai de validité automatique pour les requêtes HTTP ou les gestionnaires d’applications. Les délais nécessaires et les envoi périodiques doivent être définis par l’application elle-même. En cas de dépassement de la limite, la requête sera rejetée ou la connexion sera interrompue.
