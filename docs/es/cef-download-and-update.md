# Descarga y actualización de CEF

Los archivos de conjuntos binarios de CEF son conocidos por su gran tamaño.
Además, si se descubre alguna vulnerabilidad en CEF, el binario de CEF se actualizará. Si se sigue distribuyendo la aplicación muon tal como está, la actualización del binario de CEF implicará también la actualización de toda la aplicación muon.

Por lo tanto, la versión de escritorio de muon se encarga de reducir el tamaño de los archivos que se distribuyen junto con la aplicación muon. Además, simplifica el proceso de actualización de los archivos binarios CEF. Esto se logra mediante la descarga de los archivos binarios necesarios al iniciar la aplicación muon, lo que permite que la aplicación funcione de manera eficiente.
Si se define [Servicios de Node.js](services.md) en la aplicación de escritorio, también se preparará el runtime de Node.js en el nodo `engines.node`, que cumplirá con los requisitos de `package.json` para cada servicio.
`muon build` y `muon pack` contienen el código del servicio, los paquetes que dependen durante su ejecución, así como las condiciones de versión del Node.js necesarias. El archivo de ejecución es preparado por el lanzador.

Cuando se ejecuta `npm run dev`, o cuando se compila `muon-core`, o después de la compilación, si no existe el archivo binario de CEF en el dispositivo local, este se descargará automáticamente desde el sitio oficial de distribución de CEF. De esta manera, los usuarios finales podrán ejecutar la aplicación muon.
Esto lleva algo de tiempo. Sin embargo, el archivo CEF.tarball descargado se almacena localmente. Por lo tanto, en las siguientes ocasiones, se utilizará ese almacenamiento para la descarga.
En los casos en que sea necesario utilizar Node.js en tiempo real, el código correspondiente se obtiene desde el sitio oficial de distribución de Node.js, tanto durante el desarrollo como después de la distribución del programa. De esta manera, se puede utilizar el mismo muon de almacenamiento para guardar los datos.
Si se necesitan tanto CEF como Node.js, ambos se prepararán de forma paralela. Las notificaciones sobre el progreso se realizan en forma secuencial, lo que permite actualizar de manera segura una sola pantalla de progreso mientras se realiza el descargue simultáneo de los archivos.

- El almacenamiento local se encuentra en el directorio `~/.cache/muon/` en el caso de Linux, y en el directorio `$HOME\.cache\muon\` en el caso de Windows.
- Al especificar la variable de entorno `MUON_CACHE_DIR`, se puede superponer el directorio de caché con el directorio actual.

En el directorio de la cámara de seguridad se almacenan los catálogos, la información de verificación y los archivos descargados.

```text
~/.cache/muon/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── cef_binary_<version>_<target>_minimal.tar.bz2
    └── node
        └── <version>
            └── node-<version>-<target>.<archive-extension>
```

En la información de lanzamiento de Node.js, se utiliza el formato oficial `https://nodejs.org/dist/index.json`. Los archivos seleccionados se verifican mediante el algoritmo SHA-256, tal como se indica en el archivo `SHASUMS256.txt` correspondiente a la misma versión.
Cuando se utilizan servicios de Node.js, es necesario elegir aquellos que cumplan con todos los requisitos de la versión oficial para la plataforma en cuestión. En otras palabras, se deben seleccionar aquellos servicios que satisfagan tanto los requisitos de `engines.node` como los de muon.
Cualquier servicio que no especifique `engines.node` utilizará la versión LTS más reciente que cumpla con los requisitos. Si no existe ninguna versión LTS que cumpla con los requisitos, la preparación fracasará.
Si algún servicio especifica `engines.node`, se dará prioridad al último lanzamiento de la versión LTS que cumpla con los requisitos. Si no existe ninguna versión LTS que cumpla con los requisitos, se elegirá la versión más reciente de todas las versiones disponibles.

