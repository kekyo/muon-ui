# muon CLI

Para los valores `prepare`, `build` y `pack --type apk` destinados a Android, por favor consulte [Compilar y distribuir aplicaciones para Android](./android.md). A continuación, se detallan los pasos a seguir para la versión de escritorio. Los valores correspondientes a `--all` también se aplican únicamente a la versión de escritorio.

Básicamente, muon está diseñado para ser utilizado junto con el plugin Vite. Sin embargo, también es posible desarrollar el programa sin utilizar el plugin Vite.
En ese caso, se utiliza el comando CLI `muon`.

## Ejecución directa con muon run

Si no se desea utilizar el servidor de desarrollo de Vite, y se desea abrir directamente en muon la carpeta de assets que ya se ha generado localmente, se puede utilizar `muon run`.

```bash
npx muon run
```

- El parámetro `muon run` no inicia el servidor de desarrollo de Vite. Por lo tanto, en el caso de `muon run`, el HMR no funciona.
- Si en el elemento `server.proxy` de Vite hay al menos una definición, entonces el proxy solo puede utilizarse a través de los servidores de desarrollo de Vite. Por lo tanto, este mecanismo no funciona en las aplicaciones que se inician. Como resultado, el elemento `muon run` genera una advertencia en el canal de salida stderr.
- Si se especifica `--assets`, se iniciará directamente el recurso local que se ha indicado, tal como se hace habitualmente.
- Si se omite `--assets`, y en `vite.config.*` solo hay una sola plugin llamada muon y Vite, entonces `muon run` ejecutará `vite build` antes de iniciar el proceso.
  Se leen los valores `build.outDir` y `base` de Vite. Luego, los resultados de la construcción se colocan bajo el elemento `.muon/run/assets/main/`. Después, el elemento `.muon/run/assets` se convierte en `asset.sourcePath`, y así se inicia el proceso de ejecución de muon.
  Por ejemplo, en el caso de `base: "/foo/"`, el resultado se coloca en `.muon/run/assets/main/foo/`. Si en `muon.json` no hay `browser.startPage`, entonces se abre `asset://main/foo/index.html`.
- Si no existe el plugin Vite o muon, entonces se resolverá el problema de la siguiente manera: primero se utiliza la opción `--assets`, luego `asset.sourcePath` de `muon.json`, y finalmente `assets/`.
  En el caso de `asset://main/index.html`, tenga en cuenta que se debe hacer referencia a `assets/main/index.html`. La parte del URL que corresponde al nombre de host se tratará como una subcarpeta.
- Si en `vite.config.*` solo existe una sola plugin llamada muon y Vite, entonces `muon run` leerá los valores correspondientes a `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost` y `build.configPath`.
- Si se especifica el mismo parámetro en la opción CLI, entonces se dará prioridad a la opción CLI. En ese caso, el valor `open` será ignorado en comparación con el valor `muon run`.
  `build: false` genera un error en el caso de la inicialización con Vite-backed, cuando `--assets` se omite. Sin embargo, cuando `--assets` se especifica, se inicia el asset de forma tradicional.
- La prioridad de `allowInsecureLocalhost` es la siguiente: `--allow-insecure-localhost`, las opciones del plugin Vite, `muon.json`, y `network.localAccess.allowInsecureLocalhost`, `false`.
  La flag CLI solo se activa cuando se configura de esa manera. No existe ningún formato CLI en dirección negativa.
- Indica `--no-debugger` para desactivar los valores predeterminados de desarrollo para muon DevTools, el atajo de reinicio y CDP.
- Para ignorar los errores relacionados con la certificación HTTPS para desarrollo en localhost, se debe especificar `--allow-insecure-localhost`.
  Si se pasa este flag “raw” directamente al muon-launcher utilizado para la distribución, el programa seguirá siendo rechazado antes de poder iniciarse.
  Si este comportamiento es necesario en la versión de construcción utilizada para la distribución, por favor, configure el valor de `network.localAccess.allowInsecureLocalhost` en `muon.json`.
- `muon run` Se prepara CEF antes de la inicio del proceso. Si se definen servicios de Node.js, también se debe preparar Node.js. Se utiliza el archivo `runtimes/node/bin/node` dentro del escenario (en Windows, se utiliza el archivo `node.exe`).

