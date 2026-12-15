# Primeros pasos con muon

Estos pasos se aplican a Linux y Windows. Para configurar Android y crear el APK, consulta [Compilar y distribuir aplicaciones para Android](./android.md).

Vamos a crear nuestra primera aplicación con muon.
Es fácil crear una aplicación muon desde cero o convertir una aplicación web que ya tienes.

Para verlo, empieza con un proyecto web normal.
Crea «my-muon-app» como de costumbre a partir de una [plantilla de Vite](https://vite.dev/guide/).

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

Aquí usamos React con TypeScript. Puedes elegir otra opción.
Te recomendamos usar TypeScript. Más adelante explicaremos por qué.

Instala los paquetes necesarios e inicia la aplicación con estos comandos.

```bash
cd my-muon-app
npm install
npm run dev
```

Una vez iniciado el servidor de Vite, haz clic en el enlace que aparece para abrir la página en el navegador.
De momento tienes un proyecto de Vite sin muon.

Añade muon al proyecto en dos pasos.

1. Instalar el paquete de muon
2. Configurar el plugin de muon para Vite

Eso es todo. Verás que los dos pasos son sencillos.

## Instalar el paquete de muon

El paquete muon (nombre oficial: `muon-ui`) se instala en `devDependencies`.

```bash
npm install -D muon-ui
```

El paquete muon incluye los siguientes elementos

- muon CLI
- muon Vite – Plugin
- Definiciones de tipos en TypeScript para los plugins incluidas en muon
- Conjuntos binarios de muon, por plataforma

CEF se obtiene a partir de los CDN oficiales, en el momento en que sea necesario. Si se define un servicio Node.js en la aplicación de escritorio, entonces muon también obtiene la versión de Node.js desde el sitio web oficial de distribución.

## Configurar el plugin de muon para Vite

Basta con instalar el paquete muon para que casi todo esté listo. Ahora, es necesario activar el plugin Vite de muon, de modo que podamos utilizar HMR (Hot Module Replacement) y construir aplicaciones con muon.

Para aquellos que no conocen HMR, se puede explicar de manera sencilla: durante el proceso de desarrollo, Vite funciona como un servidor virtual. Esto permite que las páginas se muestren en el navegador. Además, cuando se edita una página, esta se actualiza casi en tiempo real.
En otras palabras, se trata de una función muy útil, que permite visualizar automáticamente los resultados de la edición.

La plugin Vite de muon es compatible con HMR. En lugar de utilizar el navegador, se inicia muon como herramienta principal, y en la aplicación muon se puede utilizar HMR.
Para activar esto, se debe agregar el siguiente código en `vite.config.ts`

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // Plugin de React
    muon(),   // Añade el plugin de muon
  ],
})
```

Por favor, agregue la función `muon()` al array `plugins` que se pasa como argumento a la función `defineConfig()`. Con esto, los plugins muon y Vite se habrán activado. Con esto, la preparación está completa.

Por fin, se inicia el funcionamiento de muon.

```bash
npm run dev
```

¡Así, se mostrará la ventana de muon y tu página!

![Get started](../../images/get-started.png)

Cambie el código fuente de la página. Asegúrese de que el resultado sea el mismo que cuando se muestra la página en el navegador. Así, podrá verificar que el HMR funciona correctamente.
Por ejemplo, si se reemplaza la línea que contiene `<h1>Get started</h1>` dentro de `src/App.tsx` por `<h1>Get started with muon!</h1>`, y luego se guarda el cambio, entonces, sin necesidad de reiniciar el programa, la representación en la ventana muon también se modificará instantáneamente.

Pulsa el botón «Count is 0» del centro de la página y comprueba que el contador aumenta.
Con esto, podemos confirmar que el React del plantilla Vite funciona correctamente.

Si pulsas un botón como «Explore Vite», se abre una ventana nueva con una página que puede resultar decepcionante.

![Forbidden](../../images/forbidden.png)

Es la prueba de que la lista de permisos de muon filtra correctamente el acceso a la red.
Este botón intenta mostrar el sitio web oficial de Vite (`https://vite.dev/`). Pero, por defecto, en muon solo se permite el acceso a los recursos locales. Por lo tanto, el acceso a otros contenidos del sitio web está bloqueado.
La forma de especificar esta lista blanca se explicará en un capítulo separado.

Pulsa `F12` para abrir muon DevTools.

![muon DevTools](../../images/devtools.png)

