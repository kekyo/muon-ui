# Servicios en segundo plano

El servicio muon es una unidad de ejecución que permite que los procesos necesarios continúen en ejecución, incluso después de cerrar la pantalla. En las versiones de CEF para Linux y Windows, se puede elegir entre los métodos de implementación: nativo, QuickJS o Node.js. En la versión para Android, se pueden utilizar tanto el método nativo como QuickJS.

| `runtime` | Implementación y funciones disponibles | Backends compatibles |
| --- | --- | --- |
| `native` | C/C++ y SDKs para servicios públicos | CEF・Android |
| `quickjs` | JS/TS, y los plugins nativos que el aplicativo haya permitido explícitamente. | CEF・Android |
| `node` | API incorporados en JS/TS y Node.js; dependen de npm. | CEF |

Los servicios se registran con un nombre en `muon.json`. Se pueden registrar varios servicios en la misma aplicación. Se puede obtener el nombre del servicio a través de la pantalla y luego se puede llamar al método correspondiente. El período entre el inicio y el cierre de un servicio se denomina una “generación de ejecución”. Los servicios cuyas configuraciones permanentes son activas (`autostart`) continuarán ejecutándose incluso después de que la pantalla libera la referencia al servicio. No es posible que la pantalla se cierre simplemente al finalizar el servicio.

Puede probar cómo guardar los textos desde la pantalla, y luego volver a abrir la página para leerlos nuevamente, utilizando [Crear un servicio de notas con QuickJS](quickjs-service-tutorial.md).

## Cuándo usar un Web Worker, un Service Worker o un servicio de muon