A diferencia del uso del plugin Vite, es posible dividir la gestión de las páginas de manera natural, basándose en el nombre del recurso al que se refiere cada página.
Por ejemplo, `asset://main/index.html` y `asset://sub/index.html` se consideran como orígenes con CEF diferentes.
Puede utilizarse para lograr una alta separación de seguridad, o también para filtrar los datos mediante listas blancas de muon.
Para obtener más detalles, por favor consulte el capítulo sobre las permisos de los recursos locales.

> Aunque la herramienta Vite también permite la separación de los nombres de los recursos, por defecto, los archivos de contenido generados por Vite se almacenan todos en la carpeta `main/`. Por lo tanto, si se desean utilizar nombres de recursos diferentes, es necesario configurar el proceso de compilación de Vite o hacerlo manualmente.

## Compilación para distribución

La generación de las construcciones para la distribución también puede realizarse desde la interfaz de comandos de `muon`.

```bash
npx muon build
```

Si en `vite.config.*` se incluye el plugin muon y Vite, entonces `muon build` leerá los parámetros de `muon({ ... })`. Además, utilizará las mismas configuraciones de construcción que `vite build`.
Sin embargo, si se especifican opciones de CLI, esos parámetros serán sobrescritos.

Si el plugin muon Vite no está configurada, entonces `muon build` no ejecutará automáticamente el script npm para la creación de contenido, ni `vite build`. En cambio, los recursos que ya existen se agruparán en un directorio destinado a su distribución.
En este caso, los recursos correspondientes a los atributos `--assets` y `muon.json` se resolverán en el orden `asset.sourcePath` y `assets/`, respectivamente (al igual que en el caso de `muon run`).

`asset.sourcePath` Se trata de una ruta relativa desde el directorio donde se encuentra el archivo de configuración, o bien, puede ser tratado como una ruta absoluta.
Si la fuente del recurso es un directorio, se empacará en el archivo `assets.zip`. En caso de que sea un archivo ZIP, se copiará directamente en el destino especificado, que es `assets.zip`, y luego se realizará la firma del archivo.
Además, si se especifican archivos comunes como `README.md` o `LICENSE` en `files` de `package.json`, los archivos que cumplen con las condiciones se copiarán directamente en el directorio de distribución correspondiente.
Si especificas `build.distributionFiles` en el plugin de muon para Vite, se usa esa lista en lugar de `files` de `package.json`.

Cuando se definen servicios Node.js en las aplicaciones de escritorio, `muon build` y `muon pack` contienen el código del servicio y los paquetes de dependencia necesarios para su ejecución. La herramienta de instalación, al ejecutarse, asegura que Node.js esté actualizado a la versión adecuada para cada servicio. Las actualizaciones se reflejan en la próxima ejecución del servicio.

Si se desea especificar un objetivo, se utiliza el valor `--target linux-amd64`. Si se desea generar todos los objetivos relacionados, se utiliza el valor `--all`.
Sin el plugin de muon para Vite, si no indicas un destino para `muon build`, se usa la plataforma del equipo actual.

A continuación, se muestran ejemplos de las opciones que se pueden especificar en el archivo binario de la aplicación muon, generado durante el proceso de construcción: nombre del archivo, icono, etc.

```bash
npx muon build --icon icons/app.png --windows-version 1.2.3
npx muon build --icon icons/app.png --linux-name "My App"
```

- `--icon` Se trata de la especificación de la imagen de icono estática para la aplicación muon. Se convierte en una fuente común para las imágenes de la barra de título durante el inicio, tanto en Windows PE/NSIS como en Linux.
- En Windows Target, es posible sobrescribir los metadatos de recursos de Windows para el lanzador y el instalador NSIS, en los campos `--windows-icon`, `--windows-product-name`, `--windows-file-description`, `--windows-company-name`, `--windows-version` y `--windows-copyright`.
  `--windows-icon` Se trata de un override de icono específico para targets de Windows.
  El mismo valor también puede ser especificado como `windows.resource` dentro de `muon.json`.
