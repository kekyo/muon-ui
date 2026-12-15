# Compilar y distribuir aplicaciones para Android

Con el paquete npm de muon-ui puedes crear un APK de Android que incluya los recursos web. Usa la compilación de Vite y la CLI pública sin editar los archivos de Gradle ni el código JNI. El APK distribuido funciona sin servidor de desarrollo.

En la CLI pública, es posible crear APK de debug y APK de versión lanzada, firmados. En el caso de [Servicios en segundo plano](services.md), se puede utilizar JavaScript/TypeScript que funcione en C/C++ o con QuickJS. La generación de archivos AAB mediante FCM y la CLI pública no está disponible en este caso.

## Requisitos

| Elemento | Requisitos |
| --- | --- |
| Equipo de compilación | Linux x64 |
| Node.js/npm | Probado con Node.js 24. Deben cumplirse los requisitos de ejecución de Vite y las demás dependencias |
| JDK | De 17 a 25. Probado con 21.0.12.1 y 25.0.3 |
| Android SDK | Platform `platforms/android-37.0`, Build Tools `build-tools/36.0.0` |
| Gradle/AGP | Gradle 9.4.1 y AGP 9.2.1 mediante el Gradle Wrapper incluido |
| ABI de la aplicación | `arm64-v8a` y `x86_64`. Por defecto, ambos están incluidos. |
| Dispositivo | Probado en un Pixel 6 con API 37 y en el emulador x86_64 con las API 33, 35, 36 y 37. Páginas de 16 KiB probadas con las API 36 y 37 |

Para compilar una aplicación normal no necesitas el NDK, CMake ni el código fuente de muon. El paquete npm contiene los componentes Java y nativos de muon en un AAR precompilado. Necesitas conexión a la red para descargar Gradle, AndroidX y otras dependencias por primera vez. Puedes compilar sin Android Studio ni un dispositivo conectado.