Un [Web Worker](https://developer.mozilla.org/es/docs/Web/API/Web_Workers_API/Using_web_workers) ejecuta cálculos en un hilo independiente para que la interfaz siga respondiendo. Aquí, Web Worker se refiere a un worker dedicado que crea una página.
Un [Service Worker](https://developer.mozilla.org/es/docs/Web/API/Service_Worker_API) registrado en el navegador puede atender las solicitudes de las páginas.
Un servicio de muon se ejecuta en un proceso independiente de la interfaz.

| Opción | Ejemplo de uso | Cómo se inicia | Al cerrar la última página |
| --- | --- | --- | --- |
| Web Worker | Calcular totales a partir de muchos datos | La página llama a `new Worker(...)` | Se detiene al cerrar la página que lo creó. |
| Service Worker | Responder sin conexión con datos de la caché | Se produce un evento como `fetch` | El registro se conserva. Si el worker se detiene, [el siguiente evento lo vuelve a iniciar](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope). |
| Servicio de muon | Comunicarse con un dispositivo conectado | La página llama a `acquire(id)` o el servicio se inicia automáticamente | Normalmente se detiene. Sigue en ejecución si `autostart` está activado. |

> En Android se aplican los [requisitos de los servicios en primer plano](#requisitos-de-ejecución-en-android).

Imagina, por ejemplo, una aplicación que te permite escribir notas y enviarlas por lotes a un servidor. Veamos cómo hacer que, incluso después de cerrar la ventana, la aplicación siga enviando las notas pendientes de una en una y recibiendo notas nuevas de otras aplicaciones del mismo equipo.

### Seguir enviando notas después de cerrar la ventana

Si un Web Worker envía las notas de una en una y cierras la página durante el envío de la primera, no podrá empezar a enviar la segunda.

Para encargarle el envío a un servicio de QuickJS, autoriza el destino en [`io.http.origins`](#archivos-http-y-servidor-local-en-los-servicios) y pasa todas las notas al servicio de una sola vez.
Haz que el servicio llame a [`context.retainWork()`](#referencias-e-inicio-automático) antes de confirmar a la página que ha aceptado el envío. A partir de ese momento puedes cerrar la ventana y el servicio seguirá enviando las notas restantes, incluso con `autostart` desactivado.
Al terminar, llama a la función que devolvió `context.retainWork()`, tanto si el envío tuvo éxito como si falló.

### Recibir notas de otra aplicación en el mismo equipo

El [evento `fetch`](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/fetch_event) de un Service Worker permite gestionar solicitudes del navegador. Las solicitudes HTTP que envía directamente otra aplicación no generan ese evento.

Activa `autostart` y concede el permiso `io.server.listen` al servicio de muon. Al iniciar el servicio, abre un puerto en `127.0.0.1` con [`context.server.listen()`](#archivos-http-y-servidor-local-en-los-servicios). El servicio podrá seguir aceptando conexiones cuando cierres la ventana.
Por ejemplo, puede tomar el cuerpo de una solicitud `POST` como una nota nueva.

## Tu primer servicio en TypeScript

Se agrega el SDK a las aplicaciones existentes que utilizan muon. Para compilar servicios basados en QuickJS y Node.js, se requiere Vite 8 o posterior.

```bash
npm install -D muon-plugin-sdk
```

Se crea `services/echo.ts`. `interface` es un método que puede ser llamado, además de definir los parámetros y los tipos de los valores devueltos por el método. También se definen los eventos de notificación. `start` se llama cada vez que se inicia un servicio, y devuelve la implementación del método, así como los procedimientos de finalización.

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

Se añade al punto `muon.json`. Si se omite el punto `autostart`, la ejecución se realizará únicamente durante el tiempo en que se obtiene la información desde la pantalla.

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

Se compila la aplicación, que incluye los servicios necesarios. Luego, se ejecuta el archivo de arranque en el destino deseado.

```bash
npx muon build --target linux-amd64
```

Para Windows, se debe especificar `windows-amd64` o `windows-i686`. Para Android, se debe especificar `android`. En el caso de Android, se instalará el archivo APK generado. Durante el desarrollo de CEF, se puede ejecutar el mismo conjunto de servicios desde `npx muon run` o `npx vite`. En Vite, también se reflejan los cambios en los servicios. Para más detalles, consulte [Inicio y actualización durante el desarrollo](#inicio-y-actualización-durante-el-desarrollo).

En la pantalla, se obtiene la referencia necesaria para poder llamar al método correspondiente. Una vez que se utiliza ese método, se libera la referencia obtenida.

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

En modo `validate`, concede al código que llama el permiso `muon.services.*` mediante la configuración habitual de los plugins e importa funciones como `acquire` desde `muon:services`. La definición del servicio y los permisos de la interfaz se configuran por separado.

## Convertir un servicio QuickJS en un proyecto npm

Para gestionar las relaciones de dependencia entre los servicios, en el `muon.json` del aplicativo se deben especificar `project` y `entry`. `project` representa la ruta relativa desde el directorio `muon.json`, mientras que `entry` es la ruta relativa desde el proyecto en cuestión. En los servicios en los que solo se especifica `entry`, la ubicación de `muon.json` se considera como el punto de referencia.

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

En los ejemplos que se incluyen en el SDK, se encuentran las relaciones de dependencia, los archivos de bloqueo, las verificaciones de tipos y las configuraciones de Vitest. Estos ejemplos pueden ser copiados desde el SDK instalado en la aplicación, y luego probados en la carpeta donde se encuentran los servicios de la aplicación. Al volver al directorio raíz de la aplicación, se pueden utilizar las mismas definiciones en `npx muon run`, `npx vite dev` y `npx muon build --target linux-amd64`.

```sh
mkdir -p services
cp -R node_modules/muon-plugin-sdk/examples/services/quickjs-project services/worker
cd services/worker
npm install
npm run typecheck
npm test
```

En los `compilerOptions` de `tsconfig.json`, se deben especificar los valores `"strict": true`, `"lib": ["ES2022"]` y `"types": ["muon-plugin-sdk/service-globals"]`. Los tipos de servicios pueden ser importados desde la carpeta `muon-plugin-sdk/services`. El creador resuelve las dependencias de npm utilizadas por el servicio, y las integra en el código de JavaScript. En QuickJS, es recomendable elegir aquellas dependencias que funcionen únicamente en JavaScript. Cuando se incluyen dependencias que requieren módulos integrados de Node.js o complementos nativos, se genera un error durante el proceso de compilación.

## Obtener el motivo de inicio y detención

Se llama a `start(context)` en cada nueva ejecución del servicio. `context.startReason` indica por qué se inició. Si la interfaz se vuelve a conectar mientras el servicio está activo, la misma instancia responde a las llamadas.

| Motivo del inicio | Evento |
| --- | --- |
| `acquire` | Obtención de referencias desde la pantalla |
| `app-start` | Se inicia mediante la configuración permanente al encender la aplicación. En Android, esto también incluye los casos en los que la aplicación se inicia con las mismas configuraciones, después de que el dispositivo se reinicie. |
| `login-autostart` | Se inicia desde el registro de inicio de sesión en la computadora. |
| `autostart-enabled` | Acciones realizadas para activar la configuración de permanencia durante el uso. |
| `development-update` | Actualizaciones en el servicio, en fase de desarrollo. |

Cuando comienza el proceso de detención, tanto `context.signal` como el `signal` asociado a la llamada en ejecución, son cancelados. La función `stop(info)` se llama una sola vez, en el caso de que la ejecución tenga éxito. La razón por la cual se realizó dicha llamada se almacena en el campo `info.reason`. Cuando se guarde el archivo mediante el proceso de finalización, por favor, indique `info.signal` como parámetro. Si se logra obtener un plazo, se puede ver el número de milisegundos restantes en `info.remainingMs`.

| Motivo de la detención | Evento |
| --- | --- |
| `reference-released` | Se liberó la última referencia. |
| `app-exit` | Se solicitó la terminación de todo el aplicativo. |
| `session-ending` | Se ha confirmado que la sesión de usuario del PC ha terminado, o bien, se ha recibido una notificación de cierre del dispositivo en el caso de Android. |
| `development-update`, `development-exit` | Actualizaciones en los servicios que se están desarrollando, o finalización de las órdenes de desarrollo. |
| `execution-timeout` | El sistema operativo ha notificado que el servicio ya no está disponible para su ejecución. |
| `host-stop` | El host recibió una solicitud de finalización general. |

Por ejemplo, se puede registrar por separado el momento en que el servicio se inicia al iniciar la sesión en el PC, y el momento en que se recibe la notificación de finalización de la sesión. En este caso, se especifica `read-write` para el parámetro `io.fs.data` del servicio. Para probar el inicio del servicio al iniciar la sesión, es necesario activar la configuración de mantenimiento del servicio.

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

En Windows y Linux, cuando se cancela la consulta de finalización de una sesión, el servicio continúa funcionando. En Linux, para que las notificaciones de sesión funcionen, es necesario que exista un portal de escritorio correspondiente. En Android, el host del servicio maneja las notificaciones recibidas por el host en ejecución. En casos de fallos o apagados del host, que impiden que el host pueda notificar la finalización, `stop` no se llama. [Notificación de finalización de Windows](https://learn.microsoft.com/en-us/windows/win32/shutdown/wm-endsession) [Notificaciones de sesiones en Linux](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Inhibit.html) [Notificación de finalización de Android](https://developer.android.com/reference/android/content/Intent#ACTION_SHUTDOWN)

## Archivos, HTTP y servidor local en los servicios

Para cada servicio, se permite utilizar las operaciones indicadas en `io` dentro de `muon.json`. Las permisos del panel de control no se transfieren. En el siguiente ejemplo, se permiten las operaciones de lectura y escritura en la zona reservada, la lectura de los valores iniciales dentro del proyecto, la comunicación HTTP con un único origen, y la espera en modo de bucle. El origen se define mediante una combinación de esquema, nombre del host y puerto.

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

- En `context.fs`, `readBytes` y `writeBytes` trabajan con `Uint8Array`, y `readText` y `writeText` con texto UTF-8. Los nombres de archivo son rutas relativas al área de almacenamiento. El área predeterminada `data` es privada del servicio. Las escrituras sustituyen el archivo de forma atómica. Si fallan antes de la sustitución, se conserva el contenido original. También se pueden utilizar `mkdir`, `list` y `rename`. El límite máximo para un archivo es de 1 MiB.
- Se lee los valores iniciales que se han asociado en `context.fs.readBytes('initial', { area: 'assets' })`. La clave de `assets` representa el nombre lógico, mientras que el valor es el archivo dentro del proyecto. Las áreas adicionales se designan en `fs.directories`, por separado, de la misma manera que en `{"path":"/absolute/path","access":"read"}`. `read-write` también permite la escritura de datos en dichas áreas. La API común rechaza cualquier ruta o enlace que se encuentre fuera de las áreas designadas.

  En el ejemplo del método “Volver a los valores iniciales”, se lee los archivos que forman parte del conjunto de archivos a incluir, y se reemplaza esos archivos por los archivos destinados únicamente al servicio. `context` es el parámetro de `start`, y `call` es el primer parámetro del método público.

  ```ts
  const initial = await context.fs.readBytes('initial', {
    area: 'assets',
    signal: call.signal,
  });
  await context.fs.writeBytes('state.bin', initial, { signal: call.signal });
  ```

- `context.http.request({ url, method, headers, body, responseType, signal })` devuelve los valores de `status`, así como los nombres en minúsculas de `headers` y `body`. Por defecto, este texto se convierte en un formato binario. Además, con `responseType: 'text'`, se convierte en texto en formato UTF-8. Los códigos 4xx y 5xx también pueden ser interpretados como respuestas HTTP. La redirección se realiza hasta cinco veces. Además, los destinos a los que se redirige el contenido también deben ser aquellos que estén permitidos. En HTTPS, se verifican los certificados y los nombres de los servidores mediante la configuración de confianza del sistema operativo. El texto de las solicitudes y respuestas tiene una longitud de 1 MiB cada uno. La cantidad máxima de solicitudes simultáneas es de 8 por generación. `timeoutMs` Se trata de un período de tiempo que incluye la redirección. El valor predeterminado es 30000; el rango de valores posibles es de 1 a 120000.

  Este método obtiene el estado de la solicitud mediante el método GET. Si el estado es 200, se devuelve el contenido de la solicitud como una cadena de texto. Si se especifica `errors: ['http-status']` en la declaración del método, cualquier otro estado se considerará como un error en la pantalla. Al probar esto, debemos reemplazar `url` por la URL real de la API, y especificar `io.http.origins` como origen de la solicitud. Cuando la pantalla cancela la solicitud, también se cancelan todas las solicitudes HTTP que hayan utilizado el mismo valor de `signal`.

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

- `context.server.listen({ name, port, fetch, websocket, allowedOrigins, bearerToken })` espera en el puerto 1025 de `127.0.0.1`, con una banda de ancho de 65535. `fetch` recibe las solicitudes de `method`, `url`, `headers` y `body`. A continuación, devuelve el estado de la solicitud, la cabecera, el texto o el contenido binario. Cuando se utiliza WebSocket, se recibe la conexión a través de `websocket.accept`, y se reciben cadenas de texto o datos binarios a través de `message`. El host verifica si “Host” y “Origin” son correctos. Si se especifica `bearerToken`, también se realiza la autenticación. El valor devuelto en `close()` se utiliza para cerrar la conexión. En los servicios de ejecución permanente, la recepción de datos continúa incluso después de cerrar la pantalla; la conexión se cierra cuando se detiene esa generación de servidores.

  A continuación, está el contenido de `start`. Se envía el texto de HTTP o los mensajes de WebSocket tal como son. Si se ejecuta `curl --data hello http://127.0.0.1:43123/` mientras el servicio está activo, la respuesta será `hello`. Si se conecta desde el navegador, por favor, especifique el origen de la página de conexión como `allowedOrigins`.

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

Cuando se conecta a un dispositivo que tiene la configuración “Bearer” mediante HTTP, se debe especificar `Bearer <token>` en el encabezado de autorización. En los clientes WebSocket del navegador, se debe especificar `muon.auth` como subprotokol, y también se debe especificar una cadena que contiene el token convertido a formato Base64URL, precedido por `muon.bearer.`. [Ejemplos de autenticación con WebSocket](local-server.md#autenticación-de-websocket-desde-el-navegador)

Los errores relacionados con las API comunes se pueden identificar en `isServiceIoError(error)`. Si `error.code` está prohibido, entonces ocurre `permission-denied`; si la validación de la certificación falla, ocurre `tls-error`; si el texto es demasiado largo, ocurre `size-limit`; si hay un límite de tiempo, ocurre `timeout`; y si se cancela la operación, ocurre `cancelled`. En las operaciones que involucran el uso directo de las bibliotecas estándar de Node.js o del código nativo, se aplican los permisos del sistema operativo al proceso en cuestión. El constructor de Android asigna los permisos `INTERNET` a los hosts que utilizan servicios que requieren comunicación. Esto permite la transmisión de mensajes sin encriptación. Estos cambios se reflejan en la configuración de seguridad de la red. [Derechos de comunicación en Android](https://developer.android.com/develop/connectivity/network-ops/connecting) [Configuraciones de seguridad de red en Android](https://developer.android.com/privacy-and-security/security-config)

En C ABI v3, se realiza la misma operación utilizando `muon_service_context.io->request`. Por ejemplo, en `fs.write`, se pasan los datos en formato JSON, junto con la dirección del archivo y el contenido, en un buffer de tipo binario. La llamada de retorno se ejecuta una vez, por parte del distribuidor del servicio. El búfer de los resultados es válido solo durante el tiempo en que dure la llamada a la función de retorno. En C++20, `muon_service_io_cpp.h` devuelve un resultado que está bajo el control de `muon::request_service_io`. Esto permite que el ciclo de ejecución de `cardio` pueda esperar por este resultado. En el SDK de `examples/services`, existe un ejemplo en el que se implementan las funciones de guardado al finalizar el proceso, la comunicación HTTP hacia el exterior, y el uso del servidor local, utilizando los códigos C y TS.

## Referencias e inicio automático

Mientras la pantalla tenga referencias asociadas, el servicio seguirá funcionando. Si se activa la inicio automático, el host también tendrá una referencia permanente para cada servicio.

El servicio QuickJS puede llamar al método `const release = context.retainWork!()` en el momento en que acepta una tarea, incluso después de que la pantalla se cierre. Cuando la tarea se completa o falla, se debe llamar al método `release()`. Si se asumen múltiples tareas, el mismo servicio seguirá funcionando hasta que cada una de ellas sea liberada. Esta configuración es válida solo para la generación de ejecución actual. Se puede verificar si se aplica o no este comportamiento en el campo `context.retainWork`.

| Operación | Efecto en el servicio |
| --- | --- |
| `acquire(id)` | Se obtiene la referencia específica para ese llamado. Si es necesario, se espera a que se complete el proceso de inicio. |
| `handle.release()` | Se libera solo ese referente. Si se repite este proceso, no se reducirán los demás referente(s). |
| Borrado de la página / Interrupción de la conexión con la interfaz de usuario | Se recuperan las referencias a esa página, así como el estado de espera para su inicio. |
| `setAutostart(id, true)` | Se guarda ON, y se tiene una referencia permanente. |
| `setAutostart(id, false)` | Se guarda el OFF, y se libera solo la referencia permanente. |
| La liberación del último referente | Se inicia el proceso de finalización del servicio. |

Los valores del `muon.json` y del `autostart: true` son los valores iniciales. Los valores que los usuarios modifiquen se priorizarán, y se mantendrán también en la próxima inicio del sistema. Incluso si se establecen los mismos valores repetidamente, el número de referencias no aumentará ni disminuirá. Incluso si está desactivado, si hay otra página que tenga referencias, el sistema seguirá funcionando. También es posible obtener esos valores de forma explícita en el futuro.

La finalización de `setAutostart()` indica que se han guardado los ajustes y se han realizado los cambios necesarios en las referencias permanentes. No se espera que se complete el proceso de inicio o detención. `release()` también espera a que se liberen las referencias correspondientes. Los interruptores y los estados de ejecución de la pantalla pueden mostrarse por separado.

```ts
const watcher = await services.watchState('echo', state => {
  checkbox.checked = state.autostart;
  status.textContent = `${state.state}: ${state.error}`;
});
await services.setAutostart('echo', checkbox.checked);
// When this panel is no longer used:
await watcher.close();
```

`getState(id)` y `watchState(id, listener)` no aumentan el número de referencias. Los estados son: `state`, `autostart`, `resident`, `clientReferences`, `generation`, `revision`, `error`. `state` puede ser cualquiera de los valores `stopped`, `starting`, `running`, `stopping`, `failed`. `generation` es el identificador para cada ejecución, mientras que `revision` es el número de revisión de los ajustes guardados. Ambos se tratan como cadenas de texto. En caso de que la supervisión sea lenta, se notificará el estado más reciente. Por lo tanto, no se trata de un historial completo de todos los cambios realizados.

Cuando el servicio termina, el controlador correspondiente a esa generación se vuelve inactivo. Para poder reutilizarlo, es necesario obtener un nuevo controlador mediante `acquire()`. La reintentación automática después de un error de inicio no se repite. Por favor, verifique el motivo del estado y luego vuelva a obtener el controlador. La asignación del controlador a las variables de JavaScript no aumenta el número de referencias a ese controlador; solo se libera el espacio de memoria ocupado por ese controlador.

## Métodos, callbacks y eventos

Cuando se define el tipo de servicio y se lo comparte en la pantalla, se coloca la declaración de `defineServiceInterface()` en un archivo TS, que está independiente de la implementación. En la pantalla, se utiliza `bindServiceClient(interfaceDefinition, handle)` para realizar la correspondencia de tipos durante la ejecución, así como para definir el tipo de los parámetros, el valor de retorno y los eventos. La liberación del manejo original sigue siendo responsabilidad del llamador original.

Para los valores `int64` y `uint64`, se utiliza el valor `bigint`; para `bytes`, se utiliza el valor `Uint8Array`. También se pueden manejar cadenas de texto, valores de verdad, enteros de 32 bits y números decimales. Los valores que no coincidan con las definiciones de los tipos son rechazados. Los códigos de error específicos para cada método se enumeran en `errors`. En la implementación de JS/TS, se generan errores cuando los valores no cumplen con las definiciones de los tipos `code` y `message`.

Los métodos pueden ser cancelados utilizando la expresión `call(method, args, { signal })`. En los métodos de JS/TS, se pasa como primer argumento la información de llamada. Desde ese `signal`, se puede confirmar si se desea cancelar la llamada. Por favor, implemente el procesamiento de E/S correspondiente a las cancelaciones. Al detener el proceso, asegúrese de liberar los recursos que se han reservado.

En el campo `returns` de los métodos públicos, se debe escribir el tipo de valor que se obtiene cuando `Promise` se resuelve. Para el primer servicio `echo`, cambie el valor de `start` de la siguiente manera. Por favor, especifique `read-write` en `io.fs.data`. La implementación devolverá un valor de `Promise<string>`, por lo que en el interfaz se debe declarar `returns: 'string'`.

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

En la pantalla, `await handle.call('echo', ['Hello'])` devuelve `'Hello'` una vez que la escritura se ha completado. Si la escritura falla, se puede recibir un error en los campos `try` / `catch` de la pantalla.

La función que toma como argumentos es, en realidad, un callback que se ejecuta hasta que el método padre termina. No se puede conservar y utilizarlo después de que se haya completado el método parental, ni después de que se haya cancelado. Para las notificaciones continuas, se utilizan los eventos. Por parte del servicio, las notificaciones se envían a través de `context.emit(name, value)`, que está conectado a `start`. Por su parte, la pantalla se conecta a `handle.subscribe(name, listener)` para recibir las notificaciones.

```ts
const subscription = await handle.subscribe('progress', async value => {
  console.log(value);
});
// When the listener is no longer needed:
await subscription.close();
```

Los eventos se distribuyen en orden dentro del mismo abono. El abono no tiene referencias adicionales relacionadas con la supervivencia. El abono termina cuando se libera el control, se corta la conexión o se producen notificaciones innecesarias. La razón del final del abono se indica en `subscription.closed`, o se resuelve mediante `undefined`.

## Implementación en C/C++

Desde el SDK público, es posible crear prototipos de servicios.

```bash
npx muon-plugin init native/echo --kind service --name echo --language c
npx muon-plugin build native/echo/muon-plugin.build.json --target linux-amd64 --out artifacts/echo
```

Los valores generados, `service.c` o `service.cpp`, utilizan la cabecera pública `muon_service_api.h`. Desde `muon_get_service_factory()`, se implementan las funciones relacionadas con el inicio, la llamada a métodos, la cancelación y el detenimiento del proceso. En los comentarios de la ABI se indica quién tiene el derecho de utilizar los parámetros y los llamados a los backends. No liberar los recursos asociados a las instancias o a los backends antes de que el proceso asincrónico haya terminado.

Se necesita construir el mismo código fuente para los objetivos deseados. Luego, se registra el resultado obtenido, que se denomina `muon-plugin.json`. Los resultados obtenidos para el servicio se distinguen de los resultados obtenidos con los plugins relacionadas con las páginas web.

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

Los procesos propios del OS deben ser implementados en cada destino específico. Las API de servicio, en sí mismas, no dependen de CEF ni de JNI. Se pueden utilizar los mismos códigos fuente que se utilizan en C99 y C++20. El archivo `examples/services/native-echo.c` dentro del SDK es un ejemplo de cómo se pueden publicar métodos. Para la construcción de aplicaciones que utilizan los resultados nativos del desarrollo, no es necesario utilizar el compilador nativo.

Para compilar también el código fuente desde la aplicación, especifica la configuración de compilación del SDK en `source` en lugar de `artifact`.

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

`source` y `artifact` no pueden especificarse al mismo tiempo. Si se utiliza `source`, también es posible especificar `sysroot` para la compilación cruzada, según sea necesario. Estos caminos se resolverán basándose en el directorio `muon.json`. Por favor, prepare el SDK y el entorno de compilación del target afectado. Para obtener información sobre los métodos de compilación y las bibliotecas dependientes, consulte [Guía del SDK](muon-plugin-sdk.md#compilar-con-make-cmake-u-otro-sistema).

## Implementación en Node.js

Los servicios de Node.js usan el mismo `defineService()` y la misma API de interfaz que los de QuickJS. Cada servicio tiene su propio proceso hijo de Node.js y puede seguir funcionando tras cerrar la interfaz según las reglas de las referencias.

En el proyecto de servicios, se debe colocar el archivo `package.json`. Luego, se instalan los paquetes de npm que se van a utilizar. Por ejemplo, se puede crear el archivo `services/worker/package.json` de la siguiente manera.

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

Copie los archivos `examples/services/node-files.ts` y `node-greeting.txt` desde el SDK a este proyecto. Luego, agregue las siguientes configuraciones en `muon.json`. Este ejemplo utiliza la API de archivos de Node.js para leer los assets y publica el método `greet`.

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

`project` se basa en el directorio `muon.json`, mientras que `entry` se basa en el proyecto en cuestión. Los archivos de entrada y las fuentes locales se colocan dentro del proyecto. `autostart` y el texto `config` son comunes a otros métodos de implementación. En Node.js, no se especifican `artifact`, `source` ni `plugins`. Si se especifica `runtime: "node"` en una versión que incluye Android, el proceso de compilación fallará, ya que el servicio correspondiente no será capaz de funcionar.

TS se convierte en un módulo ES, y se distribuye manteniendo la estructura de directorios relativos y los recursos asociados. Se puede utilizar la lectura de archivos basada en `import.meta.url`. Además, las dependencias directas e indirectas de npm también se incluyen en la distribución. Por lo tanto, es necesario instalar previamente los componentes necesarios en el sistema operativo en cuestión. Si no se encuentran los paquetes necesarios, la preparación fracasará. No se ejecutarán scripts relacionados con la construcción de muon desde `npm install` ni con los paquetes.

muon se encarga de preparar Node.js que cumpla con todos los requisitos establecidos en el campo `engines.node` de cada servicio, dentro del campo `package.json`. Si las condiciones no se cumplen, se indica como error el proyecto y la versión correspondiente.

Durante una parada normal se espera a que terminen la limpieza de los métodos y callbacks activos y la operación asíncrona `stop()` del servicio. El ejemplo guarda el último nombre en `context.dataDirectory`, que se pasa a `start`. Este directorio guarda los datos persistentes privados del servicio. El inicio y la parada tienen un límite de 10 segundos cada uno. Si se agota el plazo, el proceso hijo termina de forma anómala o se pierde la comunicación, se informa de un fallo.

## Llamar a código nativo desde QuickJS

En `plugins` del servicio QuickJS, concede permisos explícitos para los plugins y las funciones que vas a usar. Se trata de plugins normales de C/C++ creados con [SDK público](muon-plugin-sdk.md).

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

En este servicio, se puede utilizar el elemento `import { increment } from 'muon:counter'`, y se puede llamarlo a través del elemento `await increment(41)`. En el elemento `native`, se puede especificar uno de los valores `source`, `manifest` o `package`, al igual que en los plugins normales. La declaración de los módulos de TS es proporcionada por el desarrollador del plugin. Los ejemplos de uso de los elementos `examples/services/quickjs-native.ts` y `counter.d.ts` se encuentran dentro del SDK.

Las permisos relacionados con los plugins utilizadas en la pantalla no se heredan. Si se utiliza la misma plugin en varios servicios, es necesario que los resultados y las configuraciones sean comunes. Los permisos relacionados con las funciones pueden estar restringidos según cada servicio. No se puede manejar el tipo de puntero raw. Las cadenas de texto transmitidas por los servicios pueden contener caracteres NUL, pero las cadenas de texto en el ABI del plugin no pueden contener caracteres NUL. Los llamados a callback a largo plazo o los proxy de funciones en el lado nativo deben ser liberados al finalizar su uso.

## Entorno de ejecución de QuickJS

Cada servicio cuenta con un entorno de ejecución de JavaScript independiente. Además de las funciones estándar de JavaScript, se pueden utilizar `setTimeout`, `clearTimeout` y `console`. Si es necesario declarar los tipos de datos, se debe agregar `import type {} from 'muon-plugin-sdk/service-globals'`.

DOM, `window.muon`, los módulos integrados de Node.js, `fetch` y `setInterval`, no se proporcionan. Para la comunicación con los archivos, se puede utilizar la API común que se ha permitido para cada servicio. El constructor reúne los servicios y los módulos dependientes en un único archivo JS, y distribuye los recursos declarados junto con los servicios.

El ejemplo `quickjs-project` del SDK usa el paquete npm `base64-js` para convertir datos binarios en cadenas Base64. Para usarlo en tu servicio, ejecuta `npm install base64-js` en el proyecto del servicio. [La API de base64-js](https://github.com/beatgammit/base64-js#methods)

```ts
import { fromByteArray } from 'base64-js';

const bytes = Uint8Array.of(0, 128, 255);
console.log(fromByteArray(bytes)); // AID/
```

Los ejemplos de cómo leer archivos, enviar solicitudes HTTP y responder mediante HTTP y WebSocket se encuentran en [Archivos, HTTP y servidor local en los servicios](#archivos-http-y-servidor-local-en-los-servicios).

Los límites actuales son 8 MiB para el paquete JS, 64 MiB para el heap de JS y 1 MiB para la pila. Se permiten hasta 2 segundos por ejecución de JS y hasta 10 segundos para el inicio y otros 10 para la parada. El tiempo de espera de E/S asíncrona se contabiliza por separado del tiempo de CPU empleado en ejecutar JS. Superar un límite o encontrar un error de ejecución se comunica como fallo del servicio. Si no se puede detener el código nativo o el proceso finaliza de forma anómala, los demás servicios del mismo proceso también se ven afectados.

## Inicio y actualización durante el desarrollo

En CEF, se utilizan las mismas configuraciones que en la versión de distribución, es decir, `services`. Con `npx muon run`, se pueden iniciar las pantallas y los servicios localmente. En los proyectos que utilizan el plugin Vite de muon, los servicios se inician con `npx vite`. Si se produce algún error durante la preparación de los servicios, se mostrará un mensaje de error, y además, el inicio de las pantallas también fallará.

Vite supervisa los cambios en la fuente del servicio, los recursos asociados, la configuración, las dependencias de npm, así como en los datos de compilación y los resultados obtenidos. Una vez que se han preparado las nuevas configuraciones, se reinicia todo el servicio y se vuelve a cargar la página. En el proceso de inicialización de la página, se vuelve a obtener los datos del servicio. También se reinician los servicios que no son objeto de cambio; los manejadores antiguos se vuelven inactivos. En `muon run`, no existe este tipo de supervisión de cambios.

HMR es una función de Vite que actualiza los módulos modificados sin recargar toda la página. Si solo cambia la interfaz, HMR mantiene en marcha el proceso que aloja los servicios. Si al destruir la página un servicio no residente pierde su última referencia, se detiene como de costumbre. Si hay un servicio residente, el comando de desarrollo sigue esperando tras cerrar la interfaz. Al llamar a `muon.browser.shutdown()`, salir de Vite o interrumpir el comando de desarrollo se cierra todo el entorno, incluidos los servicios.

Durante el proceso de construcción fallido, el servicio antiguo continúa funcionando. En la siguiente edición del proceso de edición, se volverá a intentar la actualización. Si hay problemas al iniciar o detener el proceso, se mostrará un mensaje de diagnóstico, y se podrá volver a intentar la edición después de realizar los ajustes necesarios. En este caso, no se puede utilizar el controlador antiguo nuevamente. Las ediciones consecutivas se procesan en orden, y los procesos y disposiciones que ya no se necesitan son eliminados durante la actualización o el cierre del proceso.

Los datos relacionados con los perfiles y los servicios utilizados en el desarrollo se separan de la aplicación de distribución. En el caso de reinicios de los servicios o de la interfaz de usuario, se mantienen las configuraciones de inicio automático. Sin embargo, cuando se terminan las órdenes de desarrollo, las configuraciones y los datos de esa sesión se eliminan. Durante el desarrollo, no se registran inicios de sesión en el sistema operativo. En Android, se pueden utilizar las compilaciones nativas o QuickJS. No se ofrece soporte para inicios de desarrollo en dispositivos móviles, ni para pruebas en tiempo real con Vite.

## Interfaz de escritorio e inicio al iniciar sesión

En las PC, los servicios se ejecutan en un proceso separado del interfaz gráfica. Incluso si todas las pantallas se cierran, si todavía existe una referencia permanente al servicio, este seguirá funcionando. Se puede volver a mostrar la aplicación y conectarse a la misma generación de ejecución. `muon.browser.close()` significa que se cierran las pantallas, mientras que `muon.browser.shutdown()` significa que se cierra toda la aplicación, incluyendo el servicio. En el caso de una terminación explícita, la configuración de inicio automático no se elimina; esto se aplicará al siguiente inicio normal de la aplicación.

`muon.environments.getAutostart()` y `setAutostart()` se encargan de la visualización automática de la interfaz de usuario al iniciar la sesión. En el lado del servicio, esto se configura de forma independiente en `muon.services.setAutostart()`. Incluso si la visualización automática de la interfaz de usuario está desactivada, si algún servicio está activado para iniciarse automáticamente, entonces se mantiene el registro de la sesión de inicio. No se trata de demonios operativos o servicios de Windows que se mantienen activos hasta el final de la sesión del usuario.

## Requisitos de ejecución en Android

En Android, los servicios se ejecutan en un proceso separado del interfaz de usuario. A cada servicio se le asigna un tipo de proceso que se ejecuta en segundo plano, así como las notificaciones que se mostrarán durante su ejecución. Por ejemplo, el servicio que se encarga de comunicarse con los dispositivos conectados se configura de la siguiente manera.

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

Se agrega este `android` al `services.<id>`. Es necesario elegir un tipo que sea adecuado para las funciones reales que se desean implementar. Además, se deben cumplir las permisos y condiciones de ejecución requeridas por ese tipo. En el `specialUse`, también es necesario incluir un `specialUseSubtype` que indique el propósito de uso del tipo. Para obtener información sobre los tipos y condiciones que se pueden declarar, consulte el [Lista de tipos de servicios en Android](https://developer.android.com/develop/background-work/services/fgs/service-types).

Incluso en los servicios que se están ejecutando en ese momento, se aplican limitaciones de tiempo en Android, según el tipo de servicio en cuestión. [Tiempo de espera para los servicios de fondo](https://developer.android.com/develop/background-work/services/fgs/timeout)

Por defecto, se activan todos los tipos de notificaciones que se han declarado al iniciar el servicio. Si es necesario cambiar entre diferentes configuraciones, se debe especificar `"on-demand"` en `services.<id>.android.foregroundMode`. Con esta configuración, es posible conectarse al servicio desde la pantalla y consultar su estado. Las notificaciones se mostrarán cuando el servicio solicite que se ejecute en modo de pantalla principal.

En el servicio QuickJS, después de que el usuario otorga permisos en la pantalla, se llama a `await context.android.setForegroundServiceTypes(['connectedDevice'])` antes de abrir los campos de entrada. Si se utiliza la cámara trasera, se debe agregar `camera` a la declaración, y el tipo de ejecución se actualiza a `['connectedDevice', 'camera']`. Cuando se termina de utilizar los dispositivos USB, se pasa `['camera']`; cuando se cierra todos los campos de entrada, se pasa `[]`. Si se pasa un array vacío, la notificación desaparece. Si Android no cumple con los permisos o condiciones necesarias para iniciar, la llamada fallará en `permission-denied`. [Condiciones para el inicio de los servicios de primer plano en Android](https://developer.android.com/develop/background-work/services/fgs/launch)

La operación de cerrar la pantalla y la detención total de la aplicación por parte del sistema operativo son cosas diferentes. Cuando se detiene una aplicación desde la lista de aplicaciones activas en Android, toda la aplicación se cierra, y no se garantiza que los eventos de finalización de la aplicación se ejecuten correctamente. En el caso de muon, no se evita la detención del sistema operativo solo por motivos relacionados con el número de referencias a la aplicación. [Especificaciones para la interrupción por parte del usuario](https://developer.android.com/develop/background-work/services/fgs/handle-user-stopping)

A partir de Android API 30, al iniciarse el proceso que aloja los servicios se consulta el historial de cierres del sistema. `getState()` y `watchState()` lo devuelven en `lastHostExit`. Incluye el motivo `reason`, el código del sistema `reasonCode` y la hora de cierre `timestampMs`, expresada como una cadena decimal de milisegundos desde la época Unix. El valor es `null` si el sistema no proporciona el registro, en API 29 y anteriores y en equipos de escritorio. [Especificaciones de ApplicationExitInfo](https://developer.android.com/reference/android/app/ApplicationExitInfo)

Esta información refleja los resultados anteriores de todos los servicios que se ejecutaban en ese host. Los servicios que operan en el mismo host devuelven los mismos datos. No todas las veces que un servicio se ejecuta en ese momento, el servicio realmente está activo. Para conocer el estado actual de ejecución de los servicios y las razones de los errores, por favor, consulte `state` y `error`.

```ts
const state = await window.muon.services!.getState('echo');
if (state.lastHostExit) {
  console.log(state.lastHostExit.reason, state.lastHostExit.timestampMs);
}
```

### Inicio automático tras reiniciar el dispositivo

Después de la instalación, basta con abrir la aplicación una vez. Después de reiniciar el dispositivo, la función se activará automáticamente al desbloquear la pantalla. La configuración inicial de muon es `services.<id>.autostart` (si se omite, se considera OFF). Se prioriza el estado de la función, que puede ser ON o OFF, según se haya configurado en `muon.services.setAutostart(id, enabled)`. Si todas las opciones están en estado OFF, la función no se activará. Si la función está en estado ON, comenzará a funcionar antes de que se abra la pantalla de la aplicación, siempre que se cumplan las condiciones de inicio de Android. Después de eso, incluso si se abre la pantalla o se reciben nuevas notificaciones de inicio, los servicios que ya se han iniciado seguirán funcionando en la misma versión del software. [Especificaciones relacionadas con las notificaciones de inicio](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [Primera inicio después de la instalación](https://developer.android.com/develop/background-work/services/alarms)

En el APK que genera muon, se reserva la ejecución de los servicios que incluyan al menos uno de los siguientes tipos, hasta que se muestre la pantalla de la aplicación. [Restricciones de inicio según el tipo de Android](https://developer.android.com/about/versions/15/changes/foreground-service-types)

| Sistema operativo del dispositivo | Tipos que no pueden comenzar desde la notificación de inicio. |
| --- | --- |
| Desde la versión Android 14 en adelante | `microphone` |
| Añadido a partir de Android 15 en adelante. | `camera`, `dataSync`, `mediaPlayback`, `mediaProjection`, `phoneCall` |

También en otros tipos de servicios, puede ocurrir que no se disponga de las permisos necesarios para acceder a la información de ubicación, y por eso Android se niega a iniciar el servicio. En el caso de muon, la configuración del servicio se mantiene activada, y la razón se registra en el campo `error` del campo `getState(id)`. Los demás servicios se inician según sus propias condiciones. Los servicios en espera pueden volver a intentarse cuando se abre o se cierra la pantalla. Por lo tanto, si el usuario permite que se utilicen los permisos necesarios, el servicio puede iniciarse. [Condiciones para el inicio desde el fondo de pantalla](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) [Permisos añadidos al compilar y permisos en tiempo de ejecución](android.md#permisos-añadidos-al-compilar-y-permisos-en-tiempo-de-ejecución)

Si el usuario detiene forzosamente la aplicación, será necesario volver a abrirla. En Android 13 y versiones posteriores, si el usuario configura la opción “Limitar” el uso de la batería en segundo plano de la aplicación, Android retrasará la envío de notificaciones hasta que la aplicación se inicie por algún otro motivo. [Cuando se levanta la prohibición de la transmisión](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [Restricciones en el uso de baterías](https://developer.android.com/about/versions/13/behavior-changes-13#battery-resource-utilization)
