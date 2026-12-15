# Referencia de los plugins integrados de muon

En este capítulo, para facilitar la comprensión del espacio de nombres de los plugins y de los caminos de las funciones, los API se representan en formato `window.muon.*`.
Esto también es la estructura de objetos que se publicará realmente en `plugin.mode: "simple"`.
En el modo establecido, `validate`, se importan las funciones desde el módulo virtual correspondiente para su uso.

La versión backend de WebView en Android solo revela parte de las API de escritorio que se mencionan en este capítulo. Las funciones disponibles en Android y los comportamientos específicos de la plataforma pueden encontrarse en [Limitaciones del backend Android WebView](./limitation.md#backend-de-android-webview) y [Guía de Android](./android.md#configuración-y-api-de-muon). Las funciones que no están disponibles no se reemplazarán con algo similar a “no-op”.

Por ejemplo, `window.muon.executor.spawn` permite que `muon.executor.spawn` se importe desde `muon:executor` y `spawn`, siempre y cuando `plugin.plugins[].imports` o Vite `pluginAccess.plugins[].imports` también se permitan.

```ts
import { spawn } from "muon:executor";
```

## Servidores HTTP y WebSocket en CEF

`window.muon.server.createServer(options)` crea un servidor de bucle local asociado a la página que lo creó. En modo validate se importa de `muon:server` y requiere el permiso `muon.server.createServer`. HTTP usa el formato de Fetch y WebSocket usa identificadores de conexión. Puedes activar la autenticación Bearer y exponer servicios MCP. No está disponible en Android. [Inicio, autenticación, vida útil, interacción con MCP](./local-server.md)

## Notificaciones y funciones específicas de Android

Las notificaciones locales en Android, Windows y Linux se manejan a través de `muon.notifications`. En el sistema de Android, las opciones relacionadas con las notificaciones, los canales de notificación y la configuración del sistema se encuentran en `muon.android`. La versión CEF no incluye el componente `muon.android`.

| El espacio de nombres en el modo simple | Elemento de importación en el modo validate | Uso |
| --- | --- | --- |
| `window.muon.notifications` | `muon:notifications` | Publicación de notificaciones, cancelación de notificaciones, eventos de operación |
| `window.muon.android.systemBars` | `muon:android.systemBars` | Barras del sistema y área segura |
| `window.muon.android.notifications` | `muon:android.notifications` | Permisos y canales de notificaciones en Android |
| `window.muon.android.settings` | `muon:android.settings` | Pantalla de configuración del sistema operativo relacionada con la aplicación |

La API de notificación solo se incluye en las aplicaciones que se han compilado con `notifications.enabled: true`. También es necesario que se permitan las funciones relacionadas con las notificaciones. En el modo validate, por ejemplo, se debe especificar `muon.notifications.post` como `imports[].allow`. En los casos en que se desea desactivar las notificaciones, también es necesario eliminar la importación de las funciones relacionadas con las notificaciones, así como la configuración correspondiente. [Configuración de la construcción de los avisos](./muon-json-reference.md#clave-notifications)

### API común de notificaciones

| Función | Valor de retorno | Comportamiento |
| --- | --- | --- |
| `post(options)` | `Promise<void>` | Se puede especificar `id` dentro del mismo aplicativo para realizar publicaciones o actualizaciones. |
| `cancel(id)` | `Promise<void>` | Se cancela la notificación especificada. También se logra el proceso con IDs que no existen. |
| `getCapabilities()` | `Promise<MuonNotificationCapabilities>` | Se obtienen las funciones y las razones correspondientes al entorno. |
| `getStatus(category?)` | `Promise<MuonNotificationStatus>` | Obtener si el mensaje actual puede ser publicado o no. |
| `watchEvents(listener)` | `Promise<MuonNotificationWatcher>` | En esta página, podrás suscribirte a las nuevas operaciones que recibas. |
| `getPendingEvents()` | `Promise<readonly MuonNotificationEvent[]>` | Se obtienen los eventos que aún no han sido recibidos, en orden cronológico. Sin embargo, estos eventos no se eliminan simplemente al obtenerlos. |
| `acknowledgeEvent(eventId)` | `Promise<void>` | Se verifica si se han recibido los eventos procesados, y se elimina aquellos que aún no han sido recibidos de la lista de eventos no recibidos. |

Los elementos obligatorios en `post()` son los caracteres `id`, `title` y `body`. `category` es un identificador que indica el propósito del canal. Cuando este se omite, se utiliza `notifications.defaultCategory`. En Android, esto se relaciona con los canales ya registrados. En CEF, se pueden especificar cualquier clasificación de propósito; por lo tanto, no es necesario configurar canales específicamente para Android.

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

La cantidad máxima de caracteres que pueden almacenarse en `id` y `category` es de 128 cada uno. En cuanto a `title`, la cantidad máxima es de 1024 caracteres. Por último, en `body`, la cantidad máxima de caracteres que se pueden almacenar es de 4096 unidades de código UTF-16. El atributo `body` puede estar vacío, sin ningún contenido. En el campo `data`, se pueden pasar valores que puedan ser representados en formato JSON. El límite superior es de 16 KiB en formato UTF-8, con una profundidad de 64 bytes. En caso de omisión de los datos de eventos, se utiliza el valor `null`. Las funciones y las referencias circulares no pueden ser almacenadas. `actions` puede contener hasta 3 elementos. Cada `id` y `title` debe ser una cadena de texto, y el número máximo de elementos que pueden estar en cada grupo es de 128. El ID de operación no puede ser duplicado en las notificaciones.

`post()` no solicita permisos de forma implícita. La Promise se rechaza si las notificaciones están desactivadas, si la categoría no está registrada en Android o si se solicitan funciones no admitidas, como botones adicionales. El éxito solo indica que se ha completado la solicitud al sistema operativo. No garantiza que aparezca un aviso ni que el usuario lo vea. También se aplican las políticas del sistema sobre silenciamiento y conservación de notificaciones. [Permisos de notificación en Android](https://developer.android.com/develop/ui/views/notifications/notification-permission) [Especificación de notificaciones de Linux](https://specifications.freedesktop.org/notification/latest/)

Cada uno de los elementos de `getCapabilities()` corresponde a `{ state, reason }`. `state` puede ser cualquiera de `supported`, `unsupported` o `unknown`. `reason`, que no requiere ninguna explicación adicional, corresponde a `null`.

| Elemento | Funciones de confirmación |
| --- | --- |
| `interaction` | Envío de operaciones de notificación a las aplicaciones que se están ejecutando. |
| `launch` | Lanzamiento y operación de aplicaciones que ya han terminado su ciclo de vida. |
| `persistence` | Notificación mantenida después de que el proceso normal termina. |
| `actions` | Botón de agregar con nombre |
| `appStatus` | Obtención de la posibilidad de publicar en todo el app |
| `categoryStatus` | Obtención de la configuración del sistema operativo, según su categoría de uso |

La compatibilidad con las funciones y la posibilidad de publicar algo en este momento son cosas diferentes. `getStatus()` devuelve `app` y `category`. En cuanto a la posibilidad de publicar algo, `state` corresponde a `enabled`, `disabled` y `unknown`. Cuando los parámetros no se especifican, `category` se reemplaza por `null`. En este caso, no se realiza una búsqueda implícita de la clasificación predeterminada. Si se especifica una clasificación, entonces también se devuelve `id`. En Linux, no es posible obtener información sobre los resultados en términos de tipo de archivo o clasificación. En Windows, no es posible obtener información sobre los resultados por clasificación. En este caso, se obtiene `unknown`. No interprete `unknown` como algo permitido.

### Eventos de notificación y acuse de recibo

El evento en cuestión es `{ eventId, id, type, actionId, data }`. Los clics normales para notificaciones tienen como parámetros `type: "activate"` y `actionId: null`. En cambio, los botones adicionales devuelven el ID de la operación especificada, que es `type: "action"`. El ID de operación `"default"` también se utiliza para distinguirlo de los clics normales. `data` representa los valores de las publicaciones en el momento en que se realizan las operaciones.

Después de comenzar la suscripción, lea la lista de los artículos que aún no han sido recibidos. Luego, elimine las duplicaciones utilizando el comando `eventId`. Incluso si la llamada de backend termina con éxito, no se realizará una confirmación automática de recepción. Después de que se complete el proceso en la aplicación, llame a `acknowledgeEvent(eventId)`. Si el proceso en la aplicación termina antes de que se realice la confirmación de recepción, los artículos se volverán a enviar. Por lo tanto, para procesos que no permiten la ejecución múltiple, como la confirmación de pedidos, es necesario utilizar el archivo guardado en `eventId` para evitar duplicaciones en la aplicación.

`watchEvents()` No reenvía los eventos existentes, sino que solo notifica las nuevas operaciones. Los receptores son llamados en orden, según el número de suscripciones. Se puede desactivar esto mediante el valor `close()`, y también se puede desactivar al eliminar la página correspondiente. Aunque se desactive, las notificaciones y los eventos no recibidos seguirán existiendo. Es posible que un mismo evento se envíe a varias páginas. La confirmación de recepción afecta a toda la aplicación. Las llamadas backends que ya han comenzado no se cancelan.

Existe un límite para el número de entradas disponibles para almacenamiento. Las publicaciones no procesadas y los eventos no recibidos suman un total de 256 entradas. Cuando se agoten estas entradas, se rechazarán nuevas publicaciones. Las publicaciones no procesadas caducan después de 30 días desde su publicación, y los eventos no recibidos, después de 30 días desde su recepción. Si el sistema operativo o el usuario eliminan las notificaciones, las entradas no se liberarán. Por lo tanto, si ya no se necesita una ID, debe eliminarla con `cancel()`. La actualización de la misma ID invalidará las publicaciones no procesadas, pero los eventos recibidos se mantendrán. No se crean nuevos eventos debido a las operaciones tardías en los posts antiguos.

En Linux, es posible que durante el proceso de actualización, se muestren notificaciones tanto para los cambios nuevos como para los antiguos. Publicar información en el sistema operativo y guardar los datos localmente no son procesos independientes. En el caso de las actualizaciones de APK en Android, es posible que el sistema operativo elimine las notificaciones existentes. No se realiza una publicación automática de los datos. En las actualizaciones que mantienen el mismo ID de aplicación y los mismos datos, es posible recuperar los eventos que no han sido recibidos. La desinstalación o la eliminación de datos no se consideran parte del proceso de actualización. [Cambio de paquete en Android y eliminación de notificaciones](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

Para conocer las condiciones necesarias para el inicio de CEF, así como los procedimientos de actualización y eliminación, por favor consulte el punto [Registro de notificaciones al distribuir la aplicación](./package-install-location-advanced-topics.md#registro-de-notificaciones-al-distribuir-la-aplicación).

### Barras del sistema y área segura de Android

| Función | Valor de retorno | Comportamiento |
| --- | --- | --- |
| `configure(options)` | `Promise<void>` | Se requiere que se muestren los barras de arriba y abajo, el color de los iconos y la disposición del contenido. |
| `getState()` | `Promise<MuonAndroidSystemBarsState>` | Se deben obtener los valores requeridos `requested` y los valores reportados por el sistema operativo `actual`. |
| `getInsets()` | `Promise<MuonAndroidSystemBarsInsets>` | Esperamos a que aparezcan los datos de la primera pantalla, y luego obtenemos el margen actual de la pantalla. |
| `watchInsets(listener)` | `Promise<MuonAndroidInsetsWatcher>` | Se suscriben a los cambios en los espacios en blanco, tanto en la primera vez como en ocasiones posteriores. Se puede cancelar la suscripción en `close()`. |

`configure()` es una actualización parcial. Se especifican los valores `visible` y `icons: "light" | "dark"` para `statusBar` y `navigationBar`. Los valores omitidos se mantienen sin cambios. `contentLayout` puede ser `safe-area` o `edge-to-edge`. Los elementos que no cumplen con los requisitos o que tienen valores incorrectos serán rechazados. La aplicación de los requisitos se realiza de forma parcial. En las API 24 y 25, no es posible especificar iconos de color oscuro en la barra de navegación.

`requested` es el valor requerido por la aplicación. Este valor no cambia durante la visualización temporal causada por los movimientos del usuario. `actual` es el valor reportado por las API públicas de Android. Antes de la inicialización, los valores `visible` y `icons` de cada barra se establecen en `null`. Estos valores no representan la medida de la visualización en la pantalla, sino más bien si la visualización temporal se considera “no visible”. Antes de la versión 29 de las API, también se incluían valores aproximados basados en la información deInsets de AndroidX. [WindowInsets.isVisible](https://developer.android.com/reference/android/view/WindowInsets#isVisible(int)) [InsetsController de Android](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/InsetsController.java)

`browser.enterFullscreen()` hace que los elementos superiores e inferiores no se muestren. `exitFullscreen()` es una solicitud que permite que los elementos superiores e inferiores se muestren. Estas operaciones no cambian el color ni la disposición de las iconas. La finalización de `configure()` se refiere a la aplicación de la solicitud, pero no a la terminación de la animación del sistema operativo.

“Insets” representa la distancia desde los bordes de la pantalla. Los valores `top`, `right`, `bottom` y `left` se devuelven en píxeles CSS. El valor `systemBars` corresponde a las barras que se muestran en la pantalla; `displayCutout` representa las áreas donde hay bordes cortados, como los bordes de los navegadores. `systemGestures` corresponde a las áreas reservadas para gestos. `ime` representa el teclado virtual. `safeArea` representa el valor máximo en cada rango de barra y corte. Las áreas de teclado y de reconocimiento de gestos no se suman automáticamente.

En `safe-area`, el lado nativo se encarga de garantizar que el área sea segura. Por otro lado, el margen adicional del lado web, `contentSafeArea`, se establece en 0. En `edge-to-edge`, la configuración se realiza en el lado web. Las variables CSS `--muon-safe-area-top`, `--muon-safe-area-right`, `--muon-safe-area-bottom`, `--muon-safe-area-left` están relacionadas con el `contentSafeArea`. Estas variables se actualizan durante procesos como la rotación y el zoom. En la versión para Android, no se debe agregar el mismo espacio entre esta variable y el contenido del elemento `env(safe-area-inset-*)` del CSS.

```css
.app-controls {
  padding: var(--muon-safe-area-top, 0px)
    var(--muon-safe-area-right, 0px)
    var(--muon-safe-area-bottom, 0px)
    var(--muon-safe-area-left, 0px);
}
```

Para la configuración de la posición y los ajustes de la barra al inicio, por favor consulte el contenido de [Guía de Android](./android.md#barras-del-sistema-y-área-segura).

### Permisos y canales de notificaciones en Android

| Función | Comportamiento |
| --- | --- |
| `getCapabilities()` | Obtener información sobre el estado de compatibilidad de `channels` en Android. |
| `ensureChannel(options)` | Se registran los canales, y se devuelven las configuraciones guardadas en el sistema operativo. |
| `getChannel(id)` | Devuelve la configuración actual de los canales. Si no está registrado, devuelve `null`. |

La autoridad para notificar se consulta en `muon.permissions.getState("notifications")` y se solicita en `muon.permissions.request("notifications")`. Cuando se está en la versión API 33 o inferior, ambos métodos devuelven `"not-required"`. También es posible que las notificaciones estén desactivadas según las configuraciones del sistema operativo. Por lo tanto, al verificar si se puede publicar algo, debe verificar el valor de `app.state` en `muon.notifications.getStatus()`. [Permisos de notificación en Android](https://developer.android.com/develop/ui/views/notifications/notification-permission)

Los canales pueden utilizarse a partir de la versión API 26 en adelante. Para registrarse, se deben especificar `id`, `name` y `importance: "min" | "low" | "default" | "high"`. El parámetro `description` puede omni-según sea necesario. Los ajustes de los usuarios de los canales existentes no se sobrescriben. El valor de retorno es `{ id, name, description, importance, enabled }`, y la importancia de los canales que han sido desactivados es `none`. En las versiones API 24 y 25, las operaciones con los canales son rechazadas; solo se pueden publicar contenido que corresponda a la categoría de uso declarada durante el proceso de compilación. [Especificaciones del canal en Android](https://developer.android.com/develop/ui/views/notifications/channels)

### Pantallas de ajustes de Android

`isAvailable(target)` Devuelve si es posible utilizar la pantalla en sí o no. `open(target, options?)` Abre la pantalla desde la actividad principal. `{ requestedTarget, target, fallbackUsed }` No se trata de una API que permite cambiar los ajustes de la pantalla. Por favor, vuelva a obtener las permisos y el estado de la pantalla después de regresar.

En `target`, se pueden especificar los valores `"app-details"`, `"notifications"` y `{ type: "notification-channel", channelId }`. La pantalla de los canales requiere que se utilicen IDs registradas desde la versión API 26 en adelante. Si no existe una pantalla dedicada a las notificaciones, la información del aplicativo se cambiará únicamente cuando se especifice `{ fallback: "app-details" }`. Las pantallas dedicadas a las notificaciones en las versiones API 24 y 25 no son compatibles con este sistema. Si no es posible utilizar la Activity o si no existe un destino para la transición, se rechazará el Promise. [Acciones en la pantalla de configuración de Android](https://developer.android.com/reference/android/provider/Settings)

## Espacio de nombres muon.services

`window.muon.services` permite operar los servicios que se han registrado en `muon.json`. En el modo `validate`, se importan desde `muon:services`. Para utilizarlo, es necesario contar con permisos como `muon.services.*`.

| Función | Valor de retorno | Descripción |
| --- | --- | --- |
| `acquire(id)` | `Promise<MuonServiceHandle>` | Mientras se espera el inicio del proceso, se obtienen las referencias que esa página posee. |
| `getState(id)` | `Promise<MuonServiceState>` | Se obtienen los valores de configuración y estado de ejecución, sin necesidad de aumentar el número de referencias. |
| `watchState(id, listener)` | `Promise<MuonServiceWatcher>` | Se supervisa el estado sin aumentar el número de referencias. La supervisión se termina en `close()`. |
| `setAutostart(id, enabled)` | `Promise<void>` | Se guardan los ajustes del usuario, y se modifica la referencia permanente al host. Las referencias a otras páginas se mantienen intactas. |

El manejador tiene los parámetros `call(method, args, options?)`, `subscribe(event, listener)` y `release()`. Cada uno de estos parámetros constituye una referencia independiente. También se recuperan estos parámetros cuando se elimina la página. Para obtener más información sobre los tipos de los parámetros, la duración de las llamadas al callback, los eventos, y el comportamiento después de la desactivación, por favor consulte [guía de servicios](services.md).

## Espacio de nombres muon.browser

`window.muon.browser` Se encarga de manejar la ventana de navegación y la visualización de la página en el navegador muon actual.

| Función | Argumentos | Valor de retorno | Descripción |
| :-------------------- | :------------------ | :-------------- | :--------------------------------------------------------------- |
| `reload()` | Ninguno | `Promise<void>` | Se vuelve a cargar la página actual. |
| `hardReload()` | Ninguno | `Promise<void>` | Se ignora el saldo disponible y se vuelve a cargar la página actual. |
| `toggleFullscreen()` | Ninguno | `Promise<void>` | Se cambia al modo de pantalla completa. |
| `enterFullscreen()` | Ninguno | `Promise<void>` | Se activa el modo de pantalla completa. |
| `exitFullscreen()` | Ninguno | `Promise<void>` | Se desactiva el modo de pantalla completa. |
| `zoomIn()` | Ninguno | `Promise<void>` | Aumente el nivel de zoom de la página. |
| `zoomOut()` | Ninguno | `Promise<void>` | Bajo el nivel de zoom de la página. |
| `resetZoom()` | Ninguno | `Promise<void>` | Vuelve el nivel de zoom de la página al valor inicial. |
| `show()` | Ninguno | `Promise<void>` | Se mostrará la ventana actual. |
| `hide()` | Ninguno | `Promise<void>` | Ahora, desactivaremos la ventana actual. |
| `focus()` | Ninguno | `Promise<void>` | Se enfoca en la ventana actual. |
| `blur()` | Ninguno | `Promise<void>` | Se desvía el enfoque del ventana actual. |
| `minimize()` | Ninguno | `Promise<void>` | Se minimiza la ventana actual. |
| `maximize()` | Ninguno | `Promise<void>` | Se maximiza la ventana actual. |
| `restore()` | Ninguno | `Promise<void>` | Devuelve la ventana a su estado normal, ya sea que esté minimizada o maximizada. |
| `getWindowBounds()` | Ninguno | `Promise<MuonWindowBounds>` | Se obtiene el área de la ventana de nivel superior actual. |
| `setWindowBounds(bounds)` | `bounds: MuonWindowBounds` | `Promise<void>` | Se solicita que se modifique el área de la ventana de nivel superior en el momento actual. |
| `setContextMenuItems(items, handler?)` | `items: MuonBrowserContextMenuItem[]`, `handler?: (command) => void` | `Promise<void>` | Se registran los elementos personalizados que se agregarán al menú del contexto nativo. |
| `clearContextMenuItems()` | Ninguno | `Promise<void>` | Se desactivan los elementos del menú de contexto personalizado que ya están registrados. |
| `createTray(options, handler?)` | `options: MuonBrowserTrayOptions`, `handler?: (event) => void` | `Promise<string>` | Se crea un elemento de tipo “Sistema” en el área de trabajo del navegador. |
| `setTrayMenu(id, items, handler?)` | `id: string`, `items: MuonBrowserTrayMenuItem[]`, `handler?: (event) => void` | `Promise<void>` | Se reemplaza el menú de los ítems de la barra de herramientas con los manejadores de eventos. |
| `setTrayIcon(id, iconPath)` | `id: string`, `iconPath: string` | `Promise<void>` | Se reemplaza las iconos PNG de los elementos de la barra de herramientas por los iconos correspondientes. |
| `setTrayTooltip(id, tooltip)` | `id: string`, `tooltip: string \| null` | `Promise<void>` | Se configuran o desconfiguran las etiquetas de herramientas en la pantalla de sistema. |
| `removeTray(id)` | `id: string` | `Promise<void>` | Se eliminan los elementos de la carpeta de sistema. |
| `setTitleBarVisibility(visible)` | `visible: boolean` | `Promise<void>` | Se puede cambiar entre la visualización y el ocultamiento del título de la página. |
| `setTitleBarIcon(path)` | `path: string \| null` | `Promise<void>` | Se puede configurar o desactivar la icono que aparece en la barra de título de la ventana actual. |
| `close()` | Ninguno | `Promise<void>` | Cerraré la ventana actual. |
| `shutdown(exitCode?)` | `exitCode?: number` | `Promise<void>` | Se cierra toda la aplicación, incluyendo los servicios que esta ofrece. Si se omite el caractere `exitCode`, entonces se utiliza el valor `0`. |
| `recycle()` | Ninguno | `Promise<void>` | Se termina el proceso muon. Si el origen del proceso es compatible, se reinicia automáticamente. |

- `reload()`, `hardReload()`, `close()`, `shutdown()`, `recycle()` implican la eliminación del contenido de la página y la terminación del proceso. Por lo tanto, es posible que el entorno de ejecución de JavaScript desaparezca antes de que se pueda observar el Promise devuelto.
- La función `recycle()` se reinicia automáticamente solo en aquellos casos en los que el origen de la ejecución, como `muon-launcher` o `muon run`, sea compatible con el código de finalización del proceso de reciclaje. `shutdown(88)` es rechazado, ya que se trata de un código que se utiliza para finalizar los reservas para el reciclaje.
- `close()` Interrumpe el diálogo de archivos modal que posee la ventana objetivo, y luego cierra la ventana.
- Los límites de `getWindowBounds()` y `setWindowBounds()` no se encuentran en el área visible en el navegador, sino en la zona de la ventana de nivel superior, que incluye el título personalizado de muon y el marco nativo.
  Las unidades de coordenadas y tamaño son las mismas que las coordenadas de pantalla DIP, utilizadas en CEF Views.
  En la función `setWindowBounds()`, se deben especificar valores enteros seguros en el rango de 32 bits para los parámetros `x`, `y`, `width` y `height`. Además, es necesario que los valores de `width` y `height` sean mayores o iguales a 1.
  En Wayland, la disposición de las ventanas de nivel superior está controlada por el compositor. Por lo tanto, las solicitudes relacionadas con la posición y el tamaño de las ventanas pueden ser ignoradas o ajustadas según sea necesario.
  Si es necesario un control de posición preciso, se recomienda utilizar el backend X11 (por ejemplo: `--ozone-platform=x11`).
- `setContextMenuItems()` Consiste en mantener un registro por cada ventana del navegador. Cuando se vuelve a llamar a este registro, se reemplaza el contenido actual con el nuevo registro.
  La navegación principal del marco principal, así como la terminación del navegador, causarán la cancelación de la registración en `clearContextMenuItems()`.
  Por lo general, los elementos que se pueden especificar son `id`, `label`, `enabled`, `placement`, `when`. El separador se designa como `type: "separator"`.
  `placement` puede ser cualquiera de `"start"`, `"afterEdit"` o `"end"`. En los casos en que se omite alguna opción, se utiliza `"end"`.
  En `when`, se pueden especificar las condiciones booleanas `editable`, `selection`, `link`, `image`, `canCopy`, `canPaste`.
  El valor `id` no puede utilizar espacios en blanco, caracteres de control, ni los inicios `muon.` o `standard.`
- `createTray()` Conserva los elementos de la lista por cada ventana del navegador. Se eliminan cuando se realiza la navegación en el marco principal del navegador, o cuando se cierra el navegador. `removeTray()`
  Los elementos de tipo “Tray” que están en uso en el momento actual son 16 por ventana del navegador. En total, se pueden crear hasta 64 elementos de este tipo. Todas las solicitudes que exceden este límite serán rechazadas, antes de que se pueda asignar recursos nativos para su implementación.
  Si se omite `options.id`, muon generará una ID única como respuesta.
  El valor `id` no puede utilizar espacios en blanco, caracteres de control, ni los inicios `muon.` o `standard.`
  Los elementos del menú corresponden, por lo general, a los elementos `type: "separator"`, `type: "checkbox"` y `type: "radio"`.
- `setTitleBarVisibility()` Permite cambiar la visualización o no visualización del menú de títulos personalizado muon.
  En el barra de títulos nativa de Linux X11, se pueden configurar las opciones para que la barra de títulos muestre o no muestre los adornos nativos en la ventana.
  Este consejo depende del gestor de ventanas. En entornos no compatibles, puede que este consejo no se reactive.
- `setTitleBarIcon()` Recibe el recurso de icono especificado por `null`. De esta manera, se desactiva la icono que se encuentra en la barra de título de la ventana actual.
  En el campo `path`, se debe especificar un URL como `asset://main/`, como en el caso de `"asset://main/icons/app.png"`, o un path relativo a `main`, como en el caso de `"icons/app.png"`.
  Los archivos PNG deben tener datos codificados de menos de 1 MiB en tamaño total. Además, la anchura y la altura de los archivos deben ser de menos de 256 píxeles cada una. El número total de píxeles también debe ser menor o igual a 65,536. Estas restricciones también se aplican a los archivos PNG que se especifican en `createTray()` y `setTrayIcon()`.
  `"muon"` En el encabezado de la imagen, se puede especificar el formato de imagen que el navegador puede mostrar, como SVG.
  Con la barra de título `"native"`, la Promise se rechaza si el formato no es PNG.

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

## Espacio de nombres muon.launcher

`window.muon.launcher` se encarga de actualizar la configuración del catálogo de tiempo de ejecución, para que sea utilizado en la próxima ejecución de `muon-launcher`.
La configuración se guarda en el directorio `muon-launcher.ini` de runtime. Esto no afecta a los servicios CEF o Node.js que se están ejecutando en ese momento.

| Función | Argumentos | Valor de retorno | Descripción |
| :---------------------- | :----------------------------------------------------------------------------- | :------------------------------- | :------------------------------------------------------------------- |
| `getSettings()` | Ninguno | `Promise<MuonLauncherSettings>` | Devuelve los ajustes del lanzador que son actualmente válidos. |
| `setSettings(settings)` | `MuonLauncherSettingsPatch` | `Promise<void>` | Se guardan las políticas de versión CEF y los intervalos de actualización del catálogo de tiempo de ejecución que se utilizarán en la próxima inicio del programa. Los elementos que tienen la opción `null` se eliminan de la configuración. |
| `triggerUpdate()` | Ninguno | `Promise<void>` | En la próxima ejecución de `muon-launcher`, se solicitará que se realice el actualizado del catálogo de CEF y Node.js que se encuentra en cuestión. |

```js
await window.muon.launcher.setSettings({
  cefVersionPolicy: "compat-latest",
  catalogRefreshIntervalSeconds: 604800,
});
await window.muon.launcher.triggerUpdate();
```

- `cefVersionPolicy` y `cefExactVersion` son exclusivos de CEF. La versión de Node.js se selecciona durante el proceso de compilación, a partir de los requisitos de ejecución de Node.js que se incluyen en el launcher. Esta API no tiene configuraciones relacionadas con las políticas de versión de Node.js.
- `catalogRefreshIntervalSeconds` y `triggerUpdate()` actúan de manera común en el catálogo al que se aplicarán en la próxima preparación del tiempo de ejecución. El catálogo de Node.js solo se aplica cuando la aplicación necesita ejecutar Node.js para poder funcionar.
- La actualización del catálogo y la sustitución de la versión en ejecución no se realizan durante el proceso de ejecución. La versión actual de CEF y todos los servicios de Node.js continúan funcionando normalmente. Los cambios se reflejarán en la próxima inicio del launcher.

## Espacio de nombres muon.environments

`window.muon.environments` Se encarga de los datos de entorno relacionados con el proceso muon, así como de la configuración para que la interfaz de usuario se muestre al inicio de la sesión del usuario. El inicio automático de los servicios se maneja por separado a través de `muon.services.setAutostart()`. Si alguno de los servicios está configurado para iniciarse automáticamente, entonces se puede desactivar la visualización automática de la interfaz de usuario, pero se mantiene el registro del inicio del sistema operativo.

| Función | Argumentos | Valor de retorno | Descripción |
| :---------------------- | :----------------- | :-------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `getVariables()` | Ninguno | `Promise<Record<string, string>>` | Devuelve las variables de entorno del proceso actual. |
| `getConfigValues()` | Ninguno | `Promise<Record<string, string>>` | Devuelve el valor efectivo de la aplicación de nivel superior `config`. |
| `getCommandLine()` | Ninguno | `Promise<string[]>` | Devuelve la línea de comandos que se registró durante el inicio de muon. Si está disponible, también incluye el valor `argv[0]`. |
| `getProcessId()` | Ninguno | `Promise<number>` | Devuelve el ID del proceso nativo de muon. |
| `getRuntimeInfo()` | Ninguno | `Promise<MuonRuntimeInfo>` | Devuelve la información de tiempo de ejecución que corresponde a la versión actual del backend. |
| `getAutostart()` | Ninguno | `Promise<boolean \| undefined>` | Devuelve la configuración que permite que la interfaz gráfica se muestre automáticamente al iniciar una sesión de usuario. En caso de que no sea posible determinar dicha configuración, se devuelve el valor `undefined`. |
| `setAutostart(enabled)` | `enabled: boolean` | `Promise<void>` | Se puede activar o desactivar la visualización automática de la interfaz de usuario. No se modifican las configuraciones de inicio automático de los servicios. |

- `getRuntimeInfo()` devuelve un tipo que se bifurca en `backend`.
  En el caso de `backend === "cef"`, se devuelven la información relacionada con la compilación de muon-core, la información de referencia del CEF, y la información del CEF en ejecución. En `muonCore` se incluyen `version`, `gitCommitHash`, `buildDate`, `gitCommitDate`. La fecha se presenta en formato ISO 8601.
  En el caso de `backend === "android-webview"`, se devuelven los valores siguientes: versión del sistema operativo Android, nivel de API, ABI, ID de la aplicación / versión, paquete del proveedor de WebView / versión. No existe un campo específico para CEF.
- Las funciones environment que se publican en el backend de Android WebView son `getVariables()`, `getConfigValues()`, `getProcessId()`, `getRuntimeInfo()`. `getCommandLine()`, `getAutostart()`, `setAutostart()` no se publican.
- Android puede generar nuevamente los procesos de aplicaciones. Por lo tanto, no utilice el ID del proceso ni la información de ejecución como ID de instalación o ID de sesión permanente.
- `getAutostart()` y `setAutostart()` utilizan el backend de la plataforma correspondiente al origen de inicio del sistema.
  En los escritorios POSIX, se utiliza XDG Autostart. En Windows, se utiliza la entrada de registro “Run” del usuario actual.

En Windows, el comando de inicio automático completo, incluidas las comillas, admite hasta 260 unidades de código UTF-16. Windows usa UTF-16 para representar cadenas. La mayoría de los caracteres japoneses ocupan una unidad y muchos emojis ocupan dos. Si se supera el límite, `setAutostart(true)` se rechaza con `Windows Run command is too long` y no se crea la entrada de inicio automático. [Límites de la clave de registro Run](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys)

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

En el modo `validate`, se permite que el elemento `muon.environments.getConfigValues` sea importado, y se utiliza el módulo virtual `muon:environments`.

```ts
import { getConfigValues } from "muon:environments";

const config = await getConfigValues();
const baseUrl = config.apiBaseUrl;
```

## Espacio de nombres muon.executor

`window.muon.executor` Contiene una colección de funciones que se encargan de ejecutar las funciones que están fuera de muon.
Por ejemplo, se puede iniciar subprocesos o llamar a las funciones especificadas dentro de la biblioteca dinámica.

Estas funciones son extremadamente poderosas. Además, no cuentan con ninguna protección proporcionada por las barreras de seguridad que ofrecen los muon y el CEF.
Es posible ejecutar los archivos de ejecución de cualquier rutina, así como ejecutar el código nativo de cualquier biblioteca dinámica, sin ningún tipo de restricción.

Es necesario tener mucho cuidado al utilizarlas. Si estas funciones no son necesarias, por favor, no las incluyan en la lista blanca de `muon.json`.

| Función | Argumentos | Valor de retorno | Descripción |
| :------------------ | :---------------------------------- | :----------------------------- | :----------------------------------------- |
| `spawn(options)` | `options: MuonExecutorSpawnOptions` | `Promise<MuonExecutorProcess>` | Se inicia el subproceso, y se devuelve el controlador de manejo. |
| `loadLibrary(path)` | `path: string` | `Promise<MuonAdhocLibrary>` | Se lee los valores de `.so` y `.dll`, y se devuelve un control para uso en el FFI ad hoc. |

### Ejecución de procesos secundarios

`MuonExecutorSpawnOptions`:

| Propiedad | Tipo | Descripción |
| :--------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `command` | `string` | Es la ruta del archivo ejecutable, o el nombre del archivo ejecutable que se puede resolver desde `PATH`. Es un campo obligatorio; no se pueden utilizar cadenas vacías ni caracteres NUL. |
| `args` | `readonly string[]` | Se trata de argumentos de línea de comandos. No se realiza ninguna interpretación del shell; cada elemento se pasa directamente al subproceso correspondiente. |
| `cwd` | `string` | Es el directorio donde se encuentra el trabajo del subproceso. |
| `env` | `Record<string, string>` | Se trata de los valores que sobrescriben a las variables de entorno. Se fusionan con el entorno del proceso actual. No se pueden incluir caracteres como espacios en blanco, `=` o los caracteres NUL en las claves. |
| `daemon` | `boolean` | Se indica si el programa se iniciará como un demonio. Si se omite esta opción, se utiliza el valor `false`. |
| `onStdout` | `(chunk: Uint8Array) => void` | Se reciben los fragmentos de salida estándar, uno por uno. Si se especifica esto, los valores de `stdout` no se incluirán en el resultado de `wait()`. |
| `onStderr` | `(chunk: Uint8Array) => void` | Se reciben los bloques de error estándar, uno por uno. Si se especifica esto, los valores de `stderr` no se incluirán en el resultado de `wait()`. |

`MuonExecutorProcess`:

| Propiedad o función | Tipo | Descripción |
| :------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------------- |
| `processId` | `number` | Es el ID del subproceso que se ha iniciado. |
| `writeStdin(data)` | `(data: string \| BufferSource) => Promise<void>` | Se almacena el contenido en la entrada estándar, uno por uno. La cadena de caracteres se codifica en formato UTF-8, y se procesa en orden de llamada. |
| `closeStdin()` | `() => Promise<void>` | Después de procesar los datos que aún no han sido escritos, se cierra la entrada estándar. |
| `wait()` | `() => Promise<MuonExecutorSpawnResult>` | Esperamos a que se termine el proceso de ruta. Volveremos a utilizar el mismo Promise. |
| `kill()` | `() => Promise<void>` | Se solicita la terminación de todo el árbol de procesos que está siendo gestionado por el controlador en conexión. |
| `release()` | `() => Promise<void>` | Se libera el manejo nativo. La forma en que se maneja el proceso varía según `daemon`. |

`MuonExecutorSpawnResult`:

| Propiedad | Tipo | Descripción |
| :---------- | :----------- | :------------------------------------------------------------------- |
| `processId` | `number` | Es el ID del subproceso que se ha iniciado. |
| `exitCode` | `number` | Código de salida del proceso secundario. La promesa se resuelve incluso si el código es distinto de cero. |
| `stdout` | `Uint8Array` | Se trata de la secuencia de bytes que se recopila como salida estándar, cuando `onStdout` no está especificado. |
| `stderr` | `Uint8Array` | Se trata de una secuencia de bytes que se recopila como error estándar, cuando `onStderr` no está especificado. |

En el caso de `daemon: false`, el muon posee el árbol de procesos que se ha iniciado.
Se procede al cierre natural del proceso principal, `release()`, al liberación del contexto, o al cierre del proceso muon. De esta manera, se terminan todos los procesos que quedan en el árbol de procesos.

En el caso de `daemon: true`, `release()` se produce la liberación del contexto, o bien, no se envía ningún señal al final del proceso muon. De esta manera, se desmonta el árbol de procesos que está en ejecución.
`wait()` En ambos modos, la resolución se realiza basándose en la finalización del proceso raíz. Además, los controladores se liberan de forma automática.
Por lo tanto, en el caso de `daemon: true`, los procesos descendientes que quedan después de la terminación del proceso raíz también son desconectados.
Sin embargo, durante el tiempo en que el mando esté conectado, el valor `kill()` causará la terminación de todo el árbol de procesos, en ambos modos.

Cuando se libera el controlador, tanto los puertos de entrada/salida estándar del lado muon como los métodos de llamada también se cierran.
Los procesos desconectados pueden observar la llegada del final de la entrada estándar, así como el fracaso en la escritura en la salida y en el error estándar.
No es posible volver a conectarse al proceso de liberación.

En Linux, al iniciar el sistema, el grupo de procesos creado durante el proceso de arranque se trata como un árbol de procesos.
Si el proceso en sí se separa de ese grupo, entonces no se considera como parte de los objetos de gestión.
En Windows, los procesos que pertenecen a un “Job Object” son aquellos que están bajo su gestión.

En Windows, se puede especificar una ruta de acceso larga para el archivo a ejecutar en `command`. Los parámetros deben separarse en `args`. Si se trata simplemente de un nombre de comando, se buscará de acuerdo con las normas tradicionales. En `cwd`, se debe especificar el directorio de trabajo que, después de la ejecución, no deberá tener menos de 260 unidades de código UTF-16. El número máximo de parámetros que puede recibir el subproceso y los archivos que puede manejar, depende de las especificaciones del programa en cuestión. [Inicio de los procesos en Windows y directorios de trabajo](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory)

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

Por ejemplo, si se desea que el proceso continúe incluso después de la terminación de muon, se debe especificar el valor `daemon: true`.

```js
const service = await window.muon.executor.spawn({
  command: "node",
  args: ["service.js"],
  daemon: true,
});

await service.release();
```

### Carga de bibliotecas dinámicas y ejecución de funciones

`loadLibrary()` Carga la biblioteca dinámica especificada y permite que se puedan llamar a los puntos de entrada que se encuentran dentro de esa biblioteca.

Se puede utilizar el manejador devuelto (`MuonAdhocLibrary`) para identificar el punto de entrada a la función dentro de la biblioteca, y así obtener el objeto de función en JavaScript.
A través de este objeto de función, se pueden invocar las funciones de la biblioteca dinámica.

`MuonAdhocLibrary`:

| Función | Tipo | Descripción |
| :-------------------------------- | :----------------------------------------------------------- | :---------------------------------------------------------------- |
| `getFunction(name, signature)` | `<T>(name: string, signature: MuonAdhocSignature) => Promise<T>` | Se resuelve el problema relacionado con el símbolo nativo, y se devuelve una función proxy de JavaScript asíncrona. |
| `release()` | `() => Promise<void>` | Se rechaza la llamada nueva, y la biblioteca se libera después de que se complete la llamada en ejecución. |

Es necesario especificar, mediante el parámetro `getFunction()`, qué tipo de siglas se espera que tenga la función de la entrada en cuestión, en cuanto a los parámetros y los tipos de los valores devueltos.
Por lo tanto, no es posible llamar a los puntos de entrada de las señales que no están claras.

`MuonAdhocSignature` está relacionado con `{ argTypes, returnType }`. Para las constantes de tipo, se pueden especificar los valores `voidType`, `boolType`, `int8Type`, `uint8Type`, `int16Type`, `uint16Type`, `int32Type`, `uint32Type`, `int64Type`, `uint64Type`, `float32Type`, `float64Type`, `stringType`, `pointerType`, `bufferViewType`, `usizeType`.
Los números enteros de 64 bits y el valor `usize` se representan en JSON como cadenas decimales. En el lado de JavaScript, se pueden pasar los valores `number`, `bigint` y `string` como parámetros.

Los siguientes ejemplos muestran cómo se llaman a los elementos `malloc` y `free` dentro del conjunto `libc.so`

```ts
import {
  loadLibrary,
  pointerType,
  usizeType,
  voidType,
} from "muon:executor";

type MallocType = (size: MuonAdhocIntegerValue) => Promise<MuonNativePointer>;
type FreeType = (p: MuonNativePointer) => Promise<void>;

// Cargar libc.so
const library = await loadLibrary("libc.so");
try {
  // Obtener un objeto de función para malloc
  const malloc = await library.getFunction<MallocType>("malloc", {
    argTypes: [usizeType],
    returnType: pointerType,
  });

  // Obtener el objeto de función correspondiente a “free”
  const free = await library.getFunction<FreeType>("free", {
    argTypes: [pointerType],
    returnType: voidType,
  });

  // Llamar
  const p = await malloc(123n);
  await free(p);
} finally {
  await library.release();
}
```

- Todas las funciones de punto de entrada tienen como respuesta estándar un valor de retorno, es decir, un valor de retorno que se produce de forma sincrónica.
  Sin embargo, en el lado JavaScript, el objeto de función que devuelve `getFunction()` siempre devuelve `Promise<T>`.
  En otras palabras, en el interior del código, se llama a la función de punto de entrada de manera sincrónica. Pero en el lado de JavaScript, es necesario esperar a que `Promise<T>` se complete antes de proceder con `await`.
- La llamada a la función de punto de entrada se ejecuta en un hilo de trabajo temporal. Por lo tanto, incluso si la función bloquea la ejecución durante un período prolongado, esto no afectará el funcionamiento de muon.
  Sin embargo, si las bibliotecas cargadas en `loadLibrary()` se liberan en `release()`, es necesario que todos estos llamados a las funciones `Promise` se hayan completado. Si esto no ocurre, entonces `release()` permanecerá en estado de espera.

> Nota: Esta función está diseñada para ser utilizada de manera muy sencilla y en situaciones emergentes.
> Por ejemplo, los punteros a los valores de retorno y a los parámetros se manejan como `MuonNativePointer`. Además, muon no gestiona el derecho de propiedad sobre dichos valores.
> Además, en la definición de metadatos de tipo que se maneja en `getFunction()`, no es posible definir estructuras con cualquier tipo de estructura.
> En los casos en los que se deben manejar propiedades complejas relacionadas con las llamadas a las funciones, o en los casos en los que se traten instancias que requieren un tiempo de vida prolongado o que requieren un control estricto, se recomienda implementar esta solución como una plataforma muon normal.

## Espacio de nombres muon.fs

`window.muon.fs` Se trata de la operación sobre el sistema de archivos local.
Los valores `path`, `source`, `destination`, `target` de cada función representan las posiciones en el archivo.
Muchas funciones pueden especificar el valor `{ signal?: AbortSignal }` como último argumento.
Si se pasa un signal que ya ha sido abortado, este será rechazado de inmediato. Si el proceso de ejecución del mismo se aborta durante su ejecución, se solicitará la cancelación del proceso de ejecución nativo, en la medida en que sea posible.

En el entorno Linux, se utiliza GIO/GVfs. Por lo tanto, en el argumento de archivo que se pasa a la función normal `muon.fs`, se puede especificar tanto el camino local como una URI.
En el diálogo de archivos GTK, cuando el valor es `gtk.localOnly: false`, y el URI en GVfs se selecciona como resultado, ese URI puede ser pasado a la función normal `muon.fs`.
En entornos que no son Linux, la función normal `muon.fs` maneja caminos en el sistema de archivos local.
La implementación actual del backend de WebView en Android solo maneja los caminos del sistema de archivos que el sistema operativo Android permite. La URI `content://` actualmente está rechazada. La forma de especificarla directamente será algo que se abordará en etapas posteriores. También, `muon.fs.dialogs` no se publicará en Android, hasta que se implemente el mecanismo necesario para manejar ese URI.

En Windows, se pueden utilizar caminos largos para realizar operaciones como leer/escribir, listar, copiar, mover, eliminar y supervisar archivos. No es necesario que los administradores realicen ninguna operación especial ni que se modifiquen los ajustes del sistema operativo. Los caminos relativos se determinan a partir de los directorios existentes. El destino relativo indicado en `symlink()` se almacena en el enlace, utilizando expresiones relativas.

`realpath()` Devuelve el patrón absoluto habitual cuando se trata del mismo objeto. Se conservan los prefijos necesarios para representar correctamente nombres como `\\?\`, así como espacios en blanco o puntos al final de los nombres. El destino relativo devuelto por `readlink()` también se mantiene en su estado relativo. La ruta devuelta debe ser procesada sin eliminar los prefijos; luego, se pasa a la siguiente operación `muon.fs`. Los nombres devueltos por `readdir()` también deben ser procesados sin eliminar las letras. [Restricciones de configuración de Windows y longitud de los caminos](./limitation.md#rutas-largas-en-windows)

| Función | Argumentos | Valor de retorno | Descripción |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readFile(path, options?)` | `path: string`, `options?: { position?: number, length?: number, signal?: AbortSignal }` | `Promise<ArrayBuffer>` | Se lee el archivo binario. `position` indica la posición en la que se inicia la lectura; `length` indica la cantidad de bytes que se desean leer. Ambos valores deben ser enteros seguros, y además, ambos valores deben ser positivos. |
| `writeFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { position?: number, signal?: AbortSignal }` | `Promise<void>` | Se escriben los datos binarios. Cuando `position` se omite, se reemplaza todo el archivo. Cuando se especifica, los datos se escriben en la posición indicada. |
| `readTextFile(path, encoding, options?)` | `path: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<string>` | Se lee el archivo de texto en formato UTF-8. El archivo debe ser un formato UTF-8 válido, sin contenido de carácter NUL. Además, la cantidad de bytes raw debe estar dentro de los límites establecidos. |
| `writeTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Se reemplaza todo el contenido del archivo por texto en formato UTF-8. |
| `stat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | Se devuelven los metadatos siguiendo las conexiones simbólicas. Si la ruta no existe, se rechaza la solicitud. |
| `lstat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | Se devuelven los metadatos, sin seguir las conexiones simbólicas. |
| `exists(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<boolean>` | Si existe un paso y puede ser examinado, se devuelve el valor `true`. En caso de que se produzcan errores en el sistema de archivos durante el examen, se devuelve el valor `false`. |
| `access(path, options?)` | `path: string`, `options?: { mode?: readonly ("read" \| "write" \| "execute")[], signal?: AbortSignal }` | `Promise<boolean>` | Se devuelve el valor `true` si existe un paso y todas las modalidades de acceso especificadas están permitidas. Si se omite el valor `mode`, solo se realiza una verificación de la existencia del paso. |
| `readdir(path, options?)` | `path: string`, `options?: { withFileTypes?: false, signal?: AbortSignal }` | `Promise<string[]>` | Devuelve el nombre de la entrada en el directorio. |
| `readdir(path, options)` | `path: string`, `options: { withFileTypes: true, signal?: AbortSignal }` | `Promise<MuonFsDirent[]>` | Devuelve el nombre de la entrada en el directorio, así como los metadatos relacionados con ella. |
| `mkdir(path, options?)` | `path: string`, `options?: { recursive?: boolean, signal?: AbortSignal }` | `Promise<void>` | Se crea un directorio. Si se omite la opción `recursive`, entonces se utiliza el valor `false`. |
| `rm(path, options?)` | `path: string`, `options?: { recursive?: boolean, force?: boolean, signal?: AbortSignal }` | `Promise<void>` | Se elimina un archivo o directorio. Para eliminar un árbol de directorios, se necesita utilizar `recursive: true`. `force: true` sirve para evitar errores relacionados con la falta de acceso al camino de acceso al directorio. |
| `unlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Se eliminan los archivos o enlaces simbólicos. En el caso de los directorios, se rechaza su eliminación. |
| `rmdir(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Se elimina el directorio vacío. |
| `rename(oldPath, newPath, options?)` | `oldPath: string`, `newPath: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Se puede renombrar o mover el camino. |
| `copyFile(source, destination, options?)` | `source: string`, `destination: string`, `options?: { overwrite?: boolean, signal?: AbortSignal }` | `Promise<void>` | Por lo general, se copia el archivo original. Si `overwrite` no se especifica, entonces se utiliza `true`. |
| `appendFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Se agregan los datos binarios al final del archivo. Si el archivo aún no existe, se crea uno nuevo. |
| `appendTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Se agrega el texto en formato UTF-8 al final del archivo. Si el archivo aún no existe, se crea uno nuevo. |
| `truncate(path, length?, options?)` | `path: string`, `length?: number`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Se puede reducir o expandir el archivo a una longitud específica en bytes. `length` es un entero seguro que no es negativo. Si se omite este parámetro, se utiliza `0`. |
| `truncate(path, options)` | `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | Se pasa `options` como segundo parámetro, y el archivo se reduce a 0 bytes. |
| `realpath(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | Devuelve un patrón absoluto normalizado. Si no existe ningún patrón o componente, se rechaza la solicitud. |
| `readlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | Devuelve la dirección del enlace al enlace simbólico. |
| `symlink(target, path, type?, options?)` | `target: string`, `path: string`, `type?: "file" \| "dir" \| "junction"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Se crean enlaces simbólicos. Cuando `type` se omite, se utiliza `"file"`. `"dir"` y `"junction"` sirven para crear enlaces a directorios. |
| `symlink(target, path, options)` | `target: string`, `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | Se pasa `options` como tercer parámetro, para crear un enlace al archivo. |
| `watch(path, listener, options?)` | `path: string`, `listener: (event: MuonFsWatchEvent) => void \| Promise<void>`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsWatcher>` | Se supervisan los elementos que se encuentran en el camino especificado, así como los elementos que se encuentran en el directorio correspondiente. El watcher devuelve los resultados de esa supervisión. |

- La capa nativa limita la lectura en cada operación de `readFile()`. El límite predeterminado es de 64 MiB (`67108864` bytes).
  Si el valor de `length` supera el límite establecido, se rechaza el `Promise` antes de que se realice el acceso al archivo.
- Si se omite `length`, entonces todos los bytes desde `position` hasta el final del archivo deben estar dentro de los límites establecidos. No se realiza ningún ajuste implícito para reducir el tamaño del archivo hasta ese límite.
  Si `length` se encuentra dentro de los límites establecidos, y `position` se encuentra después del final del archivo, se devuelve un `ArrayBuffer` vacío. En el caso de `length: 0`, tampoco se accede al archivo, por lo que se devuelve un `ArrayBuffer` vacío.
- Para `readTextFile()`, la capa nativa aplica otro límite independiente a los bytes sin procesar de cada lectura. Por defecto es de 64 MiB (`67108864` bytes).
  Se puede leer la fuente que está justo en el límite superior. Sin embargo, las fuentes que superan ese límite no se reducen. Antes de realizar la verificación en formato UTF-8/NUL ni la conversión de la cadena de texto, se rechaza el `Promise`.

El límite superior puede modificarse a través de la configuración de los plugins incorporadas en `muon.json`. La sintaxis de la API de JavaScript no cambia.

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

`fs.readFile.maxBytes` y `fs.readTextFile.maxBytes` son cadenas de enteros decimales sin signo que expresan bytes. No se admiten cadenas vacías, signos, espacios, separadores decimales, notación exponencial ni sufijos de unidad. Los valores deben estar en el intervalo `uint64_t`. Se admiten los ceros iniciales y `"0"`.
En el caso en que `fs.readFile.maxBytes` sea igual a `"0"`, solo el rango vacío tendrá éxito. En cambio, si `fs.readTextFile.maxBytes` es igual a `"0"`, solo la fuente vacía tendrá éxito. Los valores incorrectos no se fallan hacia los valores predeterminados; en lugar de eso, se falla la inicialización de los plugins incorporadas.
Los dos límites máximos son independientes entre sí; cada uno de ellos se aplica únicamente a las funciones correspondientes. Ninguno de ellos representa la suma de varias operaciones.

`MuonFsStats`:

| Propiedad o método | Tipo | Descripción |
| :------------------ | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| `type` | `"file" \| "directory" \| "symlink" \| "blockDevice" \| "characterDevice" \| "fifo" \| "socket" \| "other"` | Es el tipo de entrada. |
| `size` | `number` | Por lo general, se trata del tamaño en bytes del archivo. En otros casos, es igual a `0`. |
| `mtimeMs` | `number` | Es el momento de la actualización final. Se expresa en milisegundos desde el “epoch” de Unix. |
| `readonly` | `boolean` | Cuando no se ha configurado ningún bit de derecho a escritura, el valor es `true`. |
| `isFile()` | `() => boolean` | En el caso de `type === "file"`, se devuelve `true`. |
| `isDirectory()` | `() => boolean` | En el caso de `type === "directory"`, se devuelve `true`. |
| `isSymbolicLink()` | `() => boolean` | En el caso de `type === "symlink"`, se devuelve `true`. |

- `MuonFsDirent` es un tipo que consiste en añadir `name: string` a `MuonFsStats`.
- `name` Es el nombre de la entrada relativa, que proviene de la carpeta que se ha leído.

`MuonFsWatchEvent`:

| Propiedad | Tipo | Descripción |
| :---------- | :-------------------------------- | :----------------------------------------------------------------- |
| `eventType` | `"rename" \| "change" \| "error"` | Se trata de un tipo de notificación. La creación y eliminación de dichas notificaciones se notifican mediante el botón `"rename"`. |
| `filename` | `string \| null` | Es el nombre del artículo que ha sido modificado. En el caso de una modificación en el propio objeto de supervisión, el valor es `null`. |
| `message` | `string` | Este es el mensaje de error en el caso de `eventType === "error"`. |

- La versión para Android espera hasta que se reciban las notificaciones de cambio desde el sistema operativo. Incluso si los objetos que se vigilan se reemplazan o eliminan, la vigilancia continúa. Si hay demasiadas notificaciones sin procesar en el sistema operativo, se notificará la diferencia entre el estado en el que se encontraba al final y el estado actual. Si no es posible continuar con la vigilancia, se notificará el valor `error` y se finalizará la vigilancia. [Notificaciones e limitaciones relacionadas con Inotify](https://man7.org/linux/man-pages/man7/inotify.7.html)
- La versión de escritorio verifica periódicamente el estado de los pasos realizados, y notifica las diferencias en comparación con la última vez.
- `MuonFsWatcher` posee `close(): Promise<void>`.
- `close()` No hay problema alguno en llamarlo varias veces.
- Cuando el `listener` de la función `watch()` devuelve un `Promise` que ha generado una excepción o que ha sido rechazado, esa error se ignora.
  Si el creación del watcher se cancela antes de completarse, entonces se produce un error y se devuelve el valor `watch()`. Si el creación del watcher se cancela después de completarse, entonces el watcher se cierra.
- Se admiten hasta 16 observadores del sistema de archivos simultáneos por contexto de ejecución de JavaScript en el escritorio y por WebView en Android.
  Cuando se supera el límite en la versión de escritorio, `watch()` será rechazado en `"Filesystem watcher limit exceeded"`, antes de que se inicie la primera captura de imágenes.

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

## Espacio de nombres muon.fs.dialogs

`window.muon.fs.dialogs` Se mostrará el diálogo de archivos nativos.
Las funciones de este espacio de nombres no crean ni modifican archivos o directorios. Simplemente devuelven los caminos o URI que el usuario haya seleccionado.

Los resultados de la selección de Windows pueden ser nombres cortos en formato 8.3, o caminos que incluyen el carácter `\\?\`. No siempre es cierto que el directorio inicial es el mismo que el nombre del archivo. Por favor, pasen el camino devuelto directamente a `muon.fs`. La compatibilidad con la entrada/salida de archivos y con los nombres largos de los directorios es un requisito adicional. [Descripción del shell de Microsoft](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

| Función | Argumentos | Valor de retorno | Descripción |
| :---------------------------- | :---------------------------------- | :------------------------ | :---------------------------------------------------------------------------- |
| `selectFile(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | Se mostrará un diálogo donde se puede seleccionar un archivo. Para cancelar la selección, se utiliza el valor `null`. |
| `selectFiles(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | Se mostrará un diálogo donde se pueden seleccionar varios archivos. En caso de cancelar la selección, se obtiene un arreglo vacío. |
| `selectDirectory(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | Se mostrará un diálogo donde se puede seleccionar un directorio. Para cancelar la selección, se debe seleccionar el valor `null`. |
| `selectDirectories(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | Se mostrará un diálogo donde se pueden seleccionar varios directorios. En caso de cancelar la selección, se obtiene un array vacío. |
| `selectSaveFile(options?)` | `options?: MuonFsSaveDialogOptions` | `Promise<string \| null>` | Se mostrará un diálogo donde se puede elegir el lugar donde se guardará el archivo. Para cancelar la operación, se debe seleccionar `null`. |

Opciones comunes

| Propiedad | Tipo | Descripción |
| :------------ | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal` | `AbortSignal` | Es una señal que interrumpe las operaciones relacionadas con el diálogo. |
| `title` | `string` | Es el título del diálogo. |
| `defaultPath` | `string` | Se trata de una URI o ruta de acceso inicial. En GTK, cuando se utiliza `gtk.localOnly: false`, también se puede recibir una URI de GVfs. |
| `buttonLabel` | `string` | Es la etiqueta que se utiliza para indicar el botón de decisión. |
| `modal` | `boolean` | Se trata de si se debe desactivar la vista del navegador que hizo la llamada, mientras esta se encuentre en estado de diálogo. Si se omite esta opción, se utiliza el valor `true`. En el caso de `true`, el diálogo se abortará cuando la ventana a la que se refiere se cierre. |
| `showHidden` | `boolean` | Si el backend está configurado de manera adecuada, se mostrarán los archivos ocultos. |
| `filters` | `readonly { name: string, extensions: readonly string[] }[]` | Se trata de una filtración según el tipo de archivo. `extensions` puede especificarse como `"png"`, `".png"`, `"*.png"`, `"*"`, etc. Cada filtro requiere un valor no vacío, `name`, además de uno o más extensiones. |
| `gtk` | `MuonFsGtkDialogOptions` | Son opciones propias de GTK. |
| `win32` | `MuonFsWin32DialogOptions` | Son opciones propias de Win32. |

`MuonFsSaveDialogOptions` Además de las opciones comunes, se pueden especificar lo siguiente.

| Propiedad | Tipo | Descripción |
| :----------------- | :-------- | :------------------------------------------------------------- |
| `defaultName` | `string` | Es el nombre del archivo inicial que se mostrará en el diálogo de salvado. |
| `confirmOverwrite` | `boolean` | Antes de reemplazar los archivos existentes, es necesario verificar lo que se va a hacer. Si se omite esta opción, se utiliza el valor `true`. |

Opciones propias de GTK

| Propiedad | Tipo | Descripción |
| :-------------- | :------------------ | :--------------------------------------------------------------------------------------------------- |
| `localOnly` | `boolean` | Se limita a los archivos locales únicamente. En caso de omisión, se utiliza el valor `false`. Es posible que el URI devuelto provenga de la ubicación GVfs. |
| `createFolders` | `boolean` | En el diálogo que aparece para seleccionar la carpeta donde se guardará el archivo, se permite crear esa carpeta. |
| `mimeTypes` | `readonly string[]` | Se trata de filtros adicionales para los tipos MIME. Cada elemento es una cadena de texto que no está vacía. |

Opciones propias de Win32

| Propiedad | Tipo | Descripción |
| :------------------- | :-------- | :--------------------------------------------------------------------- |
| `forceFilesystem` | `boolean` | Se permite seleccionar únicamente aquellos elementos de shell que estén respaldados por el sistema de archivos. |
| `noDereferenceLinks` | `boolean` | En lugar de devolver la referencia a los atajos o enlaces, se devuelve el propio elemento de enlace. |
| `dontAddToRecent` | `boolean` | La ubicación seleccionada no se agrega a los documentos que se han utilizado recientemente. |
| `noValidate` | `boolean` | Se permite introducir caminos que no pasen la verificación de shell habitual. |
| `strictFileTypes` | `boolean` | Se restringe el nombre del archivo introducido a los tipos de archivos que ya están configurados. |
| `pathMustExist` | `boolean` | Se requiere que exista un camino de selección. |
| `fileMustExist` | `boolean` | Se requiere que existan los archivos seleccionados. |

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