- Cuando se realiza el código de censura en Windows, se deben especificar `--windows-sign-command`, así como `--windows-sign-arg` y `--windows-sign-target`, los cuales pueden ser especificados repetidamente.
  En `--windows-sign-arg` se necesita el archivo `{path}`, que se reemplaza en los archivos a firmar. También se pueden utilizar los archivos `{target}` y `{kind}`.
  Si se especifica `--no-windows-code-signing`, entonces `windows.codeSigning` de `muon.json` se deshabilitará.
- En los dispositivos con sistema operativo Linux, es posible sobrescribir los metadatos de la entrada de escritorio en los campos `--linux-desktop-id`, `--linux-name`, `--linux-comment`, `--linux-icon`, `--linux-categories`, `--linux-startup-notify`.
  `--linux-icon` Se trata de un ícono de sobreescritura específico para targets de Linux.
  El mismo valor también puede ser especificado como `linux.desktop` dentro de `muon.json`.

> Si no se utilizal plugin Vite, y los assets generados se cargan directamente mediante la CLI de muon, entonces la CLI no realizará el proceso de asignación de los módulos virtuales (la referencia al plugin muon se realiza a través de `import`).
## Crear y ejecutar una AppImage

AppImage es un archivo único diseñado para Linux, que puede ejecutarse sin necesidad de utilizar un instalador. Se puede crear utilizando las siguientes órdenes, según el tipo de CPU en cuestión.

```bash
npx muon pack --type appimage --target linux-amd64
npx muon pack --type appimage --target linux-armhf
npx muon pack --type appimage --target linux-arm64
```

El origen de generación es `artifacts/<packageName>-<version>-<target>.AppImage`. Incluso si se omite `--type`, se incluirá el formato AppImage en la forma de generación de archivos para Linux. No es posible elegir este formato para Windows y Android.