CDP (Chrome DevTools Protocol) también está activado, así que puedes controlar la aplicación con Playwright o depurarla con VS Code. Encontrarás más detalles en el capítulo sobre DevTools.

Se puede reiniciar el proceso de reciclaje de muon utilizando la combinación de teclas `Ctrl+F12`. La reinicialización del proceso de reciclaje se puede utilizar cuando se realizan cambios en el archivo `muon.json`, entre otros, y estos cambios no pueden ser reflejados en el HMR.

## Compilación para distribución

Cuando la implementación de la aplicación muon esté algo completada, surge la pregunta de cómo se puede distribuir esta aplicación entre los usuarios.
Si se utiliza muon, también es sencillo generar los archivos necesarios para la distribución. Pero antes de eso, es necesario agregar el nombre de la aplicación y los créditos correspondientes.

Estos valores se reflejan en los archivos de configuración de los paquetes NPM, siguiendo las convenciones establecidas. Si se especifican en `package.json`, eso se reflejará en dichos archivos de configuración.
Por ejemplo

```json
{
  "name": "my-muon-app",
  "version": "0.1.0",
  "description": "First time muon app.",
  "files": [
    "README.md",
    "LICENSE",
    "dist"
  ],
  // :
  // :
}
```

Al describirlo de esta manera, se puede reflejar el nombre, la versión y la descripción de la aplicación muon.

Si se especifica un archivo normal en `files`, los archivos que cumplen con las condiciones se copian adicionalmente en la carpeta de distribución.
En el ejemplo anterior, se incluyen los valores `README.md` y `LICENSE`.
Los pasos que se han resuelto como recursos, como se indica en el caso de `dist`, se excluyen de los objetos que deben copiarse adicionalmente.

Cuando esté listo, ejecute `npm run build`. De esta manera, junto con la construcción normal de Vite, se creará también el directorio necesario para la distribución de muon.

```bash
npm run build
```

> Nota: Este es otro nombre para `vite build`, que está definido en `scripts` dentro de `package.json`.

Los archivos que se generaron en el `build.outDir` de Vite se agrupan en el `assets.zip`.
Cuando se definen servicios en Node.js, el código del servicio y los paquetes de dependencia se almacenan en la carpeta de distribución. En el primer inicio del servicio en el destino de distribución, el lanzador muon se encarga de preparar el Node.js adecuado para que cumpla con los requisitos de cada versión del servicio.
Por defecto, se compilan todos los objetos de escritorio, y se generan archivos en la carpeta `dist-muon/`.

```text
dist-muon/
├── linux-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-arm64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-armhf/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── windows-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project.exe
└── windows-i686/
    ├── assets.zip
    ├── :
    └── vite-project.exe
```

