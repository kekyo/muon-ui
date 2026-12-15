# Servidores HTTP y WebSocket locales

En la versión de muon con CEF, una aplicación puede usar `muon.server` para iniciar un servidor HTTP y WebSocket accesible desde el mismo equipo. El código JavaScript del navegador procesa las solicitudes y el componente nativo gestiona las conexiones y la autenticación. No hace falta un entorno de ejecución de Node.js. Esta función no está disponible en Android.

MCP es un protocolo que permite ofrecer información y operaciones de una aplicación a clientes de modelos de lenguaje (LLM). Si conectas al servidor un SDK de MCP compatible con el navegador, puedes controlar la aplicación en ejecución desde herramientas como Codex. También puedes limitarte a una API HTTP convencional o a WebSocket.

## Iniciar un servidor HTTP

Añade `muon.server.createServer` a los permisos de los plugins. En modo validate, importa la función desde `muon:server`. En modo simple, usa `window.muon.server.createServer`. [permisos de los plugins](./muon-plugins.md)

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

`8765` y `/status` son ejemplos. Elige el puerto y la ruta para tu aplicación. Llama a `detach()` y `close()`, que aparecen al final del ejemplo, cuando quieras detener el servidor.

| Opción de creación | Descripción |
| --- | --- |
| `name` | Nombres no vacíos que no se repitan en la misma página. Con formato UTF-8, hasta 128 bytes de tamaño. |
| `port` | Puertos especificados entre 1025 y 65535. No está disponible la asignación dinámica de puertos. |
| `host` | Valor predeterminado `127.0.0.1`. Solo se admite `127.0.0.1` |
| `bearerToken` | Token compartido opcional. Si se omite, se desactiva la autenticación Bearer |
| `allowedOrigins` | Lista de valores Origin de las páginas permitidas. Vacía por defecto. Hasta 64 entradas de 2048 bytes cada una |

Origin identifica la combinación de esquema, host y puerto de una página, por ejemplo `asset://main` o `http://localhost:5173`. La lista de permisos exige coincidencias exactas. No admite rutas, consultas, comodines ni `null`.

El servidor no empieza a escuchar al crearlo. Registra los manejadores con `attach()` y luego llama a `listen()`. Solo puedes registrar un conjunto de manejadores a la vez por servidor. Si `listen()` falla porque el puerto está ocupado, resuelve el conflicto y vuelve a intentarlo.

`detach()` La solicitud posterior será la número 503. Si se vuelve a utilizar `attach()`, se podrá seguir utilizando el mismo dispositivo de recepción. `close()` Los servidores posteriores no pueden ser reutilizados; es necesario crearlos nuevamente. Las operaciones de desactivación y detención pueden realizarse repetidamente.

## Alcance de las conexiones y autenticación

Las conexiones se limitan al IPv4 en modo loopback. El loopback es una dirección que se utiliza para conectarse a uno mismo dentro del mismo entorno de red. Para los clientes externos, se debe especificar el valor `http://127.0.0.1:<port>`. No es compatible con IPv6, LAN público, TLS ni servidores de autenticación OAuth. En WSL y contenedores, puede haber diferentes direcciones de loopback en el mismo ordenador.

| Uso | Configuración |
| --- | --- |
| Se puede utilizar desde la CLI del mismo PC. | Normalmente sin Bearer. Se aceptan solicitudes sin Origin |
| Utilizado por los clientes dentro de CEF. | Se añaden los valores de `allowedOrigins` y las configuraciones de red orientadas hacia el exterior, que se describirán más adelante. |
| Se permite el uso de esta herramienta únicamente para los clientes que se encuentran dentro del CEF. | Se establece el valor “Bearer” que será mantenido por la aplicación. El puerto TCP, por su parte, puede ser conectado también por otros procesos locales. |
| Acceso desde dentro y fuera de CEF | Se utiliza el mismo servidor. Si se configura el atributo “Bearer”, se debe pasar el mismo valor a los clientes externos. |

Sin el atributo “Bearer”, se confía en que el mismo proceso local, que es el mismo “PC”, será confiable. Tampoco se hace distinción entre las conexiones provenientes de otros usuarios con sistema operativo diferente. Host solo acepta los valores `127.0.0.1:<port>` o `localhost:<port>`. Las solicitudes que tienen Origin, en cambio, se someten a una verificación para ver si están en la lista de permitidos. Sin embargo, los programas locales pueden enviar cualquier tipo de encabezado. Por lo tanto, esta verificación no constituye una forma de autenticación del proceso.