En la salida de `muon build`, o en el tiempo de ejecución que se utiliza normalmente por el instalador, el directorio `dist-muon/<target>` distribuido se trata como un archivo de datos de lectura únicamente.
Cuando el usuario final inicia la aplicación, `muon-launcher` se ejecuta primero en el directorio de estado del usuario, en el archivo `runtime/`. Allí se implementan los archivos binarios CEF, y si es necesario, también se instala la versión runtime de Node.js. Después de eso, se inicia el proceso `muon-core`.
La ejecución de Node.js se encuentra en un directorio separado del directorio de la aplicación, que se denomina `runtimes/node/`. El contenido de este directorio consiste únicamente en `LICENSE` y `bin/node` (en Windows, también se utiliza `bin/node.exe`).
Los archivos como npm y Corepack, que se encuentran en la carpeta de archivos de la herramienta, no se almacenan en el entorno de ejecución.
El perfil CEF se encuentra en el punto `profile/` de la misma ruta de estado de la aplicación.

- Linux: `$XDG_STATE_HOME/<appId>/runtime/` y `$XDG_STATE_HOME/<appId>/profile/`, o `$HOME/.local/state/<appId>/runtime/` y `$HOME/.local/state/<appId>/profile/`
- Windows: `%LOCALAPPDATA%\<appId>.<arch>\runtime\` y `%LOCALAPPDATA%\<appId>.<arch>\profile\`. `<arch>` es `amd64` o `i686`.

En la fase de preparación al inicio del proceso, se determina si se debe actualizar la versión de CEF y el catálogo, de acuerdo con el directorio de estados del usuario, que se encuentra en el directorio `muon-launcher.ini`.
La política de versión CEF de este archivo es exclusiva para CEF. La versión de Node.js se determina a partir de los requisitos de ejecución incorporados en el archivo.
Para obtener información más detallada sobre estos temas, por favor, consulte el capítulo correspondiente.

Los archivos de distribución portátil como `muon pack --type zip` y `muon pack --type tgz`/`tar.gz` son una excepción.
Al iniciar la aplicación de inicio de sesión que se encuentra directamente debajo de `<packageName>/<target>`, `muon-launcher` prepara CEF y las bibliotecas de ejecución necesarias para Node.js, de manera in situ, en la misma carpeta. Además, `muon-core` también se inicia utilizando esa carpeta como carpeta actual.
En los materiales de distribución portátiles, durante la creación del archivo, el elemento `browser.profilePath` se fija en el elemento `profile`. Por lo tanto, el perfil CEF se crea en el elemento `profile/`, que se encuentra directamente debajo del lugar donde se va a ejecutar el archivo.
No se utiliza la carpeta de estado del usuario para el tiempo de ejecución y los perfiles.
Sin embargo, los archivos almacenados en el archivo CEF y Node.js ya descargados se guardarán, como de costumbre, en la carpeta `MUON_CACHE_DIR` o en la carpeta de sistema predeterminada, que es `~/.cache/muon/`.

Los paquetes deb de Linux, en general, también utilizan la carpeta runtime, que es la misma que la utilizada por los instaladores normales.
Los paquetes deb generados en `muon pack --type deb --linux-sandbox=setuid` son una excepción. El helper privilegiado, que pertenece al usuario root, se encarga de preparar el sistema para que pueda utilizar CEF y la versión necesaria de Node.js durante la ejecución del sistema.
Para configurar este sistema en tiempo de ejecución, se requiere tener permisos de administrador. Pero a cambio, el componente `cef-sandbox`, que es necesario en Linux CEF, se activará por completo.

Si distribuiste un paquete deb con setuid creado con una versión de Muon entre la 0.10.0 y la 0.41.0, ambas incluidas, vuelve a generarlo con una versión de Muon que incluya el `muon-runtime-helper` corregido y pide a los usuarios que actualicen el paquete instalado. Las actualizaciones automáticas de CEF no actualizan el `muon-runtime-helper` incluido en el deb. El primer inicio tras la actualización puede tardar más de lo habitual porque Muon vuelve a generar el entorno de ejecución del sistema.