La API mínima necesaria para instalar el APK es 24. Además de la versión del sistema operativo, también se requiere la función WebView. La función WebView requiere `WEB_MESSAGE_LISTENER`, `WEB_MESSAGE_ARRAY_BUFFER` y `DOCUMENT_START_SCRIPT`. En caso de que falte alguna de estas funciones, se mostrará una mensaje de error en la pantalla de inicio. Los valores de WebView que se han verificado son: 153.0.8010.36 para el Pixel 6, y 149.0.7827.5 para el emulador. La configuración de 16 KiB para el archivo APK en formato arm64 ya ha sido verificada. La verificación de ejecución se realiza en el formato arm64, con una cantidad de 4 KiB para el Pixel 6. En el emulador x86_64, se utilizan valores de 4 KiB y 16 KiB para dicha verificación. [Detección de funciones de WebView](https://developer.android.com/reference/androidx/webkit/WebViewFeature) [Adaptación a páginas de 16 KiB](https://developer.android.com/guide/practices/page-sizes)

Se deben preparar el JDK y [Android CLI](https://developer.android.com/tools/agents/android-cli). Después de verificar la licencia del SDK, se deben instalar los paquetes de SDK que se necesiten.

```bash
export JAVA_HOME=/path/to/jdk-21
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
android --sdk="$ANDROID_HOME" sdk install platforms/android-37.0 build-tools/36.0.0 platform-tools
```

La ubicación de los SDK y JDK debe adaptarse a las necesidades del entorno. El archivo `platform-tools` se utiliza durante la instalación en el dispositivo real. El archivo `prepare` de muon sirve para diagnosticar cualquier problema relacionado con la falta de SDK/JDK o con las versiones incompatibles, y también para preparar la versión estable de Gradle. No se realiza la instalación de SDK/JDK ni se aceptan licencias para estos componentes.

## Añadir muon a un proyecto de Vite

En los proyectos existentes que utilizan Vite y TypeScript, se añadirá el componente muon-ui como un componente dependiente del proyecto.

```bash
npm install -D muon-ui
```

Se configural plugin muon en el archivo `vite.config.ts` de la siguiente manera. Por favor, mantengan los plugins existentes, como los de React. A continuación, veamos un ejemplo en el modo simple. En cuanto al modo validate, donde se especifican los módulos virtuales y las funciones permitidas para su importación, se explicará más adelante.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [muon({
    pluginAccess: false,
    build: { targets: ['android'] },
  })],
});
```

Se deben escribir los datos de la aplicación en el archivo `muon.json`, que se encuentra directamente bajo el proyecto. La imagen `icons/app.png` debe ser reemplazada por su propia imagen PNG. Si se utiliza la imagen predeterminada, entonces se puede omitir el campo `icon`.

```json
{
  "android": {
    "applicationId": "com.example.notes",
    "label": "Muon Notes",
    "versionCode": 1,
    "versionName": "1.0.0",
    "abis": ["arm64-v8a", "x86_64"],
    "icon": "icons/app.png"
  },
  "config": { "channel": "production" }
}
```

Se realiza el diagnóstico del SDK/JDK y se prepara el entorno para Gradle.

```bash
npx muon prepare --target android
```

`muon build` Utiliza la configuración Vite mencionada anteriormente para llevar a cabo la generación del APK de depuración, desde la construcción del asset web hasta la finalización del proceso.

```bash
npx muon build --target android
```

También es posible generar el mismo APK de depuración utilizando `vite build`. Es suficiente utilizar uno de los dos métodos: `muon build` o `vite build`.

```bash
npx vite build
```

La salida del APK se encuentra en el archivo `dist-muon/android/com.example.notes-1-debug.apk`. En el archivo con el mismo nombre, `.json`, se registran información como la variante, el estado de firma, el ABI, el ID de la aplicación y la versión. También se pueden obtener los resultados en el archivo `--json` del CLI. El archivo `.muon/android` es un área que se reemplazará en la próxima versión del software. Por lo tanto, no lo edite directamente.

Android se selecciona de forma explícita mediante la opción `--target android` o utilizando la configuración de Vite. Los objetivos establecidos, como `--all`, son destinados a dispositivos de escritorio. La función de inicio automático de Android desde el servidor de desarrollo de Vite, así como la HMR, no están incluidas en el alcance de este proyecto.

En proyectos en los que no se ha configurado el plugin Vite de muon, se puede especificar los recursos web que ya han sido compilados, utilizando la opción `--assets`.

```bash
npx muon build --target android --assets ./dist
```

## Configuración y API de muon

Cada uno de los elementos de `android` también puede especificarse en los `build.android` de Vite. La prioridad se determina según la especificación explícita de Vite/API, `muon.json`, o según los valores predeterminados. Los `--app-id` y `--name` de la CLI reemplazan los ID y etiquetas de `muon.json`. Si existen valores explícitos `build.android.applicationId` y `label`, estos se tomarán en consideración.

| Elemento | Descripción y valor predeterminado |
| --- | --- |
| `applicationId` | Identificadores para la instalación y actualización. Si se omite, se genera `dev.muon.…` a partir del nombre del paquete. |
| `label` | Nombre que se muestra en el paquete. Por defecto, es el nombre del paquete. |
| `versionCode` | Números enteros de 1 a 2100000000. El valor predeterminado es 1. Se incrementa este valor con cada versión del producto. |
| `versionName` | Indica la versión del software. Por defecto, es la versión `package.json`. |
| `abis` | ABI incluidas. De forma predeterminada se incluyen las dos compatibles. |
| `minSdk` | El nivel mínimo de API necesario para la instalación. Se puede especificar un número entero que indique el nivel de API mínimo necesario para la ejecución del programa (por defecto es 24), hasta el nivel de API deseado. [Nivel de API de Android](https://developer.android.com/guide/topics/manifest/uses-sdk-element) |
| `features` | Para cada función, se debe especificar si es obligatoria o no. Si es obligatoria, se utiliza el valor `true`; si es opcional, se utiliza el valor `false`. Por ejemplo, `{"android.hardware.usb.host": true}` indica que la función USB Host es obligatoria. El valor por defecto es vacío. [Declaración de funciones en Android](https://developer.android.com/guide/topics/manifest/uses-feature-element) |
| `icon` | Ruta de la imagen PNG |
| `libraries` | Los caminos a los archivos JAR y AAR que se integran en el APK. El manifiesto y los recursos del archivo AAR se integran en la aplicación. Las bibliotecas nativas se especifican como plugins o como sus dependencias. [Biblioteca de Android](https://developer.android.com/studio/projects/android-library) |
| `permissions` | Un array con los nombres completos de las permisos que indica la aplicación. Por defecto, el array está vacío. [Permisos añadidos al compilar y permisos en tiempo de ejecución](#permisos-añadidos-al-compilar-y-permisos-en-tiempo-de-ejecución) |
| `permissionTargets` | Tabla que muestra la correspondencia entre los nombres de las autorizaciones que se pueden consultar o solicitar desde la página, y los nombres de las autorizaciones en Android. Las autorizaciones correspondientes también se añadirán al archivo Manifest. |
| `sdkPath` | Ubicación del SDK. Si se omite, se detecta mediante `ANDROID_HOME`, `ANDROID_SDK_ROOT` o adb en PATH |
| `plugins` | Plugins precompilados que se describen más adelante. La lista está vacía por defecto |
| `systemBars` | Barra de sistema y disposición de los contenidos al inicio del sistema |
| `notifications` | Icono pequeño de notificación y canal estático |
| `signing` | Configuración de firma de lanzamiento, como se describirá más adelante. |
| `fcm`, `quickjs` | No se ha proporcionado información al respecto. Se ha omitido o se aceptan únicamente valores falso. |

La base de los caminos relativos en el archivo `muon.json` es el directorio en el que se encuentra ese archivo. La ruta que se pasa desde Vite/API se basa en la ruta principal del proyecto. Si se desea cambiar el SDK mediante la opción `prepare`, se deben especificar las variables de entorno, el archivo `muon.json` o la opción `--sdk-path`.

La URL predeterminada para iniciar la página de empaquetamiento es `https://main.asset.muon.invalid/index.html`. Si en `base` de Vite existe algún subdirección, esa también se utilizará. En la página de empaquetamiento, se especifica `asset://main/…`. Para las páginas que se distribuyen desde el servidor, se utiliza la URL HTTPS, especificada en `browser.startPage`. Las API nativas pueden ser utilizadas únicamente en los mainframes que abren desde la misma fuente que la URL de inicio.