Si se desea especificar en detalle los objetivos a crear y los destinos de salida, esto se puede hacer utilizando el parámetro `build` del plugin Vite.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({
      build: {  // Especificación de las opciones de construcción
        targets: ['linux-amd64', 'windows-amd64'],
        iconPath: 'icons/app.png',
        distributionFiles: ['README.md', 'LICENSE'],
        linuxDesktop: {
          name: 'My App (linux)',
        },
        windowsResource: {
          productName: 'My App (windows)',
        }
      },
    }),
  ],
});
```

Los destinos de escritorio que se pueden especificar en `build.targets` son los siguientes

- Targetes de Linux: `linux-amd64`, `linux-armhf`, `linux-arm64`
- Destinatarios de Windows: `windows-i686`, `windows-amd64`

Por lo general, el nombre del archivo ejecutable de la aplicación se genera a partir de `name` en `package.json`. En el caso de los nombres de los paquetes con alcance definido, se utiliza el nombre sin el alcance.
Además, si se coloca una imagen en formato PNG en `build.iconPath`, esa imagen funcionará como el icono del aplicación muon.
Si se especifica `build.distributionFiles`, entonces se dará prioridad a `files` de `package.json`. Si se especifica un array vacío, no se realizará ninguna copia adicional.
Como en el ejemplo anterior, también es posible agregar especificaciones propias de los targets Linux o Windows.

## Creación de paquetes

muon también permite generar de manera sencilla paquetes de distribución, como los instaladores y los archivos de archivado.

Si ya está listo el build para la distribución, entonces solo necesita ejecutar la orden `muon pack`.

```bash
npx muon pack
```

> Si le resulta difícil recordar lo anterior, puede agregar un elemento `pack` dentro de `scripts`, junto con el número `package.json`. Yo hago así :)

`muon pack` utiliza la misma secuencia de construcción que `muon build` para generar el directorio de distribución. Luego, los paquetes se comprimen según el formato especificado.

- Si existe el plugin muon y Vite, se ejecuta el comando `vite build` para generar la aplicación muon.
- Si falta el plugin de muon para Vite, se usan los recursos existentes sin ejecutar `vite build`.

Luego, se generan los archivos finales en el formato especificado, utilizando el valor `artifacts/`.
Los archivos de trabajo generados durante la creación de los paquetes, como el árbol de paquetes de `deb` y los scripts `.nsi` de `nsis`, se crean bajo la carpeta `.muon/pack/`.

Si se ejecuta `muon pack` con la configuración establecida, se generarán paquetes para todos los destinos de escritorio.
A continuación, se presentan ejemplos de cómo se pueden especificar las opciones

```bash
npx muon pack --target windows
npx muon pack --target amd64
npx muon pack --type tgz
npx muon pack --type nsis
npx muon pack --type appimage --target linux-amd64
npx muon pack --target linux-amd64 --type tgz,deb
npx muon pack --target windows-amd64 --type nsis
```

- El objetivo puede especificarse como `--target` o `--all`. En caso de no haberse especificado, se utilizará la configuración correspondiente a `build` del plugin Vite.
  Sin el plugin de muon para Vite o si se omite el destino, se consideran todas las plataformas de escritorio para el empaquetado.
  Además del nombre completo del objetivo, también se pueden especificar los nombres de las plataformas `linux`, `windows`, así como los nombres de la arquitectura `amd64`, `arm64`, `armhf`, `i686`.
- `--type` puede estar compuesto por `zip`, `tgz`, `tar.gz`, `deb`, `appimage`, `nsis`. Estos elementos pueden especificarse entre comas o de forma separada.
  Cuando se omite algo, esto aplica a todos los valores: `zip`, `tgz`, `deb`, `appimage`, `nsis`.
- El `zip` solo puede utilizarse en entornos Windows. Se trata de un archivo ZIP portátil que contiene todos los directorios `<packageName>/<target>`.
- `tgz` o `tar.gz` solo pueden utilizarse en targets de Linux. Se trata de archivos tar comprimidos en formato gzip, que incluyen cada uno de los directorios `<packageName>/<target>`.
  `tgz` es otro nombre para `tar.gz`. El nombre del archivo de salida siempre es `*.tar.gz`.
  Los dispositivos portátiles no incluyen el CEF Binary ni el código de ejecución de Node.js. En el primer arranque, se instalan el CEF directamente en el directorio indicado por `<packageName>/<target>`, y, si es necesario, el código de ejecución de Node.js en el directorio indicado por `runtimes/node/`.
  El perfil también utiliza el archivo `profile/`, que se encuentra en la misma carpeta.
- `appimage` es un archivo de ejecución único diseñado para Linux. Se envía a `artifacts/<packageName>-<version>-<target>.AppImage`.
  CEF se obtiene al iniciar el programa por primera vez. Para obtener información sobre el entorno de creación y cómo iniciarlo, por favor consulte [Crear y ejecutar una AppImage](./muon-cli-advanced-topics.md#crear-y-ejecutar-una-appimage).
- El comando `deb` solo puede utilizarse en sistemas con Linux como plataforma de ejecución. Es necesario que `dpkg-deb` esté en el PATH del entorno de ejecución.
  En Debian/Ubuntu, se puede instalarlo utilizando `sudo apt install dpkg-deb`.
- `nsis` Solo puede utilizarse en entornos Windows. Es necesario que `makensis` esté en el PATH del sistema de ejecución.
  En Debian/Ubuntu, se puede instalarlo utilizando `sudo apt install nsis`.
  En el entorno Windows, se puede descargar desde [Nullsoft Scriptable Install System](https://nsis.sourceforge.io/Main_Page).
- Las combinaciones que no se ajustan a la forma especificada y al objetivo deseado se ignoran. Solo se generan las combinaciones válidas.
  Por ejemplo, el valor `muon pack --type nsis` genera únicamente el archivo NSIS para el sistema operativo Windows. En cambio, para el sistema operativo Linux, no se genera ningún archivo.
- Las opciones CLI pueden especificarse de la misma manera que `--icon`, `--windows-icon`, `--linux-desktop-id`, etc., que se indican en `muon build`.
  `packageName`, `version`, `description`, `author` pueden utilizarse los valores predeterminados en el archivo `package.json`. Estos valores también pueden ser modificados mediante opciones de línea de comando.
- En `muon pack`, el valor especificado en `--package-version` también se utiliza como alternativa para el valor `package.json.version` en Windows.
  Por ejemplo, si se desea aplicar una versión derivada de Git a los archivos que comienzan en el número [screw-up](https://github.com/kekyo/screw-up/), se puede especificar como en el caso de `npx muon pack --package-version "$(screw-up format -e '{version}')"`.

---

## Más información sobre la arquitectura de muon

Con la explicación hasta ahora, creo que se ha comprendido los aspectos básicos para implementar la aplicación muon.
Los lectores que están leyendo esto probablemente también hayan tenido contacto con el Electron. Por lo tanto, aquí explicaré brevemente las diferencias en la estructura interna de ambos dispositivos.

La diferencia decisiva radica en el punto de partida del código de la aplicación, que es definido por el desarrollador, y en la capa que se encarga de gestionar el ciclo de vida de la interfaz de usuario.

- El término “Electron” hereda los atributos de [El modelo de múltiples procesos de Chromium](https://www.electronjs.org/docs/latest/tutorial/process-model).
  Los puntos de entrada preparados por los desarrolladores se ejecutan en el proceso principal del entorno Node.js. Allí, se crea el archivo `BrowserWindow`, y la página se carga en el proceso renderer de Chromium.
  El JavaScript dentro de la página se conecta con el proceso principal a través de los API de IPC, los cuales se publican normalmente mediante el script preload.
- En la versión de escritorio de muon, el proceso muon-core se encarga de inicializar CEF.
  El proceso del navegador de CEF gestiona el ciclo de vida de la aplicación, las ventanas y el entorno de ejecución de los plugins de muon. Para el desarrollador, el punto de entrada principal es la página que se carga en el proceso de renderizado de CEF.
  Las funciones del plugin muon se publican como API asincrónica a través de CEF IPC.
- En el escritorio, se puede ejecutar [Servicios de Node.js](./services.md) como un proceso separado. Desde la página, se pueden llamar a los métodos que han sido publicados por el servicio.

Electron:

```mermaid
flowchart LR
  Main["Main process<br/>Node.js + Electron APIs"]
  Renderer["Chromium renderer process(es)<br/>Page JavaScript"]
  Main -->|"Create BrowserWindow<br/>and load pages"| Renderer
  Main <-->|"IPC, usually exposed through preload"| Renderer