Para crear el entorno necesario, se requiere Linux, Node.js, `binutils` con `readelf` y `file`. También se necesita un shell normal y las herramientas coreutils. En Debian y Ubuntu, se puede instalar lo que falte con `apt-get install binutils file`. También es posible generar archivos para plataformas ARM, desde hosts de tipo amd64. Las versiones fijas de appimagetool y los programas de inicio específicos para cada CPU se obtienen en la primera versión del paquete. Se realiza una verificación con SHA-256. Después de eso, se utilizan los archivos `$XDG_CACHE_HOME/muon/appimage`; si no se especifica nada, se utilizan los archivos `~/.cache/muon/appimage`. En `MUON_APPIMAGE_TOOLS_DIR`, se puede especificar otro lugar de almacenamiento. [appimagetool](https://github.com/AppImage/appimagetool/tree/1.9.1) [Programa de inicio](https://github.com/AppImage/type2-runtime/tree/20251108)

Se deben distribuir los archivos adecuados para la CPU que va a ejecutarlos. Además, se debe otorgarle los permisos necesarios para que pueda ejecutarlos.

```bash
chmod +x ./my-app-1.0.0-linux-amd64.AppImage
./my-app-1.0.0-linux-amd64.AppImage
```

CEF no se incluye en esta opción. En la primera inicialización, el lanzador existente se encarga de obtener CEF. En los aplicaciones que utilizan los servicios de Node.js, también se obtiene Node.js necesario para su funcionamiento. La política de selección de CEF es la misma que para el formato deb. Se pueden utilizar valores además de `tested`. Los módulos de ejecución preparados y las cachés válidas se pueden reutilizar. Sin embargo, si se elige una versión que aún no se ha obtenido o si no existe el catálogo necesario, será necesario realizar una comunicación adicional para obtener la versión deseada. No se trata de un formato que garantiza que el programa pueda iniciarse en modo offline desde el primer momento.

La carpeta de archivos obtenida se guardará en el directorio `$XDG_CACHE_HOME/muon/`. Si no se ha especificado un lugar de almacenamiento, se guardará en `~/.cache/muon/`. En `MUON_CACHE_DIR` se puede especificar otro lugar para guardar los archivos.

El contenido de AppImage es de uso exclusivo para lectura. Para CEF, Node.js y el estado de inicio, se deben preparar los valores correspondientes a `$XDG_STATE_HOME/<appId>/runtime/`. Si no se especifican, se utiliza el valor de `~/.local/state/<appId>/runtime/`. El perfil del aplicativo se basa en la configuración del campo `browser.profilePath` del aplicativo. Después de mover el archivo AppImage a un nuevo lugar, se debe iniciar el aplicativo directamente desde ese nuevo lugar. De esta manera, se actualizarán los menús y los lugares donde se pueden iniciar automáticamente el aplicativo. No es necesario activar nuevamente la función de inicio automático. [Eliminación de la ubicación de almacenamiento y de la registración](./package-install-location-advanced-topics.md)

Para el inicio normal, se necesita la función FUSE del kernel, además de los permisos necesarios para utilizarla. El programa de inicio que utiliza muon incluye de forma estática las bibliotecas de espacio de usuario de FUSE. Por lo tanto, no es necesario instalar `libfuse2` por separado. En entornos donde no es posible utilizar FUSE, se deben utilizar métodos de ejecución diferenciada. [Configuración de type2-runtime](https://github.com/AppImage/type2-runtime/blob/20251108/README.md) [Desarrollo y ejecución](https://docs.appimage.org/user-guide/troubleshooting/fuse.html)

```bash
./my-app-1.0.0-linux-amd64.AppImage --appimage-extract-and-run
```

En el menú y en el caso de inicio automático, se debe indicar la ruta del archivo AppImage original. Este parámetro no se guarda. Si se intenta iniciar el programa desde sesiones en las que no se puede utilizar FUSE, es necesario configurar la variable de entorno `APPIMAGE_EXTRACT_AND_RUN=1` de esa sesión. El método setuid en el CEF sandbox es exclusivo para deb. Si se especifica `--linux-sandbox=setuid` en el archivo AppImage, se producirá un error durante el proceso de empaquetado. [Restricciones de la “sandbox”](./limitation.md#limitaciones-para-activar-el-aislamiento-de-cef-en-linux)

### Entorno de ejecución en Linux

Los requisitos de desarrollo para los binarios distribuidos son los de Debian 12. Para su ejecución, se necesitan GTK 3, GLib 2.74 o versiones superiores, además de los métodos de entrada correspondientes, el cargador de imágenes y los datos de configuración necesarios. Estos componentes deben instalarse como paquetes del sistema operativo. El límite inferior para GLib se determina según lo indicado en [API para crear enlaces simbólicos de forma asíncrona](https://docs.gtk.org/gio/method.File.make_symbolic_link_async.html), utilizado por muon.

GTK, GLib y sus módulos relacionados utilizan componentes del sistema operativo como su base de funcionamiento. Los métodos de entrada y los temas también se ajustan según las configuraciones del destino de ejecución. Para las versiones binarias de amd64, arm64 y armhf, es necesario que el glibc utilizado sea la versión 2.34 o superior. También son necesarios los componentes de ejecución de C++, NSS, ALSA, X11・Wayland, los controladores de GPU, GBM, los certificados CA, y también `curl`. Por ejemplo, en el caso de un contenedor con la configuración mínima, si solo se instala el archivo AppImage, no se tendrán todas las bibliotecas necesarias para su ejecución.

Los requisitos mínimos se calculan a partir del CEF que se genera al compilar el muon, así como de todos los componentes nativos que se han creado. Para obtener información detallada, puede consultar el archivo `linux-dependencies.json`, que se encuentra en la misma carpeta que el archivo `dist/runtime/<target>/linux-dependencies.json.txt` incluido en el NPM. En deb, se establecen las condiciones de dependencia que se derivan de esta información y de los componentes nativos de la aplicación. Incluso si se cumplen los requisitos de las versiones de GTK y GLib, no garantiza que el programa funcione en cualquier distribución.

Incluso si se selecciona un CEF en el futuro durante la ejecución, se utilizarán los requisitos calculados a partir del CEF utilizado durante el proceso de compilación. Los requisitos adicionales específicos de ese CEF no se volverán a evaluar. Si la plataforma nativa requiere bibliotecas adicionales, entonces también es necesario compilar la plataforma de acuerdo con las condiciones del entorno en cuestión. [Entorno de ejecución de Linux en CEF](https://chromiumembedded.github.io/cef/branches_and_building.html)
