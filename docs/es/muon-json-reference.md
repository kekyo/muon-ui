# Referencia de muon.json

En la sección `android`, consulte el apartado correspondiente a los ajustes comunes y la especificación de la firma. Para más información sobre los ajustes de CEF, consulte el documento [Compilar y distribuir aplicaciones para Android](./android.md). Los ajustes de CEF se aplican a la versión de escritorio.

`muon.json` Determina el comportamiento de muon. Algunas funciones solo pueden ser definidas en este archivo.
En particular, la lista blanca que permite realizar ciertas acciones no puede ser modificada de forma programable.

Los archivos de configuración se buscan en el orden `muon.json5`, `muon.jsonc`, `muon.json`.

> Nota: Independientemente del extensión del archivo, todos ellos se interpretarán como JSON5.

Al iniciar desde el plugin de muon para Vite (`vite dev`), si falta el archivo de configuración o no puede analizarse, aparece una advertencia y se usan los valores predeterminados de todo el proyecto.
En `muon run`, si no existe ningún archivo de configuración, el programa se iniciará con las configuraciones de desarrollo. Sin embargo, si no se pueden leer los archivos existentes o si no se pueden procesar correctamente, se producirá un error.

Por otro lado, en el caso de `muon build`, si no existe ningún archivo de configuración, todos los valores se considerarán como los valores predeterminados. Sin embargo, si no se puede leer el archivo o si no se puede analizar su contenido, se producirá un error durante el proceso de compilación.
Si no existe el archivo de configuración que se indica en `--config`, también se produce un error.

A continuación, se muestra un ejemplo de la versión de escritorio de `muon.json`.

```json
{
  "iconPath": "icons/app.png",
  "config": {
    "apiBaseUrl": "https://api.example.com"
  },
  "browser": {
    "userAgent": "MyApp/1.0",
    "initialWindowState": "normal",
    "backgroundColor": "system",
    "titleBarType": "muon",
    "initialTitleBarVisibility": true,
    "keybinds": {
      "devtools": "f12",
      "zoomIn": "ctrl+plus",
      "zoomOut": "ctrl+minus"
    }
  },
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.examples.com/images/**"
    ]
  },
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": [
              "muon.environments.getConfigValues",
              "muon.environments.getCommandLine"
            ]
          },
          {
            "packages": ["@example/trusted-muon-helper"],
            "allow": ["muon.fs.readTextFile"]
          }
        ]
      },
      {
        "name": "foobar",
        "config": {
          "foobar.mode": "strict"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["foobar.native.*"]
          }
        ]
      }
    ]
  },
  "cdp": {
    "enable": true,
    "port": 9222
  }
}
```

## Claves de nivel superior

| Clave | Tipo | Valor predeterminado | Resumen |
| :--------- | :---------------- | :--------------- | :------------------------------------------------------------------- |
| `iconPath` | `string` | Icono predeterminado de muon | Se trata de archivos PNG que se utilizan como iconos estáticos. |
| `config` | `readonly object` | `{}` | Se trata de una configuración de tipo cadena key-value, que puede ser referenciada desde el código del renderer. |
| `notifications` | `object` | `{ "enabled": false }` | Se trata de una configuración de notificaciones locales común a Android y CEF. |
| `android` | `object` | Ninguno | [Configuraciones de compilación y visualización en Android](./android.md) sí. |
| `services` | `object` | `{}` | Es una lista de servicios que se ejecutan de forma independiente del contenido que se muestra en la pantalla. |

- `iconPath` solo acepta `.png`. Los caminos relativos se resuelven a partir del director donde se encuentra el archivo `muon.json`.
- `iconPath` Es una fuente común para los íconos de la barra de título al inicio del sistema en Windows PE/NSIS, Linux de escritorio, etc.
  En el interior, se coloca en el valor `asset://main/.muon/app-icon.png"`. Por lo tanto, si existe un elemento igual en el asset existente, se producirá un error de compilación.
- Si se desea que Windows o Linux tengan iconas separadas, se deben especificar `windows.resource.iconPath` y `linux.desktop.iconPath` como override, respectivamente.
- Si durante la ejecución se desea cambiar únicamente el ícono del marcador de barras en la ventana del navegador, se debe utilizar `window.muon.browser.setTitleBarIcon()`.

## Clave services

Se utiliza el ID del servicio como clave, y se especifican los siguientes valores. El ID debe constar de 64 caracteres, los cuales pueden ser letras, números, `_`, `.` o `-`. La ruta se determina como una ruta relativa a este archivo de configuración.

| Clave | Tipo | Valor predeterminado y condiciones | Descripción |
| --- | --- | --- | --- |
| `runtime` | `"native" \| "quickjs" \| "node"` | Obligatorio | Modo de ejecución del servicio. `node` puede utilizarse en el escritorio. |
| `artifact` | `string` | Obligatorio para native | Los resultados de los servicios generados por el SDK son los `muon-plugin.json`. |
| `project` | `string` | Obligatorio para Node.js | Es un directorio donde se encuentra el servicio `package.json`. El criterio para los caminos relativos es el `muon.json`. |
| `entry` | `string` | Es esencial para QuickJS y Node.js. | Es un archivo JS/TS que define `defineService()` como exportación por defecto. En Node.js, se utiliza una ruta relativa a `project`. |
| `autostart` | `boolean` | `false` | Configuración permanente, en el caso de que no haya ninguna modificación por parte de los usuarios. |
| `config` | `object` | `{}` | Es el conjunto de caracteres que se pasa al servicio, junto con sus valores correspondientes. No se pueden incluir los caracteres NUL en este conjunto. |
| `plugins` | `object` | Solo QuickJS | Para cada nombre de plugin nativo: `native`, `allow`, cualquier número de `config`. |
| `android` | `object` | Es obligatorio para aplicaciones diseñadas para Android. | `foregroundServiceType` y `notification`. En especialUse también es necesario incluir `specialUseSubtype`. |

Para ver ejemplos de implementación, así como información sobre los usos de Android, las notificaciones y los cambios en el modo de inicio automático, por favor consulte [guía de servicios](services.md). Los permisos para operar con el servicio se especifican por separado en `plugin`.