```

muon（Linux・Windows）

```mermaid
flowchart LR
  subgraph Browser["CEF browser process"]
    Core["muon core<br/>C++ / CEF"]
    Runtime["muon plugin runtime"]
    Core --- Runtime
  end
  subgraph Renderers["CEF renderer process(es)"]
    Page["Application page<br/>JavaScript"]
  end
  Core -->|"Create window and load page"| Page
  Page <-->|"CEF IPC / asynchronous facades"| Runtime
```

Desde el punto de vista de los desarrolladores, el principal punto de partida para la aplicación muon es la página que se está leyendo. Por lo tanto, se pueden utilizar los mismos métodos de desarrollo que se emplean en las aplicaciones web comunes basadas en Vite o React.
En el interior, las configuraciones, la lista blanca y el código de ejecución de los plugins, entre otros, se inician antes de que se cree la ventana. Sin embargo, los desarrolladores no necesitan implementar todo esto como JavaScript para el proceso principal.
Gracias al modelo presente en esta página, cualquiera que tenga conocimientos sobre el desarrollo de aplicaciones web podrá comenzar a desarrollar aplicaciones utilizando el framework muon.

Esto no significa que todos los procesos deban implementarse en el JavaScript de la página.
Por ejemplo, la obtención y almacenamiento de datos puede ser realizado mediante API web remotos, [Servicios](./services.md), o mediante programas externos, [plugins de muon](./muon-plugin-develop.md).

- Considere si es mejor implementarlo como servicios en la nube, o como API web en máquinas virtuales alojadas en algún servidor.
- En los servicios Node.js que se encuentran en el escritorio, se pueden utilizar los módulos estándar de Node.js y los paquetes proporcionados por npm.
- Si se utiliza [`muon.executor` Plugins](./muon-built-in-plugin-reference.md), es posible llamar a programas externos para que realicen ciertas tareas.
- Además, si se desea combinar las funciones nativas del sistema operativo de manera más eficiente, también se puede implementar el plugin muon.