En `android.web.resourceOrigins`, se debe especificar un origen HTTPS adicional para que la página pueda obtener imágenes u otros contenidos. Si se desea obtener videos desde los servicios HTTP presentes en el dispositivo, se debe especificar un directorio como `/video/` en `android.web.loopbackResourcePaths`. Para añadir procesos adicionales a las aplicaciones web existentes, se debe especificar el archivo JavaScript en `android.web.documentStartScript`. muon se encarga de integrar este archivo en el APK. Se ejecuta en el mainframe autorizado, justo después de la inicialización de la API de muon.

Cuando se utiliza una autoridad de certificación personal, se debe especificar en `android.web.certificateAuthority` el certificado de CA público, en formato PEM o DER. El alcance de confianza en este certificado es el host correspondiente a la URL de inicio. Si se conecta a la página de inicio desde una red LAN, a partir de la versión 17 de Android, se debe sumar `android.permission.ACCESS_LOCAL_NETWORK` a `android.permissions`. Si, en la primera vez que se realiza el proceso de lectura, no se tienen los permisos necesarios, se puede volver a intentarlo, seleccionando la opción “Allow local network access” en la pantalla de error. [Configuración de las certificaciones en Android](https://developer.android.com/privacy-and-security/security-config) [Derechos de acceso a la red LAN](https://developer.android.com/privacy-and-security/local-network-permission)

En la información de ubicación, se utiliza el valor `navigator.geolocation`. En `android.permissions`, se especifica el valor `android.permission.ACCESS_COARSE_LOCATION`. En las aplicaciones que requieren una ubicación precisa, también se especifica el valor `android.permission.ACCESS_FINE_LOCATION`. Cuando el usuario solicita información de ubicación en la pantalla, se abre la pantalla de consentimiento en Android.

La API muon se inicializa antes que el JavaScript de la aplicación. No es necesario importar ningún adaptador especial. A continuación, se muestra un ejemplo de cómo utilizarla en TypeScript, en modo simple.

```ts
import type {} from 'muon-ui';

const runtime = await window.muon.environments.getRuntimeInfo();
const config = await window.muon.environments.getConfigValues();
await window.muon.fs.writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await window.muon.fs.readTextFile('note.txt', 'utf8');
```

En el modo simple, si se omite `plugin.plugins`, se publicarán las funciones internas que se encargan de ese proceso. Para que la función de notificación esté disponible, es necesario que se configure también el atributo `notifications.enabled: true`. En los casos en que se indique claramente, solo esa lista será la que sea considerada como válida. En listas que no contienen colas vacías, ni el elemento `internal`, no se publicarán las funciones internas. En cada entrada, se puede restringir la función utilizando el atributo `allow`. Incluso cuando se construye el RPC de forma directa, se verifican las permisos en el lado nativo.

### Permisos añadidos al compilar y permisos en tiempo de ejecución

muon incluye las permisos que la aplicación especifica en `android.permissions`, además de los permisos adicionales que se requieren según las funciones que se utilicen. Estos permisos se declaran en el manifiesto del APK, evitándose así la duplicación de permisos. Cuando se escriben los permisos en el archivo de configuración, es necesario añadir `android.permission.` al principio del nombre de cada permiso.

| Función o configuración de la aplicación | Las permisos que muon añade durante el proceso de compilación | Lo que los desarrolladores especifican o requieren. |
| --- | --- | --- |
| Comunicación externa con WebView | El uso de WebView no es suficiente para realizar ningún tipo de agregación. | Se declara que `INTERNET` es un valor que se le asigna durante el proceso de instalación. |
| El servicio `io.http.origins` tiene una conexión al destino especificado, o se ha especificado el destino `io.server.listen`. | `INTERNET` | No es necesario incluir notas relacionadas con las mismas autorizaciones. En el caso de utilizar HTTP sin encriptación, se deben especificar los destinos de conexión que se permiten, utilizando el origen indicado en `http://`. muon permite que la comunicación en formato no encriptado sea posible únicamente en ese host, según lo establecido en la configuración de seguridad de red. |
| Servicios Android incluidos | `FOREGROUND_SERVICE`, según el tipo de servicio correspondiente. `FOREGROUND_SERVICE_*`, `POST_NOTIFICATIONS`. En `shortService`, no existen permisos específicos para cada tipo de servicio. | En `services.<id>.android`, se especifican los valores de `foregroundServiceType` y `notification`, que son adecuados para cada propósito. En `specialUse`, también es necesario incluir `specialUseSubtype`, que indica el propósito o uso de dicho elemento. |
| Debe incluir al menos una de las servicios “native” o QuickJS. | `RECEIVE_BOOT_COMPLETED` Y también, un receptor que recibe la notificación de que el terminal se ha iniciado con éxito. Se realiza esta operación incluso cuando los valores iniciales de todos los servicios estén en “OFF”. | No es necesario tener permisos ni registrar manualmente a los receptores. Los permisos de recepción se otorgan durante la instalación. En los APK que no cuentan con servicios, muon no se agrega automáticamente en ninguno de los dos casos. |
| Haga que las notificaciones locales sean activas (`notifications.enabled: true`). | `POST_NOTIFICATIONS` | En Android 13 y versiones posteriores, para mostrar las notificaciones normales, es necesario solicitar el permiso del usuario a través de la pantalla, utilizando el código `muon.permissions.request("notifications")`. Los servicios de ForaGround pueden comenzar, incluso sin esta autorización. Es necesario enviar una notificación al inicio. |

Para que los servicios se inicien automáticamente después de reiniciar la terminal, por favor, abra la aplicación una vez después de la instalación. La configuración al momento de desbloquear la aplicación por primera vez es la misma que cuando se inicia la aplicación por primera vez. El valor inicial de `services.<id>.autostart` está configurado como “OFF”. Si el usuario lo cambia, se priorizará el valor guardado. Los servicios configurados como “ON” se iniciarán sin necesidad de abrir la pantalla, siempre que se cumplan las condiciones de inicio de Android. [Inicio automático tras reiniciar el dispositivo](services.md#inicio-automático-tras-reiniciar-el-dispositivo) [Permisos de recepción de mensajes de difusión en Android](https://developer.android.com/reference/android/Manifest.permission#RECEIVE_BOOT_COMPLETED)

Por ejemplo, para conectarse a un sitio web externo que utilice HTTPS desde WebView, se debe especificar lo siguiente

```json
{
  "android": { "permissions": ["android.permission.INTERNET"] }
}
```

Por defecto, se busca en el orden `muon.json5`, `muon.jsonc`, `muon.json`. Se lee el archivo que se encuentre primero. Si se especifica `build.android.permissions` en Vite, ese array tendrá prioridad sobre el array del archivo de configuración. En el siguiente ejemplo, `android.permission.INTERNET` se incluye en la lista de permisos después de la compilación. Para realizar cambios, es necesario editar la configuración original y luego volver a compilar el programa. [apkanalyzer del Android SDK](https://developer.android.com/tools/apkanalyzer)

```bash
npx muon build --target android
apkanalyzer manifest permissions dist-muon/android/com.example.notes-1-debug.apk
apkanalyzer manifest print dist-muon/android/com.example.notes-1-debug.apk
```

Solo con la declaración hecha en el Manifesto, no se abrirá el diálogo de permisos durante la ejecución del programa. Por ejemplo, en los servicios de información de ubicación, además del `FOREGROUND_SERVICE_LOCATION` que añade muon, los desarrolladores de aplicaciones deben declarar `ACCESS_COARSE_LOCATION` o `ACCESS_FINE_LOCATION` para obtener el permiso del usuario. Para iniciar en modo de fondo, también es necesario obtener el permiso de `ACCESS_BACKGROUND_LOCATION`, según las condiciones establecidas. Desde la pantalla, se pueden solicitar los permisos declarados de la siguiente manera. [Requisitos de los servicios de información de ubicación](https://developer.android.com/develop/background-work/services/fgs/service-types#location) [Permisos de notificación en Android](https://developer.android.com/develop/ui/compose/notifications/notification-permission) [Configuración de seguridad en la red](https://developer.android.com/privacy-and-security/security-config)

### Permisos de Android en tiempo de ejecución

Para utilizar las permisos desde la página, es necesario declarar el nombre del objeto y el nombre del permiso correspondiente a Android en `android.permissionTargets`. Por ejemplo, si se especifica `{ "mic": "android.permission.RECORD_AUDIO" }`, se añaden `muon.permissions.mic.getState` y `muon.permissions.mic.request` a la lista de funciones permitidas. De esta manera, se puede consultar el valor correspondiente a `muon.permissions.getState("mic")` en la página. Además, en el Activity que se encuentra en el primer plano, se puede llamar a `muon.permissions.request("mic")` para obtener permiso. Para utilizar otro objeto, también se debe permitir que se realicen las operaciones con ese objeto.

El valor devuelto puede ser `"granted"` (permisible), `"denied"` (no permisible) o `"not-required"` (en este OS, no es necesario cumplir con esta condición). Si el OS interrumpe la ejecución de la solicitud, o si la pantalla no está visible, el Promise fallará. [Permisos de ejecución en Android](https://developer.android.com/training/permissions/requesting)

Los plugins que requieren permisos por cada máquina, registran `muon.permissions.<target>.getState` y `muon.permissions.<target>.request` en la lista de plugins nativos existentes. Los parámetros reciben el ID de conexión emitido por el plugin (en forma de cadena de texto), y devuelven el estado de autorización en forma de cadena de texto. Las operaciones que no involucran la especificación de la máquina pueden registrarse sin necesidad de pasar ningún parámetro. Se retrasan las solicitudes hasta que se reciban los resultados del OS. Cuando se desconecta el dispositivo, las solicitudes dirigidas al ID antiguo se consideran fallidas, y se utiliza el valor `permission_target_gone` para indicar que dicha solicitud no tuvo éxito. Cuando se abra la máquina, asegúrese de que los plugins obtengan la autorización necesaria.

Por ejemplo, si una plataforma registra un objeto llamado `attachments`, la página llamará a `muon.permissions.request({ id: "attachments", resourceId: connectionId })`. En el modo `validate`, se importan los valores desde `muon:permissions` hasta `request`. A este llamador se le permite utilizar `muon.permissions.attachments.request`. La lista de permisos se encuentra en los detalles de la plataforma que proporcional plugin. Si son necesarias clases o archivos Manifest específicos para Android, se incluyen en el archivo AAR del plugin, en el directorio `android.libraries`.

### Importaciones en modo validate

Se debe eliminar la configuración `pluginAccess: false` en Vite. Luego, en el archivo `muon.json`, se deben especificar los nombres de las funciones y los módulos que están permitidos para su importación.

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "internal",
      "imports": [{
        "sources": ["src/**"],
        "allow": ["muon.environments.*", "muon.fs.readTextFile", "muon.fs.writeTextFile"]
      }]
    }]
  }
}
```

```ts
import type {} from 'muon-ui';
import { getRuntimeInfo } from 'muon:environments';
import { readTextFile, writeTextFile } from 'muon:fs';

const runtime = await getRuntimeInfo();
await writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await readTextFile('note.txt', 'utf8');
```

En `sources` se debe especificar la ruta de acceso a las fuentes de código en la ruta del proyecto. En `packages`, se deben indicar los nombres de los paquetes de npm que se permiten. Vite verifica directamente el import. La combinación del ID de la capacidad generada y la función es verificada por el lado nativo. En el modo validate, no se revelará el valor `window.muon`. Los nombres de funciones que no se corresponden con ninguna función disponible, o aquellos casos en los que no existe ninguna función que se pueda utilizar, causarán errores durante el proceso de compilación. El JavaScript para Android y para el escritorio deben ser compilados por separado, indicando cada uno de los destinos a los que se van a dirigir.

Cuando se omite el parámetro `plugin.pages`, se reciben llamadas RPC desde el marco principal del recurso de confianza. Los valores que se pueden especificar son `asset://main/**` y `https://main.asset.muon.invalid/**`. En el caso de un array vacío, se detiene el proceso de conexión; además, las condiciones no cumplidas, como las relacionadas con pasos específicos, son rechazadas durante el proceso de compilación.

`sources` y `packages` son pruebas de importación durante el proceso de compilación. El código que obtiene capacidades válidas dentro de la misma página puede llamar a RPC dentro de ese alcance de autorización. No se garantiza la autenticación durante la ejecución, ni se asegura que el acceso desde un iframe del mismo origen a la página principal se realice de manera separada. Los datos de origen que se notifican por WebMessage son el origen y el marco principal; no incluyen el nombre del archivo JS ni la URL completa del documento. [Especificaciones de WebMessageListener](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener) [Limitaciones en Android](./limitation.md#backend-de-android-webview)

La ruta relativa de `muon.fs` se refiere al área de archivos dedicada exclusivamente a la aplicación. Si se utiliza el mismo ID de aplicación y clave de firma, se pueden seguir utilizando los datos almacenados después de la actualización. Sin embargo, es importante tener en cuenta que, al desinstalar la aplicación, los datos se eliminarán. El diálogo de selección de archivos no está disponible en `content://`. Para obtener más información sobre el uso de la API, consulte [Referencia de los plugins internas](./muon-built-in-plugin-reference.md). Las funciones que no son compatibles con Android no se publicarán, y en algunos casos, se reemplazarán por funciones “no-op”.

La versión para Android no aplica las restricciones de destino establecidas en la versión CEF, como `network.allow`. El protocolo HTTP está desactivado por defecto. Las funciones de comunicación que requieren permisos específicos, como las autorizaciones relacionadas con la red local, no están disponibles en las rutas públicas. [Permisos añadidos al compilar y permisos en tiempo de ejecución](#permisos-añadidos-al-compilar-y-permisos-en-tiempo-de-ejecución) [Limitaciones en Android](./limitation.md#backend-de-android-webview) [Permisos de red local en Android](https://developer.android.com/privacy-and-security/local-network-permission)

## Barras del sistema y área segura

La barra de estado y la barra de navegación de Android pueden controlarse de forma independiente en `muon.android.systemBars`. Los ajustes necesarios para el inicio se indican en `android.systemBars` de `muon.json`, o en `build.android.systemBars` de Vite.

```json
{
  "android": {
    "systemBars": {
      "statusBar": { "visible": true, "icons": "dark" },
      "navigationBar": { "visible": true },
      "contentLayout": "safe-area"
    }
  }
}
```

La configuración predeterminada es `safe-area`. Incluso cuando el sistema operativo dibuja hasta la parte posterior de la barra, muon asegura que haya suficiente espacio alrededor de la barra y de los bordes de la página. En el caso de `edge-to-edge`, se coloca el componente WebView hasta el extremo de la página. Para evitar que los componentes se toquen, se utilizan variables CSS como `--muon-safe-area-top`. Esta variable indica el espacio necesario en la página web; por lo tanto, en `safe-area`, este valor será 0. No se debe añadir doblemente el mismo espacio tanto en el lado nativo como en el lado CSS.

El `configure()` en ejecución actualiza solo los elementos que se han especificado. También comparte el estado de las solicitudes con la API fullscreen existente. Durante la regeneración de la Activity, las solicitudes en ejecución se recuperan. Si se inicia un nuevo proceso, se procede desde los ajustes establecidos durante la construcción del proyecto. Aunque se desactive las barras superiores e inferiores, el usuario puede verlas temporalmente mediante los movimientos de desplazamiento del dispositivo. El `getState().actual` es el valor reportado por el sistema operativo; no se puede garantizar que este valor pueda detectarse con certeza.

Dependiendo de la versión de Android y de si se utiliza el modo de pantalla múltiple, el sistema operativo puede ajustar las solicitudes de visualización. Es necesario separar los valores solicitados de los valores observados. En las versiones API 24 y 25, no es posible especificar iconos de color oscuro en la barra de navegación. Para obtener más información sobre las API y las variables CSS, consulte [Referencia de los plugins internas](./muon-built-in-plugin-reference.md#barras-del-sistema-y-área-segura-de-android). Para obtener información sobre las condiciones del sistema operativo, consulte [Android, en modo edge-to-edge](https://developer.android.com/develop/ui/views/layout/edge-to-edge).

## Notificaciones locales y ajustes del sistema

Si se utiliza la notificación, debe activarla mediante el campo común `notifications`. Además, se debe especificar una pequeña icona para Android y una categoría de uso en el campo `android.notifications`. El ID de la categoría de uso también servirá como ID de canal del sistema operativo desde la versión API 26 en adelante.

```json
{
  "notifications": { "enabled": true, "defaultCategory": "orders" },
  "android": {
    "notifications": {
      "smallIcon": "icons/notification.png",
      "channels": [
        {
          "id": "orders",
          "name": "Orders",
          "description": "Order progress and collection",
          "importance": "default"
        }
      ]
    }
  }
}
```

El elemento `smallIcon` debe ser una imagen PNG de tamaño 24 a 1024 píxeles, con un fondo transparente y una silueta blanca dibujada en él. No se aceptan imágenes con colores, ni imágenes completamente opacas. Tampoco se permite el uso de iconos de lanzamiento. Durante la creación del proyecto, se generarán iconos con una densidad de 24 dp para cada pantalla. Las iconas de la aplicación normal se especificarán de acuerdo con las normas habituales, como en el caso de `android.icon`.

En las versiones del aplicativo que activan las notificaciones, no se abre automáticamente un diálogo de permisos. En las versiones en las que las notificaciones están activas, es necesario explicar al usuario el propósito de su uso y luego solicitar su permiso. En las versiones en las que las notificaciones están desactivadas, no se utiliza la API de notificaciones. [Permisos añadidos al compilar y permisos en tiempo de ejecución](#permisos-añadidos-al-compilar-y-permisos-en-tiempo-de-ejecución)

Al activar la notificación, el nombre del objeto a el cual se le dan las permisos, `notifications`, se registra. Para utilizar los siguientes ejemplos en el modo validate, asegúrese de permitir en la página las siguientes operaciones: `muon.permissions.notifications.request`, `muon.notifications.getStatus` y `muon.notifications.post`.

```ts
import { getStatus, post } from "muon:notifications";
import { request } from "muon:permissions";

const permission = await request("notifications");
if (permission !== "denied" && (await getStatus()).app.state === "enabled") {
  await post({
    id: "order-42",
    title: "Order ready",
    body: "Your order is ready to collect.",
    data: { orderId: 42 },
  });
}
```

Los canales estáticos se registran al iniciar la aplicación. Si se desea agregar canales dinámicamente, se debe llamar a `ensureChannel()` antes de publicar el contenido. La importancia de los canales existentes y las configuraciones de los usuarios no se modifican. Dado que las versiones API 24 y 25 no tienen funcionalidad para canales, se utilizan las categorías declaradas durante el proceso de compilación. Por lo tanto, `ensureChannel()` y `getChannel()` no son relevantes. `defaultCategory` debe referenciar el ID declarado de forma estática. [Canales de Android](https://developer.android.com/develop/ui/views/notifications/channels)

Para abrir la pantalla de configuración de OS, se utiliza `muon.android.settings.open()`. Esto se aplica a las pantallas que muestran información sobre las aplicaciones, notificaciones en general y canales registrados. Después de regresar, es necesario volver a obtener `muon.permissions.getState("notifications")` o `getStatus()`. No se puede saber si el usuario ha cambiado las configuraciones desde que se abrió la pantalla.

Las notificaciones pueden recibirse incluso cuando la aplicación ya se haya cerrado. También se guardan los eventos que se reciben antes de que la página se reinicie. Se puede utilizar una lista de suscripciones y eventos no recibidos. Es necesario eliminar las duplicaciones con `eventId`, y luego confirmar que los eventos han sido recibidos. Si las notificaciones en el sistema operativo se eliminan durante la actualización del APK, se pueden recuperar los eventos no recibidos, siempre que se mantenga el mismo ID de aplicación y los mismos datos. No se realiza ningún proceso de reenvío automático de los eventos. [Límite de eventos y de archivos guardados](./muon-built-in-plugin-reference.md#eventos-de-notificación-y-acuse-de-recibo) [Procesamiento de las notificaciones durante las actualizaciones de Android](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

No se ofrece ninguna operación en segundo plano para procesar las notificaciones de reservas, FCM o cualquier otra notificación de forma directa. El botón de notificación requiere que se abra la propia aplicación y se proporcione el ID de la operación. Para continuar con el proceso incluso después de que la pantalla se cierre, se puede utilizar [Servicios](services.md).

## Firmar el APK de publicación

Cuando se utiliza la configuración Vite anterior, en `muon pack` se lleva a cabo la generación, firma y verificación del APK de salida. No es necesario ejecutar `muon build` o `vite build` de antemano.

Se debe preparar un keystore que se maneje por uno mismo, y guardarlo fuera de los archivos de Web Assets y de la carpeta `public` de Vite. A continuación, se muestra un ejemplo de cómo crear nuevas claves. En la interfaz de diálogo de `keytool`, especifique la contraseña y la información del certificado.

```bash
mkdir -p "$HOME/.local/share/notes-signing"
keytool -genkeypair -keystore "$HOME/.local/share/notes-signing/release.p12" \
  -alias release -keyalg RSA -keysize 2048 -validity 10000
```

En el archivo `muon.json`, se debe especificar los nombres de las variables de entorno que contienen la ubicación y la contraseña para el archivo `android.signing`. En el campo `keystore`, por favor, indique la ruta real del archivo. La cadena de texto que contiene el símbolo `$HOME` no se despliega.

```json
{
  "keystore": "/home/me/.local/share/notes-signing/release.p12",
  "keyAlias": "release",
  "storePasswordEnv": "NOTES_STORE_PASSWORD",
  "keyPasswordEnv": "NOTES_KEY_PASSWORD"
}
```

Si la contraseña de la clave y la ruta del keystore son las mismas, entonces se puede omitir el comando `keyPasswordEnv`. No es necesario escribir la contraseña en el archivo de configuración. Aquí hay un ejemplo de cómo se puede escribir la contraseña en Bash.

```bash
read -rs -p 'Keystore password: ' NOTES_STORE_PASSWORD
export NOTES_STORE_PASSWORD
npx muon pack --target android --type apk
unset NOTES_STORE_PASSWORD
```

En el ejemplo anterior, si se especifica `NOTES_KEY_PASSWORD`, también es necesario configurar esa variable de entorno. En el CI, se pasan las informaciones confidenciales del CI a la misma variable de entorno.

La salida del APK verificado se encuentra en el archivo `artifacts/apk/com.example.notes-1-release.apk`. En el archivo con el mismo nombre, `.json`, se incluirá la firma SHA-256 del certificado. La información confidencial no se registra en la información del producto final. La configuración de firma incorrecta o el uso de la clave de depuración predeterminada son errores. [Firma de aplicaciones Android](https://developer.android.com/studio/publish/app-signing)

En la versión actualizada, se mantienen los valores de `applicationId` y la clave de firma. Además, se incrementa el valor de `versionCode` y se vuelve a empaquetar el archivo. Como las claves de firma del APK de desarrollo y del APK de lanzamiento suelen ser diferentes, es necesario desinstalar el APK de desarrollo para poder cambiarlo por el APK de lanzamiento. Durante esta operación, también se eliminan los datos que se hayan guardado.

## Instalación y comprobación del funcionamiento

Active la función de depuración por USB o de depuración inalámbrica en la terminal, y conecte la misma mediante ADB. Si hay varias terminales, por favor, especifique el número de la terminal correspondiente a `ANDROID_SERIAL`.

```bash
adb devices
export ANDROID_SERIAL=your-device-serial
adb install -r artifacts/apk/com.example.notes-1-release.apk
adb shell am start -W -n com.example.notes/dev.muon.runtime.MuonAppActivity
adb logcat -s MuonActivity AndroidRuntime chromium
```

Cuando el inicio falla, es necesario verificar el diagnóstico de la pantalla y también analizar los datos obtenidos desde logcat. Si se produce algún error durante el proceso de construcción, por favor, verifique los resultados de la interfaz CLI y el archivo generado con `.muon/android`. También se utiliza la CLI para publicar el archivo APK una vez que se ha vuelto a crearlo.

## Plugins nativos precompilados

Los plugins independientes deben preparar los archivos `.so` correspondientes a todas las ABI seleccionadas, y luego registrarlos en el archivo `android.plugins`. Las permisos y las configuraciones propias del plugin se indican en el archivo con el mismo nombre: `plugin.plugins`. No existe la posibilidad de compilar el plugin desde el código fuente.

```json
{
  "android": {
    "plugins": [{
      "name": "calculator",
      "soname": "libcalculator.so",
      "libraries": {
        "arm64-v8a": "plugins/arm64-v8a/libcalculator.so",
        "x86_64": "plugins/x86_64/libcalculator.so"
      },
      "metadata": "plugins/calculator.json"
    }]
  },
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "calculator",
      "imports": [{ "sources": ["src/**"], "allow": ["muon.calculator.*"] }],
      "config": { "precision": "double" }
    }]
  }
}
```

En este ejemplo, se llama a la función con el valor `import { add } from 'muon:calculator'`. La declaración de la función en TypeScript es realizada por el proveedor de la plataforma. Si también se utiliza la API integrada, por favor, agregue la entrada correspondiente a `internal`. En el modo simple, en lugar de `imports`, se especifica `allow` directamente debajo del entrada correspondiente.

`metadata` es un archivo JSON en el formato que el proveedor utiliza para distribuirlo. La cadena de hash se reemplaza por el valor SHA-256 de cada biblioteca, después de que se han realizado los procesos de limpieza, etc.

```json
{
  "schemaVersion": 1,
  "functions": ["muon.calculator.add"],
  "sha256": {
    "arm64-v8a": "<64 dígitos hexadecimales en minúsculas>",
    "x86_64": "<64 dígitos hexadecimales en minúsculas>"
  }
}
```

En el modo validate, los metadatos son obligatorios. Durante el proceso de compilación, se verifica si existe una cadena de hash diferente para cada ABI. Además, se realiza una comparación entre el nombre completo y las palabras clave de cada plugin con la lista de funciones asociadas a esos plugins. Durante el inicio del plugin, se realiza una comparación entre las funciones permitidas y los resultados reales de la registración. Si hay alguna discrepancia, se muestra un error relacionado con el nombre del plugin. En el modo simple, estos metadatos pueden omitirse. Pero si se especifican, se realiza la misma verificación. No es necesario ejecutar el binario para Android en el host.

El nombre de registro, SONAME, ABI, `muon_init_plugin`, las bibliotecas dependientes, y los datos de 16 KiB también se verifican antes de la construcción del archivo. Los valores de configuración propios de cada plugin son de tipo cadena. Los parámetros comunes `signature` y `salt` no son aceptados en Android; en su lugar, se utiliza el método SHA-256 según el ABI. El búfer, las llamadas de tipo bidireccional, y el proxy de la función devuelta, así como su liberación, se realizan de acuerdo con el ABI común de cada plugin. [Desarrollo de plugins](./muon-plugin-develop.md)

## Servicios y funciones no disponibles

Dependiendo del tipo de servicio y de la configuración de comunicación, las permisos necesarios para el APK pueden variar. [Permisos añadidos al compilar y permisos en tiempo de ejecución](#permisos-añadidos-al-compilar-y-permisos-en-tiempo-de-ejecución)

La distribución de las notificaciones y el procesamiento en segundo plano son tareas que se realizan posteriormente. Este APK funciona sin necesidad de configuraciones en Firebase.

El servicio QuickJS realiza la compilación de los archivos de código en un único ESM, en el ordenador donde se desarrolla el software. Además, conserva los módulos nativos que se permiten como referencias externas. El código se empaqueta en un archivo APK, y se actualiza junto con la aplicación. Los datos persistentes se separan del código. No ofrecemos compatibilidad con cualquier paquete de npm, ni con Node.js en su totalidad. Tampoco ofrecemos la posibilidad de actualizar el código de JavaScript de forma independiente. Para más información sobre la configuración y el entorno de ejecución, consulte [guía de servicios](services.md).