## Clave config

`config` Almacena los ajustes relacionados con la aplicación en forma de cadena de texto, donde cada par de “clave-valor” es un elemento de texto. Tanto la clave como el valor deben ser cadena de texto. muon no interpreta el significado de dichos valores.
La aplicación muon obtiene el objeto que contiene el valor efectivo, y ese valor se indica como `muon.environments.getConfigValues()`.

Cuando se inicia la aplicación muon y se especifican varios archivos de configuración, los valores correspondientes a `config` de cada archivo se combinan de acuerdo con el orden en que se especificaron en la línea de comandos.
La misma clave se sobreescribe con los valores posteriores. Las claves que no compiten entre sí, se añaden al conjunto de claves disponibles.
No existe ninguna estructura gramatical que permita eliminar un teclado. Por lo tanto, no es posible eliminar una tecla desde la configuración anterior.

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com",
    "environmentName": "production"
  }
}
```

Todos los valores pueden ser obtenidos desde la aplicación muon. Por lo tanto, no guarde información confidencial como contraseñas o tokens en `config`.
`plugin.plugins[].config` es otra tabla de configuración. Solo se le pasa al plugin nativa correspondiente durante su inicialización.

## Clave notifications

`notifications` es una configuración de notificaciones locales común a Android, Windows y Linux.

| Clave | Tipo | Valor predeterminado | Uso |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | Incluir la API de notificación y la información necesaria para su distribución en el proceso de compilación. |
| `defaultCategory` | `string` | Ninguno | ID que se utiliza en el caso de que se omite la clasificación en `post()`. |

```json
{
  "notifications": {
    "enabled": true,
    "defaultCategory": "orders"
  }
}
```

Incluso después de activarlo, no se requiere que se den las permisos del sistema operativo de forma explícita. Por favor, indique también las funciones que están permitidas en `plugin.plugins`. En las construcciones inválidas, la API de notificación no se publica. Por lo tanto, es necesario eliminar también la importación de la función de notificación y la configuración relacionada con su uso.

`defaultCategory` es una cadena de caracteres que no está vacía; consta de un máximo de 128 unidades de código UTF-16. En Android, se debe especificar el ID declarado en `android.notifications.channels`. En CEF, se trata como una categoría de uso arbitrario; por lo tanto, no es necesario utilizar configuraciones específicas para Android. Para las configuraciones relacionadas con las pequeñas iconas de notificación, los canales y las configuraciones de inicio del sistema, consulte [Guía de Android](./android.md#notificaciones-locales-y-ajustes-del-sistema).

Para poder iniciar la aplicación a partir de la notificación, es necesario que el sistema operativo esté capacitado para ello, además de que la aplicación deba estar registrada en el lugar adecuado. `enabled: true` por sí solo, no garantiza que la aplicación pueda ser iniciada correctamente. [API común de notificaciones](./muon-built-in-plugin-reference.md#api-común-de-notificaciones) [Registro de notificaciones al distribuir la aplicación](./package-install-location-advanced-topics.md#registro-de-notificaciones-al-distribuir-la-aplicación)

## Clave browser

Los valores predeterminados de la tabla corresponden a la versión para escritorio. La página de inicio de la versión para Android, por defecto, es `https://main.asset.muon.invalid/index.html`. [Configuraciones de Android](./android.md#configuración-y-api-de-muon)

| Clave | Tipo | Valor predeterminado | Resumen |
| :------------------------------------ | :---------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------- |
| `startPage` | `string` | `"asset://main/index.html"` | Es la URL que se carga primero al iniciar el sistema. |
| `userAgent` | `string` | `""` (Funcionamiento predeterminado de CEF) | Se especifica la cadena completa de User-Agent que se utilizará en el navegador. |
| `profile` | `string` | state profile | Es el directorio donde se guardan los perfiles de Chromium. |
| `initialWindowState` | `string` | `"normal"` | Es el estado de la ventana al momento del inicio del programa. |
| `backgroundColor` | `string` | `"system"` | Es el color de fondo del navegador, cuando la página aún no se ha cargado o cuando la página no tiene un color de fondo definido. |
| `titleBarType` | `string` | `"muon"` | Por lo general, se trata de una implementación del título de la ventana del navegador. |
| `contextMenu` | `object` | `{"mode":"standard"}` | Se trata de la configuración del menú contextual nativo en el área de la página. |
| `initialTitleBarVisibility` | `boolean` | `true` | Se trata de si el título personalizado muon se mostrará al inicio de la aplicación. |
| `keybind` | `object` | `{}` | Son las teclas de acceso que se asignan para la operación del navegador. |
| `allowUnsafeJavaScriptParentAccess` | `readonly string[]` | `[]` | Es una lista de URL’s que permiten el acceso a la página principal desde la página principal en sí, mediante JavaScript. |