Para activar el “Bearer”, es necesario generar y almacenar un token que sea difícil de adivinar por parte del sistema. Este token se pasa a través de `bearerToken`. Los caracteres que pueden utilizarse son aquellos en formato b64token, según lo definido en la norma RFC 6750. Se trata de caracteres ASCII, con un rango de 1 a 4096 caracteres. Por ejemplo, se puede generar con `crypto.randomUUID()`. El cliente HTTP envía el valor `Authorization: Bearer <token>`. Para las solicitudes incorrectas o no presentadas, se devuelve el código 401 y el valor `WWW-Authenticate: Bearer`. Por favor, no incluya los tokens en las URL ni en los registros.

No se puede considerar que todas las solicitudes que no tienen un “Origin” sean de origen CLI. En algunos casos, la herramienta “Origin” no se utiliza para la obtención de imágenes o para la navegación a través de la página web. No se deben asignar cambios de estado a las opciones GET o HEAD. Para el uso de la aplicación, se deben utilizar las opciones “Bearer” u otras opciones adicionales para realizar las verificaciones necesarias. [Reglas para añadir Origin en Fetch Standard](https://fetch.spec.whatwg.org/#append-a-request-origin-header)

### Conexión desde CEF

Además de permitir la comunicación hacia el lado receptor `allowedOrigins`, también se permite la comunicación hacia el lado `muon.json`. A continuación, se muestra la configuración para conectarse al servidor mencionado en `asset://main`.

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

`loopbackOrigins` Se refiere a la página de origen de la conexión. Si se permite el uso de Origin para fines de desarrollo, asegúrese de distinguirlo de la configuración de la aplicación de producto. [Configuración de la red externa](./external-network.md)

El código nativo valida las solicitudes OPTIONS de comprobación previa de CORS y responde sin llamar al manejador de la aplicación. La comprobación previa no exige un token Bearer. La solicitud real sí se autentica de la forma habitual. Las respuestas de la aplicación no pueden modificar los permisos de CORS. No se admite CORS con cookies mediante `credentials: "include"`.

## Respuestas HTTP y eventos enviados por el servidor (SSE)

A la función `fetch` se le pasa el objeto Request estándar, y se devuelve el objeto Response estándar. Además de JSON y formato binario, también se puede utilizar respuestas secuenciales que consisten en un `ReadableStream<Uint8Array>`. SSE es un método que envía los eventos en formato de texto, de forma secuencial, a cambio de una respuesta con el encabezado `Content-Type: text/event-stream`. El siguiente ejemplo se utiliza en lugar de la función `attach()` que se utiliza en el caso de inicio.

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

En las transmisiones de larga duración, se agregan datos en función de los eventos del aplicativo. Al finalizar la transmisión, también se debe cancelar la suscripción. muon lee los datos en el flujo de datos, pero no almacena los datos no transmitidos de forma ilimitada en el lado nativo. También, el aplicativo debe utilizar `pull()` y `desiredSize` para controlar su propia cola de espera.

Para las excepciones del manejador que no han comenzado a procesarse aún, se devuelve el valor 500, que es un valor generalmente utilizado. En caso de errores de flujo después del inicio, la comunicación se interrumpe. Las fallas en las comunicaciones detectadas, así como las cancelaciones de registros y las interrupciones de las transmisiones, causan que la solicitud signal sea abortada. Además, se cancela el reader asociado al flujo de respuestas. El procesamiento asincrónico propio de la aplicación debe detenerse en función de los “signales” emitidos por la misma. El hecho de que el receptor de TCP detecte únicamente el “EOF” no es suficiente para distinguir entre los clientes que están esperando una respuesta y aquellos que no envían ningún dato. Esto puede causar que la detección de la interrupción del flujo de datos se retrase.

HTTP procesa una sola solicitud por conexión. No ofrece funciones como keep-alive ni pipelineing. Tampoco existe compatibilidad directa entre `http.Server` de Node.js y Express.

## WebSocket

Se registra un manejador en el mismo `attach()`, pero en el `websocket`. También es necesario utilizar `fetch`. A continuación, se muestra un ejemplo de cómo permitir la conexión utilizando solo `/echo`, en lugar de `attach()`.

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

| Manejador | Comportamiento |
| --- | --- |
| `accept(request)` | Devuelve `false` para rechazar con 403, `{}` para aceptar o `{ protocol: "chat" }` para seleccionar un protocolo ofrecido por el cliente. |
| `open(socket)` | Después de que se establece la conexión, se realiza una llamada antes del primer mensaje que se envíe. Es opcional. |
| `message(socket, data)` | El texto se recibe como un string, mientras que los datos binarios se reciben como un Uint8Array. Es opcional. |
| `close(socket, event)` | Se llama una vez al final del proceso. El evento es `{ code, reason, wasClean }`. Se puede elegir libremente. |

Los manejadores de conexión tienen los valores `id`, `request`, `protocol`, `send(data)` y `close(code?, reason?)`. El valor `request` es el mismo objeto que el valor `accept`. Se puede referenciar al camino de conexión o a la ubicación de origen. El signal se detiene en el momento en que se detecta una conexión interrumpida. La Autorización y las credenciales especiales del portador se eliminan de esta solicitud.

Los Promise `open` y `message` esperan en orden, por cada conexión separadamente. Otras conexiones pueden procesarse de forma paralela. `send()` espera a que se complete el envío anterior antes de realizar el siguiente. La finalización del proceso está indicada por el OS. No se garantiza que el otro lado complete su proceso de recepción y procesamiento. En caso de excepciones, se corta la conexión con el número 1011.

Durante la ejecución del manejar, se continúa recibiendo datos. Si no hay datos disponibles, se detecta que el TCP ha terminado su proceso o se produce algún error, y se procede a abortar el proceso. Si ya se han recibido datos, se espera a que el manejar termine para poder procesarlos. Esto puede causar retrasos en la detección de cortes posteriores. Los plazos de procesamiento necesarios deben establecerse en el lado del aplicativo.

El valor predeterminado de `close()` es 1000. El motivo es “vacío”. El Promise se completa después de enviar el frame “close”; no espera a que el otro partecipante responda. Si no se completa en 5 segundos, la comunicación se interrumpe. Los valores válidos para “code” son aquellos que se encuentran entre 1000 y 1011, excluyendo los valores 1004, 1005 y 1006. También son válidos los valores entre 3000 y 4999. El motivo puede tener un tamaño máximo de 123 bytes, en formato UTF-8. No se aceptan los valores 1012 y 1014. [Validación del código de cierre en la versión de Wslay utilizada](https://github.com/tatsuhiro-t/wslay/blob/release-1.1.1/lib/wslay_event.c#L554-L558)

Es compatible con “pong” en “ping”, división de cuadros, y verificación de texto en formato UTF-8. No ofrece soporte para compresión o extensión de archivos. Las notificaciones de conexión interrumpida, sin que se haya recibido el código de cierre del peer, se representan como código 1006, sin motivo específico, y con el mensaje `wasClean: false`. El código 1005 indica que no se recibió ningún código para el cierre del peer. Ninguno de estos códigos puede utilizarse para la transmisión de datos.

### Autenticación de WebSocket desde el navegador

Si no se especifica un “Bearer”, se puede utilizar el formato estándar `new WebSocket(url)`. Si se especifica un “Bearer”, se proporcionan dos protocolos especiales para aquellos navegadores que no pueden especificar ningún encabezado de autorización. [Interfaz estándar de WebSocket](https://websockets.spec.whatwg.org/#the-websocket-interface)

```ts
const credential = "muon.bearer." + btoa(token)
  .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const socket = new WebSocket("ws://127.0.0.1:8765/echo", [
  "muon.auth",
  credential,
]);
```

`token` Se trata de los datos ASCII que se configuran en el servidor. Después de verificarlos en el lado nativo, se eliminan de la cabecera que contiene las credenciales candidatas. Tampoco se utiliza este valor como protocolo en la respuesta. Si la aplicación no selecciona ningún protocolo, se utiliza `muon.auth`. Si se elige otro protocolo, se deben incluir también esos protocolos como candidatos. Los clientes externos pueden utilizar el protocolo normal de autorización, pero se rechaza la combinación de ambos métodos de autenticación.

## Exponer herramientas de MCP

El procesamiento de las solicitudes, específicamente aquellas relacionadas con MCP, se realiza en el lado del aplicativo. A continuación, se muestra un ejemplo que utiliza el SDK TypeScript 2.3.1 y Zod 4.6.7, que hemos verificado. [Servidor del SDK compatible con los estándares web](https://ts.sdk.modelcontextprotocol.io/v2/serving/web-standard.html)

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

Este SDK permite crear servidores MCP según las necesidades de cada caso. Por lo tanto, el estado de la aplicación se mantiene fuera de la fábrica. Al finalizar, se realizan los llamados a `await server.close()` y `await handler.close()`. El método de comunicación utilizado por MCP es Streamable HTTP; no se trata de una conexión WebSocket generalizada.

Los ejemplos de configuración del Codex son los siguientes. Si se activa la opción “Bearer”, se debe agregar el parámetro `bearer_token_env_var = "MUON_MCP_TOKEN"` al mismo campo, y se establece el token correspondiente a la variable de entorno con el mismo nombre. La ejecución de la herramienta también se lleva a cabo con la configuración de autorización del lado del cliente. [Configuración de MCP en el Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

```toml
[mcp_servers.muon_app]
url = "http://127.0.0.1:8765/mcp"
```

El ejemplo de registro sin autenticación en Claude y Code es el siguiente: Cuando se utiliza “Bearer”, se puede especificar “Authorization” en el parámetro `headers` de la solicitud HTTP. [Configuración de MCP en el Claude Code](https://code.claude.com/docs/en/mcp)

```sh
claude mcp add --transport http muon-app http://127.0.0.1:8765/mcp
```

En el SDK de CEF y en la versión 0.163.0 de Codex CLI, se ha verificado cómo se obtienen y actualizan los datos en ambos casos, tanto cuando se utiliza el token “Bearer” como cuando no se utiliza. Los clientes dentro de CEF utilizan la fecha 2026-07-28 como parámetro. También se ha comprobado cómo se manejan las comunicaciones con clientes externos, siguiendo los métodos antiguos. La verificación de conexión real con Claude Code se ha omitido. Esto no implica que todas las funciones del SDK sean compatibles con las versiones futuras.

## Ciclo de vida y límites

El servidor pertenece a la página de origen de la que proviene. Se detiene debido a los cambios de pantalla en el MPA, al reencuentro, al eliminación de los “frame”, o al cierre de la aplicación de ventana. La configuración que permite mantener las páginas en el SPA puede seguir utilizándose. Sin embargo, no existe ninguna indicación que permita extender la vida útil de la aplicación en su totalidad.

Al cancelar la registración, se devuelve el código 503 a las solicitudes que aún no han recibido respuesta. Además, se cortan las conexiones HTTP y SSE, así como las conexiones WebSocket que ya están en curso. Las solicitudes antiguas no se reenvían para una nueva registración. También puede ocurrir que la comunicación se interrumpa justo después de que se complete la actualización de la aplicación. Por lo tanto, es necesario que la aplicación se encargue de evitar que se realicen operaciones duplicadas mediante intentos repetidos.

| Elemento | Límite |
| --- | --- |
| Servidores | 32 por aplicación |
| Conexiones y solicitudes pendientes | 32 por servidor |
| Cuerpo de la solicitud HTTP | 1 MiB |
| Cabeceras de la solicitud HTTP | 32 KiB en la transmisión, hasta 128 cabeceras. El destino de la solicitud admite hasta 8 KiB |
| Solicitud HTTP completa | 1 MiB + 64 KiB, incluidos el cuerpo y los metadatos |
| Cuerpo de la respuesta HTTP | Transmisión en flujo sin límite de tamaño total |
| Mensaje WebSocket | 1 MiB en cada dirección |
| Cola de envío de WebSocket | 1 MiB, hasta 128 mensajes |
| Mensajes WebSocket almacenados por operación de recepción | 1 MiB, hasta 32 mensajes |

No existen plazos de ejecución automáticos para las solicitudes HTTP ni para los manejadores de aplicaciones. Los plazos necesarios y los envíos periódicos deben ser configurados por parte de la aplicación. Si se supera el límite de tiempo establecido, se rechazará la solicitud o se interrumpirá la conexión.