- `userAgent` Se aplica al momento del inicio del sistema, y se utiliza de forma común tanto en la pantalla principal como en los pop-up.
  Por ejemplo, si se especifica `"MyApp/1.0"`, entonces la carga de la página, el encabezado HTTP `User-Agent` correspondiente a `fetch`, y el valor `navigator.userAgent` del JavaScript, formarán esa cadena de texto.
  No se trata de añadir algo al texto ya existente, sino de reemplazar todo el texto. Para que los cambios se hagan efectivos, es necesario reiniciar la aplicación.
  En los casos en que no se haya especificado ningún valor, o cuando el valor es una cadena de texto vacía, se utiliza [Funcionamiento predeterminado del User-Agent de CEF](https://cef-builds.spotifycdn.com/docs/147.0/structcef__settings__t.html).
  Si se especifican varios archivos de configuración, entonces el valor indicado en `userAgent` tendrá prioridad. Los archivos que no se especifican conservarán los valores anteriores. Si en el archivo posterior se especifica una cadena de texto vacía, se puede evitar que se haga una sobreescritura.
  Las cadenas de texto que no contienen caracteres simples (incluyendo `null`), o aquellas que contienen caracteres CR/LF/NUL, causarán errores en la configuración.
  Este campo está destinado a almacenar la cadena de caracteres “User-Agent”. No se trata de una configuración independiente de los “User-Agent Client Hints” (headers del tipo `navigator.userAgentData` o `Sec-CH-UA`).
- Si se especifica una ruta relativa a `profile`, entonces se resolverá como una ruta relativa desde `muon.json`.
  Si no se indica `profile`, se utilizará el directorio de estado del usuario, que se encuentra en `<appId>/profile/`.
- En `initialWindowState`, se pueden especificar los valores `"normal"`, `"hidden"`, `"minimized"`, `"maximized"`, `"fullscreen"`.
  Sin embargo, el estado final de la visualización puede variar según el sistema operativo y el gestor de ventanas utilizado.
- En `backgroundColor`, se puede especificar `"system"` o `"RRGGBB"`/`"#RRGGBB"`, en formato hexadecimal RGB.
  Cuando se pueden obtener los ajustes de luminosidad del sistema operativo, `"system"` se refleja como negro o blanco. En caso contrario, se utilizan los valores predeterminados de CEF.
- En `titleBarType`, se puede especificar `"muon"` o `"native"`.
  `"muon"` Se utiliza el tema de barra de título proporcionado por libmuon-ui. `"native"` Se utiliza el diseño nativo del sistema operativo/gestor de ventanas.
  Cuando se especifica `"native"` en Linux, en X11 se deja que el gestor de ventanas decida cómo decorar las ventanas. Pero si se determina que no es posible utilizar los diseños nativos de Wayland, se generará un registro de advertencia y se realizará una fallback a `"muon"`.
  En el título de la barra de herramientas `"muon"`, si se utiliza el CSS `-webkit-app-region: drag` para un elemento cualquiera dentro de la página, se podrá arrastrar ese área para mover la ventana.
  Para los elementos que reciben operaciones comunes, como enlaces, botones y campos de entrada, se debe especificar el valor `-webkit-app-region: no-drag`.
- En `contextMenu.mode`, se pueden especificar los valores `"standard"`, `"disabled"` y `"custom"`.
  `"standard"` Muestra menús como “Copiar/Pastar” según las normas de CEF. Además, añade los elementos personalizados muon que ya están registrados.
  `"disabled"` No muestra el menú del contexto nativo, ya sea los elementos estándar o los elementos personalizados.
  El elemento `"custom"` elimina los elementos estándar de CEF. En su lugar, solo se muestran los elementos personalizados que ya están registrados, como muon.
- `initialTitleBarVisibility` Se utiliza para indicar si se debe mostrar o no el título de la ventana del navegador al inicio.
  Si se especifica `false`, al inicio de la ejecución, la barra de título se deshabilitará.
- La icono del barra de título al inicio del proceso de arranque se genera desde el valor `iconPath` durante la versión distribuida.
  Cuando la página especifica un favicon, muon intenta una por una las URL de los favicones que le son enviadas por CEF. El primer icono que se obtiene y se convierte con éxito se utiliza como icono en la barra de título de la página.
  Cuando se realiza una transición de página, si no existe un favicon o si este no puede ser obtenido o convertido, se regresa al icono inicial que ya se ha generado, o bien al icono muon que está incluido en el sistema.
  La obtención de la URL del favicon está sujeta a las mismas restricciones de red que las solicitudes normales de páginas web.
  La respuesta del favicon, independientemente del formato de la imagen, no debe superar los 1 MiB. En el caso de los archivos PNG, es necesario que la anchura y la altura no superen los 256 píxeles cada una, y que el número total de píxeles no exceda los 65,536. Si algún candidato no cumple con estas restricciones, se utiliza otro candidato o se opta por el ícono inicial.
  Esta restricción se aplica únicamente al proceso de decodificación de las iconos correspondientes a la barra de título, la aplicación y la pantalla. Los elementos normales como `<img>` dentro de la página, por su parte, se manejan por el procesamiento de imágenes realizado por CEF.
  En el titlebar de `"muon"`, se pueden utilizar formatos de imágenes que el navegador puede mostrar, como SVG. En cambio, en el titlebar de `"native"`, solo se pueden utilizar imágenes que se puedan leer en formato PNG.
  En Linux, cuando se utiliza `"native"`, es posible que las especificaciones relacionadas con la barra de título no se reflejen correctamente.
- `keybind` En ese caso, se pueden especificar los valores `devtools`, `reload`, `hardReload`, `fullscreen`, `zoomIn`, `zoomOut`, `resetZoom`, `recycle`.
  Los valores son secuencias de caracteres en las que el teclado modificado se une con el teclado normal mediante el símbolo `+`. Por ejemplo, `"ctrl+shift+i"`.
  Para las teclas de modificación, se pueden utilizar los valores `shift`, `ctrl`/`control`, `alt`, `meta`/`cmd`/`command`/`super`.
  En las teclas, se pueden utilizar los valores desde `f1` hasta `f24`, desde `a` hasta `z`, desde `0` hasta `9`, `plus`, `equal`, `minus`, `backspace`, `tab`, `enter`/`return`, `escape`/`esc`, `space`, `insert`, `delete`/`del`, `home`, `end`, `pageup`, `pagedown`, `left`, `right`, `up`, `down`.
  Una cadena de texto vacía, una especificación que solo incluye las teclas de modificación, o la repetición de un mismo atajo, constituyen errores en la configuración.
- `allowUnsafeJavaScriptParentAccess` Es una configuración que reduce la seguridad del sistema. Por lo general, no es necesario especificar este parámetro.
  Cuando no se especifica un array, o cuando el array es nulo, no se permite el acceso a JavaScript desde la página principal hacia la página emergente.
  En este caso, el popup se abre como una ventana independiente equivalente a `noopener`. Además, `window.open()` devuelve `null`.
  También, cuando se especifica `noopener` o `noreferrer` en la página, independientemente del contenido de la lista de permisos, `window.opener` seguirá siendo `null`.

## Clave linux

`linux.desktop` Se trata de los metadatos relacionados con el entorno de escritorio Linux, destinados a las versiones distribuidas.
Esta configuración se utiliza únicamente durante las compilaciones de `muon build` y `muon pack`. No se incluye en las configuraciones ejecutivas que se insertan en `muon-core` o en el launcher.

```json
{
  "linux": {
    "desktop": {
      "desktopId": "com.example.my-app",
      "name": "My App",
      "comment": "Example app",
      "iconPath": "icons/app.png",
      "categories": ["Utility"],
      "startupNotify": true
    }
  }
}
```

| Clave | Tipo | Valor predeterminado | Resumen |
| :------------------------ | :--------- | :------------------------- | :------------------------------------------------------------------------- |
| `desktop.desktopId` | `string` | Generado a partir de `appId` | `.desktop` Nombre del archivo, `StartupWMClass`, ID de la aplicación Wayland, y WM_CLASS de X11. |
| `desktop.name` | `string` | `package.json` Nombre | Es el nombre de la aplicación que se muestra en el launcher. |
| `desktop.comment` | `string` | `package.json.description` | Se trata de la entrada `Comment` del área de trabajo. |
| `desktop.iconPath` | `string` | Icono predeterminado de `iconPath` o muon. | Se trata de una override de icono PNG que se utiliza únicamente en los dispositivos con sistema operativo Linux. |
| `desktop.categories` | `string[]` | `["Utility"]` | Es una categoría del menú de escritorio. |
| `desktop.startupNotify` | `boolean` | `true` | Se trata de la entrada `StartupNotify` del área de trabajo. |

- `desktop.iconPath` solo acepta `.png`. Los archivos PNG introducidos se normalizan durante el proceso de compilación. En el directorio de distribución de Linux, estos archivos se almacenan con el nombre `muon-desktop-icon.png`.
- Si se omite `desktopId`, se utilizará directamente `appId` como ID de aplicación en D-Bus. De lo demás, se generará un ID estable a partir de la hash de `appId`. Si se desea activar las notificaciones y especificar claramente `desktopId`, es necesario utilizar un valor válido como ID de aplicación en D-Bus.
- Cuando se inicia desde un archivo de distribución portátil (.tar.gz), `muon-launcher` prepara el CEF en el directorio indicado por `<packageName>/<target>`. Además, el perfil CEF se coloca en el directorio `profile/`, y `~/.local/share/applications/<desktopId>.desktop` se genera o actualiza.
  Los valores `Exec` y `TryExec` de esta entrada de escritorio indican la ruta absoluta al lugar donde se va a desplegar el archivo. El valor `Icon` representa, por lo general, la ruta absoluta al archivo de imagen que se va a desplegar. Si se activa la notificación, se registra la imagen en el tema de iconos del usuario, y se utiliza el valor `desktopId`.
- En el caso de que se reinicie en el mismo lugar de distribución, se utilizará nuevamente el CEF preparado previamente. Si se inicia desde un archivo de distribución que se ha desplazado a otro directorio, entonces se realizarán los procesos de preparación del CEF y de actualización de la entrada en el escritorio para ese nuevo lugar de distribución.
- El AppImage prepara el archivo en tiempo real para su ubicación en el directorio de estado del usuario. Para que el menú y el inicio automático funcionen correctamente, se debe registrar el archivo original en esa ubicación. La ubicación de registro se actualiza al iniciar el programa directamente después de realizar cambios de ubicación o de nombre. Consulte [Creación y ejecución](./muon-cli-advanced-topics.md#crear-y-ejecutar-una-appimage) para más información.
- `muon pack --type deb` genera `/usr/share/applications/<desktopId>.desktop` y `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png`.
  En el runtime instalado con deb, se incluye el archivo `muon-install.json`. Además, `muon-launcher` no crea una nueva entrada en el escritorio del usuario.
  Solo se actualiza el destino de instalación de deb cuando existe una entrada de escritorio para el usuario muon-managed ya existente. Cuando la notificación está desactivada, se utiliza `/usr/bin/<packageName>` como destino de instalación. Cuando la notificación está activada, se utiliza `/usr/lib/<packageName>/<target>/<launcher>` como destino de instalación. Además, cuando la notificación está activada, también se configura el registro de inicio del D-Bus. [Registro de notificaciones al distribuir la aplicación](./package-install-location-advanced-topics.md#registro-de-notificaciones-al-distribuir-la-aplicación)
- La ruta relativa se determina a partir del directorio del archivo en el que se definen los valores.
  La opción CLI/Vite se encuentra en el raíz del proyecto. `muon.json` indica la carpeta donde se encuentran los archivos de configuración.
- La ordenación de las iconas en Linux es la siguiente: CLI/Vite option `linuxDesktop.iconPath` o `--linux-icon`; `muon.json` `linux.desktop.iconPath`; uniforme `iconPath`; `project.json.iconPath`; icona predeterminada de muon.
- La secuencia de solución para los metadatos del escritorio Linux es la siguiente: por cada campo, se utiliza la opción CLI/Vite, o bien el valor predeterminado de `linux.desktop`, `package.json` en `muon.json`.

## Clave windows

`windows.resource` Se trata de los metadatos de recursos de Windows PE/NSIS, destinados a las versiones distribuidas.
Esta configuración se utiliza únicamente durante las compilaciones de `muon build` y `muon pack`. No se incluye en las configuraciones ejecutivas que se incluyen en el archivo de lanzamiento o en `muon-core`.
`windows.codeSigning` También se utiliza únicamente durante el proceso de compilación. No se incluye en los ajustes de ejecución.

```json
{
  "windows": {
    "resource": {
      "iconPath": "icons/app.png",
      "productName": "My App",
      "fileDescription": "My App",
      "companyName": "Example Inc.",
      "version": "1.2.3",
      "copyright": "Copyright Example Inc."
    },
    "codeSigning": {
      "command": "signtool",
      "args": ["sign", "/fd", "SHA256", "{path}"],
      "targets": ["runtime", "launcher", "nsisInstaller", "nsisUninstaller"]
    }
  }
}
```

| Clave | Tipo | Valor predeterminado | Resumen |
| :--------------------- | :------- | :------------------------- | :----------------------------------------------------------------------- |
| `resource.iconPath` | `string` | Icono predeterminado de `iconPath` o muon. | Se trata de una imagen PNG que se utiliza únicamente en los objetos de tipo “Windows Target”. |
| `resource.productName` | `string` | `package.json` Nombre | Se trata de la entrada correspondiente a la versión de Windows: `ProductName`. |
| `resource.fileDescription` | `string` | `package.json.description` | Se trata de la entrada correspondiente a la versión de Windows: `FileDescription`. |
| `resource.companyName` | `string` | `package.json.author` | Se trata de la entrada correspondiente a la versión de Windows: `CompanyName`. |
| `resource.version` | `string` | `package.json.version` | Es `FileVersion`/`ProductVersion`. Los valores fijos se regularizan en cuatro elementos. |
| `resource.copyright` | `string` | `package.json.copyright` | Se trata de la entrada correspondiente a la versión de Windows: `LegalCopyright`. |
| `resource.language` | `number` | `1033` | Se trata del ID del idioma correspondiente a los recursos “version resource” e “icon resource”. |
| `resource.codePage` | `number` | `1200` | Es la página de código de la versión de recursos. |
| `codeSigning.command` | `string` | Ninguno | Se trata de comandos externos que se ejecutan para cada archivo cuyo firma se desea realizar. |
| `codeSigning.args` | `string[]` | Ninguno | Son los parámetros del comando de firma. `{path}` es un requisito obligatorio. |
| `codeSigning.targets` | `string[]` | Todos los signatarios participantes | Se puede seleccionar entre `runtime`, `launcher`, `nsisInstaller` y `nsisUninstaller`. |

- `resource.iconPath` solo acepta `.png`. El muon genera automáticamente los archivos `.ico` necesarios para que Windows PE/NSIS pueda funcionar correctamente durante el proceso de compilación.
- La ruta relativa se determina a partir del directorio del archivo en el que se definen los valores.
  La opción CLI/Vite se encuentra en la raíz del proyecto. `muon.json` indica la carpeta donde se encuentra el archivo de configuración; `project.json` indica nuevamente la raíz del proyecto.
- La orden de resolución de los iconos de Windows es la siguiente: CLI/Vite option `windowsResource.iconPath` o `--windows-icon`; `muon.json` `windows.resource.iconPath`; uniforme `iconPath`; `project.json.iconPath`; icono predeterminado de muon.
- La secuencia de resolución de los metadatos de recursos de Windows es, por cada campo, la opción CLI/Vite, `muon.json`, `windows.resource`, `project.json`, `package.json`, o los valores predeterminados.
  Sin embargo, si se especifica `--package-version` en `muon pack`, entonces en `resource.version` se utilizará el valor de `--package-version` en el lugar correspondiente a `package.json.version`.
  La versión explícita de recursos de Windows, definida por `--windows-version`, `muon.json` y `project.json`, sigue teniendo prioridad sobre `--package-version`.
- La secuencia de solución para el problema de Windows CodeSniper es la siguiente: CLI/API option, el plugin Vite, `build.windowsCodeSigning`, `muon.json`, y `windows.codeSigning`.
  `command` No se trata del proceso de firma implementado por muon. En cambio, se refiere a los datos `signtool` y a los scripts de envoltorio utilizados para la firma, que provienen del entorno de CI o del entorno de desarrollo.
  El `{path}` en `args` representa la ruta del archivo a firmar. El `{target}` se reemplaza por muon, como en el caso de `windows-amd64`. El `{kind}`, por su parte, se reemplaza por el tipo de archivo a firmar.
- Cuando `version` es igual a `1.2.3`, los valores fijos de PE y los parámetros `VIProductVersion` / `VIFileVersion` de NSIS se convertirán en `1.2.3.0`.
  En la versión de cadena de caracteres `FileVersion` / `ProductVersion`, se incluye el valor original `1.2.3`.
- `muon build` Realiza la actualización de los recursos del archivo PE directamente en `muon-builder resource`, después de que se haya insertado la configuración del paquete de inicio.
  La firma de CodeSinking se ejecuta después de esta actualización del PE, en los casos en que `runtime` y `launcher` son los valores afectados.
- `muon pack --type nsis` genera `Icon`, `UninstallIcon`, `VIProductVersion`, `VIFileVersion`, `VIAddVersionKey` a partir de los mismos metadatos ya resueltos, y los envía al script NSIS.
  Para que la información de visualización de `Uninstall.exe` coincida con la información del setup, en NSIS se utilizan directivas de NSIS, en lugar de los procesos post-PE.
  El código de `nsisInstaller` y `nsisUninstaller` también se ejecuta a través de los parámetros `!finalize` / `!uninstfinalize` de NSIS.
  La ubicación de la clave de registro para la eliminación de `Name` / `DisplayName` / installer path / uninstall en NSIS varía según la arquitectura de Windows. Sin embargo, los metadatos de recursos de Windows, como `ProductName`, así como los nombres de los archivos resultantes, mantienen las mismas reglas de metadatos.

## Clave asset

A continuación, se muestran las configuraciones de los recursos en la versión de escritorio. En la versión para Android, se especifica la ruta donde se encuentran los recursos, y durante el proceso de compilación, los recursos se incluyen en el archivo APK.

| Clave | Tipo | Valor predeterminado | Resumen |
| :---------- | :------- | :------- | :------------------------------------------------------------------- |
| `sourcePath` | `string` | `assets` | `asset://` Se trata de un directorio de recursos o un archivo ZIP que se publica como URL. |

- Si se omite `sourcePath`, entonces se utilizará `assets`, que se encuentra en el mismo directorio que el archivo ejecutable.
  La ruta relativa se resuelve como si fuera una ruta relativa desde el punto `muon.json`.
  Si se especifica un directorio, su contenido puede ser referenciado como `asset://main/...`. Si se especifica un archivo ZIP, su contenido también puede ser referenciado como asset://main/....

> Nota: Los valores `signature` y `salt` que no se mencionan aquí, son aquellos que se calculan e insertan automáticamente en el momento en que se utiliza `muon build` o `muon pack`.
> Se omite la explicación.

## Clave network

La configuración que se describe a continuación se aplica a la comunicación en la página web de la versión de escritorio. Si se especifican estas configuraciones para Android, se mostrarán advertencias durante el proceso de compilación. En cuanto a la comunicación con WebView, se aplicarán los permisos de Android y las configuraciones de seguridad de red relacionadas. [Limitaciones en Android](./limitation.md#backend-de-android-webview)

| Clave | Tipo | Valor predeterminado | Resumen |
| :----------------- | :----------------- | :-------------- | :----------------------------------------------------------------------------------- |
| `allow` | `readonly string[]` | `["asset://**", "data:image/**"]` | Es una lista de patrones de URL que permiten la carga de contenido. |
| `authorizedOrigin` | `readonly object[]` | `[]` | Se permite el acceso adicional a la red para las solicitudes que provienen del origen especificado. |
| `localAccess.allowInsecureLocalhost` | `boolean` | `false` | Se ignoran los errores relacionados con las certificaciones HTTPS inválidas de localhost. |
| `localAccess.loopbackOrigins` | `readonly object[]` | `[]` | Es el origen que otorga permisos de acceso a la red de tipo loopback. |
| `localAccess.localNetworkOrigins` | `readonly object[]` | `[]` | Es el origen que otorga permisos de acceso a la red local. |

- `allow` Es una lista blanca.
  Al especificar un array vacío, se no permite el acceso a ningún recurso de la red, incluyendo los recursos locales.
  El URL del protocolo `data:` también forma parte de esta lista. En los valores predeterminados, se permite el acceso a los datos de las imágenes mediante `data:image/**`. Sin embargo, el array explícito `allow` reemplaza los valores predeterminados. Por lo tanto, si es necesario, continúe utilizando este patrón.
  `data:**` incluye también `data:text/html,...`. Por lo tanto, si se carga un HTML generado a partir de una entrada no confiable, es posible que se ejecuten códigos HTML o JavaScript de forma arbitraria, o que se produzca una falsificación de la interfaz de usuario. Además, podría haber acceso a redes autorizadas.
  En las patrones de URL, se pueden utilizar los valores `*` y `**`.
  El carácter `*` no supera los límites de los caracteres `:`, `/`, `?`, `#`. En cambio, el carácter `**` coincide con todos los caracteres posteriores.
  Los caracteres mayúsculos y minúsculos de los patrones se distinguen entre sí.
- En cada uno de los elementos de `authorizedOrigin`, se deben especificar siempre `scheme` y `domain`. Solo se debe especificar `port` cuando sea necesario.
  - `scheme` y `domain` se normalizan al tener letras en minúscula.
  - En `domain`, no se pueden incluir `:`, `/`, `?`, `#`, `*`.
  - Si se especifica `port`, entonces debe ser un número entero que se encuentre entre `1` y `65535`.
  - Esta configuración funciona de manera similar a la delegación de permisos. Por lo tanto, se deben especificar únicamente aquellos proveedores de autenticación que sean confiables, como los proveedores de autenticación originales.
- Tanto los elementos `localAccess.loopbackOrigins` como los elementos `localAccess.localNetworkOrigins` se corresponden exactamente con los elementos `scheme`, `domain` y `port`.
  Dado que CEF solo controla los permisos de acceso a la red local que le son requeridos por la página, es necesario permitir el acceso al URL real, que es `allow`.
  Los permisos de acceso a la red local, que pertenecían al antiguo CEF, solo se permiten cuando el mismo origen aparece en ambas listas.
- `localAccess.allowInsecureLocalhost` Permite activar la solución de errores relacionados con las certificaciones de tipo localhost en el proceso del navegador Chromium.
  No se otorgan permisos de destino ni permisos de acceso a la red local mediante el uso de `allow`.
  Por favor, mantenga los certificados de desarrollo inválidos tal como están. Excepto en los casos en que sea necesario conectarse al endpoint HTTPS de localhost, no haga nada para corregir estos certificados.
  Al igual que con las demás configuraciones de tipo “scalar”, los valores de la configuración que se cargan posteriormente sobreponen a los valores anteriores. En todos los casos en los que se omite alguna configuración, el valor efectivo resultante es `false`.
  `muon build` sirve para rellenar los valores de `muon.json`. Por lo tanto, también se aplica a las versiones de la distribución.

## Clave plugin

Los valores predeterminados de la tabla corresponden a la versión para escritorio. En la versión para Android, los plugins externas se incluyen en el archivo APK. Por lo tanto, lo que está permitido en `pages` se aplica únicamente a los mainframes que son los originales de los assets. [Configuración de los plugins de Android](./android.md#importaciones-en-modo-validate)

| Clave | Tipo | Valor predeterminado | Resumen |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `path` | `string` | `"./plugins"` | Es el directorio donde se buscan los archivos de complementos externos. |
| `mode` | `"validate" \| "simple"` | `"validate"` | Se trata del espacio de nombres de los plugins y del modo en que se exponen las funciones. |
| `pages` | `readonly string[]` | `["asset://main/**"]` | Es una lista de URLs que permiten acceder al espacio de nombres de los plugins y a las funciones desde la página. |
| `plugins` | `readonly object[]` | `[]` | Es una lista de los plugins que deben activarse. |
| `plugins[].name` | `string` | Ninguno | Es el nombre de la plataforma que se va a activar. |
| `plugins[].config` | `readonly object` | `{}` | Se trata de la cadena de texto key-value que se pasa durante la inicialización del plugin. |
| `plugins[name="internal"].config["fs.readFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readFile` Se especifica el límite máximo de lectura por vez, en unidades de byte. |
| `plugins[name="internal"].config["fs.readTextFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readTextFile` Se establece el límite máximo de bytes raw que se pueden leer por cada vez. |
| `plugins[].allow` | `readonly string[]` | Ninguno | Se trata de una lista de permisos para las rutas de funciones que se pueden publicar en modo `simple`. |
| `plugins[].imports` | `readonly object[]` | Ninguno | Es una lista de permisos para cada elemento de importación que se utiliza en el modo `validate`. |
| `plugins[].imports[].sources` | `readonly string[]` | Ninguno | Es la ruta relativa de importación desde la ruta del proyecto. |
| `plugins[].imports[].packages` | `readonly string[]` | Ninguno | Es una lista de nombres de paquetes NPM a los que pertenece el importador. |
| `plugins[].imports[].allow` | `readonly string[]` | Ninguno | Es el patrón de funciones de plug-in que se permite según esa regla de importación. |

- Si se especifica una ruta relativa a `path`, entonces se resolverá como una ruta relativa desde `muon.json`.
- Cuando se especifica `mode` junto con `"validate"`, solo se pueden llamar las funciones de plugin a partir de los módulos virtuales con capacidades, generados por herramientas como Vite.
  `"simple"` En ese caso, se seguirá la práctica habitual: se publicará `window.muon` junto con el objeto del espacio de nombres que se encuentra debajo de él, en la página.
- `pages` Se encarga simplemente de determinar si se debe insertar o no el bridge de API de la plataforma en la página.
  `"validate"` En este caso, se trata de un bridge no enumerativo, utilizado para llamar a las capacidades. `"simple"` En este contexto, el nivel `window.muon` es el objeto al que se le aplican estas capacidades.
  Para que la versión de escritorio pueda cargar páginas y recursos secundarios, es necesario otorgar permisos adicionales en el punto `network.allow`.
- En la versión de escritorio, si se omite el valor `plugins`, las funciones plugins no se publicarán. En la versión para Android, si se omite el valor `simple`, las funciones internas correspondientes sí se publicarán. Si se especifica un array vacío, ni las funciones internas ni las funciones plugins se publicarán.
  Si se desea activar los plugins internas, se debe especificar `"internal"` en `name`.
  Si se desea activar plugins externos, se debe especificar el nombre del archivo, sin su extensión, en `name`.
  Por ejemplo, cuando se utiliza `muon_fs_dialogs_gtk3.so`, entonces `name` se convierte en `"muon_fs_dialogs_gtk3"`.
  `"internal"` Es el nombre de la reserva. No puede utilizarse como nombre de una plataforma externa.
  No se puede especificar el valor `name` más de una vez.
- `plugins[].config` Se trata de la tabla de configuraciones que se pasa a esa plugin durante el proceso de inicialización.
  Si no se especifica, o si se utiliza el valor `{}`, se considerará que la configuración es nula.
  El valor de “key” no puede ser una cadena vacía. Además, ni “key” ni “value” pueden contener los caracteres NUL.
  Lo que se puede especificar en “value” son únicamente cadenas de texto. Se pueden especificar cadenas que contengan espacios en blanco o salidas de línea. Sin embargo, es posible que se produzcan errores al especificar valores como “object”, “array”, “number”, “boolean” o “null”.
  La interpretación y significado de los valores que constan de varias líneas, así como de los separadores utilizados en las expresiones regulares, es responsabilidad de cada plugin.
- Las propiedades `fs.readFile.maxBytes` y `fs.readTextFile.maxBytes` de los plugins internas, respectivamente, establecen el límite máximo de bytes de datos que se pueden leer por cada llamada a `muon.fs.readFile` y `muon.fs.readTextFile`.
  El valor debe ser una cadena de dígitos ASCII que represente un entero decimal sin signo. El número completo debe estar en el intervalo `uint64_t`. Se admiten ceros a la izquierda.
  Cadena vacía, símbolos, espacios en blanco, decimales, notación exponencial, sufijos de unidades, y exceso de datos son valores incorrectos.
  En ambos casos, cuando no se especifica ningún valor, el tamaño es de 64 MiB (`67108864` byte). `"0"` también es válido. En `readFile()`, solo se permite un rango vacío; en `readTextFile()`, solo se permite una fuente vacía.
  Los valores incorrectos no se reverten a los valores establecidos por defecto. En cambio, se produce un error en la inicialización de la plataforma integrada, debido al carácter `must be an unsigned decimal byte count` que sigue al nombre de la clave correspondiente.
  La configuración se establece durante la inicialización del plugin. No se puede modificar durante su ejecución. Las modificaciones se reflejan en la próxima inicialización o reinicio del plugin.
  Estos dos ajustes se aplican de forma independiente únicamente a las funciones correspondientes. No se trata de una cantidad total que suma varias operaciones. `readTextFile()` permite que se utilicen hasta la cantidad máxima permitida. En caso de exceder esa cantidad, no se produce ningún error, sino que la solicitud es rechazada antes de realizar la verificación en formato UTF-8/NUL.
- `plugins[].allow` es una lista blanca que permite que las funciones que posee el plugin sean accesibles en el nivel `window`, en el modo `simple`.
  En el modo `simple`, es un requisito indispensable. En el modo `validate`, no se puede especificar.
  Se puede especificar un patrón como el de `muon.fs.*`.
  `*` no supera los límites de `.`. `**`, por su parte, coincide con todos los caracteres posteriores.
  Los caracteres mayúsculos y minúsculos de los patrones se distinguen entre sí.
  Para permitir que las funciones se llamen desde la página en cuestión, es necesario permitir también la inserción de bridges de API en esa página, como se indica en `plugin.pages`.
- `plugins[].imports` es una autorización de importación para el modo `validate`.
  `validate` En el modo “Modo”, es necesario especificar un elemento de plugin. Además, no se puede utilizar un array vacío. En el modo `simple`, no es posible especificar tal elemento.
  `sources` es un glob que se refiere a la ruta de importación relativa desde la raíz del proyecto Vite. En cambio, `packages` representa una coincidencia total con `name`, que se obtiene al buscar el `package.json` más cercano desde el punto de importación.
  El archivo `package.json` del propio proyecto no se considera parte de las `packages`, sino que se trata como un archivo de código normal.
  `sources` y `packages` pueden ser especificados uno o ambos. Si se especifican ambos, entonces se permite que coincidan con cualquiera de ellos.
  La regla “import” que no especifica ninguno de los dos valores es considerada como un error en la configuración.
- `plugins[].imports[].allow` es el camino de función que se permite en el modo `validate` para ese importador.
  Debe ser un arreglo obligatorio y no puede ser un arreglo vacío.
  Se puede utilizar la misma sintaxis de glob que en el caso de `plugins[].allow`. En el escritorio, para la verificación de permisos durante el tiempo de ejecución, se pasa directamente la sintaxis de glob que se haya especificado.
  Por otro lado, cuando se genera la exportación nombrada de módulos virtuales como `muon:executor`, en el lado de Vite, se procede a la descomposición de esa exportación en rutas de funciones específicas.
  La lista de funciones de los plugins internas se obtiene del catálogo que posee muon-ui. En el escritorio, el parámetro wildcard de los plugins externas es Vite. Durante las operaciones dev/build, el plugin `muon-plugin-inspector` se carga, y los metadatos se recopilan a partir de `muon_init_plugin()`.
  El inspector utiliza `plugins[].config` y `signature`/`salt` para realizar la inicialización y la verificación de la firma. Sin embargo, no se llama al cuerpo de la función pública.
  Si no se puede convertir ningún wildcard en una exportación nombrada concreta, entonces ocurre un error en el lado de Vite.
  En Android, los proveedores de plugins externos distribuyen una lista de funciones en formato JSON, además de utilizar el algoritmo SHA-256, según el tipo de ABI. De esta manera, se pueden asignar las permisos correspondientes a cada plugin, a través de una ruta específica de las funciones. Para conocer cómo configurarlo, por favor consulte [Plugins externos para Android](./android.md#plugins-nativos-precompilados).

> Nota: `capabilities` es un valor que se genera durante el proceso de compilación. En el escritorio, `signature` y `salt` también se calculan e insertan en el momento de `muon build` o `muon pack`. En Android, no se especifican estos dos valores; en cambio, se utiliza el algoritmo SHA-256 según el tipo de ABI.
> Se omite la explicación.

## Clave log

| Clave | Tipo | Valor predeterminado | Resumen |
| :------------------- | :------- | :--------- | :--------------------------------------------------------------- |
| `level` | `string` | `"info"` | Es el nivel de registro de referencia para todas las fuentes de registros. |
| `output.type` | `string` | `"stderr"` | Es el destino donde se envía la salida de los registros. |
| `output.path` | `string` | Ninguno | Es la ruta del archivo de salida que se utiliza en el caso en que `output.type` es igual a `"file"`. |
| `sources.muon` | `string` | `"info"` | Es el nivel de registro del componente muon. |
| `sources.cef` | `string` | `"warning"` | Se trata del nivel de registro de los logs internos de CEF/Chromium. |
| `sources.console` | `string` | `"debug"` | Se trata del nivel de registro de la salida de la consola de JavaScript. |
| `sources.plugin` | `string` | `"info"` | Es el nivel de registro de la salida de los plugins nativas. |

- En el nivel de registro, se pueden especificar los valores `"debug"`, `"info"`, `"warning"`/`"warn"`, `"error"`, `"fatal"`, `"off"`.
Los registros de la fuente que se hayan especificado como `off` no serán mostrados.
- Si se especifica `level`, todos los niveles de referencia de las fuentes de registro se ajustarán a ese valor.
  Además, si se especifican los valores `muon`, `cef`, `console`, `plugin` para el par `sources`, se puede sobreescribir únicamente la fuente correspondiente.
  Incluso si solo se especifica `sources`, la fuente que no se ha especificado se ajustará al `level` actual, y luego se sobreescribirá individualmente.
  Por lo tanto, si se desea mantener los valores predeterminados `cef: "warning"` o `console: "debug"`, se debe indicar claramente en `sources`, según sea necesario.
- En `output.type`, se pueden especificar los valores `"stdout"`, `"stderr"` y `"file"`.
  En el entorno POSIX, también se puede utilizar el valor `"syslog"`.
  En el entorno Windows, también se pueden utilizar `"debug"` y `"eventlog"`.
- Cuando `output.type` es igual a `"file"`, entonces `output.path` es obligatorio.
- La ruta relativa se resuelve como una ruta relativa desde el punto `muon.json`. El directorio padre se crea, si es necesario.
  La salida de los archivos se realiza como un acto posterior.
- Cuando `output.type` no es igual a `"file"`, al especificar `output.path`, se producirá un error de configuración.

## Clave cdp

A continuación, se muestran las configuraciones de depuración a distancia en la versión de escritorio. En la versión para Android, se puede omitar el campo `cdp.enable` o se puede especificar el valor correspondiente en el campo `false`.

| Clave | Tipo | Valor predeterminado | Resumen |
| :------- | :-------- | :----- | :----------------------------------------------- |
| `enable` | `boolean` | `false` | Activa Chrome DevTools Protocol. |
| `port` | `number` | `9222` | Puerto de escucha de DevTools Protocol. |

- Si se cambia `cdp.enable` a `true`, será posible conectarse desde el DevTools externo o desde los clientes CDP.
  Se trata de configuraciones destinadas al desarrollo y depuración del software. En las versiones distribuidas, active estas configuraciones solo cuando sea necesario.
- `port` debe ser un número entero que está entre `1024` y `65535`.

## Clave launcher

| Clave | Tipo | Valor predeterminado | Resumen |
| :--------------------- | :------- | :--------- | :---------------------------------------------------------------------------------------------------- |
| `defaultVersionPolicy` | `string` | `"tested"` | Es una política de versión CEF que se utiliza cuando `versionPolicy` no está guardado en `muon-launcher.ini`. |

> Nota: El `appId` que no se menciona aquí, se calculará e insertará automáticamente en el momento del `muon build` o del `muon pack`.
> Cuando se definen los servicios de Node.js, muon genera `launcher.nodeRuntime` a partir de la correspondencia entre `engines.node` y muon de cada servicio. Si se especifica este valor en la configuración del usuario, se producirá un error de compilación.
