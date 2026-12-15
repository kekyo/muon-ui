# Referencia del plugin de muon para Vite

En Android, se utiliza el valor `build.targets: ['android']`. En el modo simple, se utiliza el valor `pluginAccess: false`. En el modo validate, es necesario establecer los nombres de las importaciones y las funciones que están permitidas. Para obtener más información sobre la correspondencia entre `build.android` y los módulos virtuales, consulte [Compilar y distribuir aplicaciones para Android](./android.md). Las siguientes descripciones sobre los servidores de desarrollo y CEF se refieren a la versión para escritorio.

El argumento `options` del plugin de muon para Vite es opcional. Si lo omites, se usan los valores predeterminados tanto al iniciar en desarrollo como al compilar para distribución.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({  // Opciones del plugin muon Vite
      build: {
        targets: ['linux-amd64', 'windows-amd64'],
        outputRoot: 'release',
        appName: 'my-app',
      },
    }),
  ],
});
```

## Clave root

| Clave | Tipo | Valor predeterminado | Resumen |
| :--------------- | :-------------------- | :-------------------------- | :------------------------------------------------------------------- |
| `muonPath` | `string` | Entorno de ejecución de muon incluido | Se trata de la carpeta de controlador de tiempo real que se utiliza durante el inicio del desarrollo, en el contexto de muon-core. |
| `cefPath` | `string` | Obtención automática de muon-builder. | Es el directorio CEF que se utiliza al iniciar el desarrollo, o sea, la raíz del archivo CEF. |
| `stagePath` | `string` | `".muon/<public-target>"` | Es el directorio en el que se coloca el runtime de muon para iniciar el desarrollo. |
| `enableDebugger` | `boolean` | `true` | Al iniciar el desarrollo, se activan los atajos de muon en CDP, `F12`, así como los atajos de reciclaje en `Ctrl+F12`. |
| `allowInsecureLocalhost` | `boolean` | `muon.json` y después `false` | Se ignora el error relacionado con la firma HTTPS no válida de localhost durante el inicio del desarrollo. |
| `exitWithServer` | `boolean` | `true` | Se trata de si el servidor de desarrollo de Vite también se cierra o no, en respuesta al cierre o fallo de muon-core. |
| `dev` | `object` | `{}` | Se trata de una configuración de sobreescritura que se aplica únicamente al proceso muon relacionado con el inicio del desarrollo de Vite. |
| `pluginAccess` | `false \| object` | La configuración de `muon.json` con `plugin` | Se trata del método de exposición de la API de los plugins, así como de la configuración de importación de módulos virtuales. |
| `build` | `boolean \| object` | `true` | `vite build` Se trata de una opción que determina si se generará un directorio para la distribución posterior, o si se utilizarán opciones específicas durante la generación del directorio. |

- `muonPath`, `cefPath`, `stagePath`, `open`, `enableDebugger`, `allowInsecureLocalhost`, `exitWithServer` afectan a `vite dev`.
  `muon run` lee los valores de `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost` y `build.configPath`. En cambio, `open` y `exitWithServer` se ignoran.
  `vite build` En este caso, estas opciones relacionadas con el inicio del desarrollo se ignoran.
- `build: false` produce un error cuando se utiliza `muon run`, que es una versión de Vite-backed, y en la que se omite `--assets`.
  Si se especifica `--assets`, no se utilizará el inicio basado en Vite. Por lo tanto, el recurso es iniciado de la manera habitual.
- Cuando se especifican caminos relativos a `muonPath`, `cefPath` y `stagePath`, estos se resolverán como caminos relativos desde la raíz del proyecto Vite.
- Si se omite `muonPath`, se utilizará `runtime/<public-target>`, que ya está incluido en el paquete muon que ya está instalado.
- Si se omite `cefPath`, entonces muon-builder utilizará la información de tiempo de ejecución proporcionada por `muonPath` para descargar y almacenar los artefactos CEF que ya han sido probados.
- Cuando se definen servicios Node.js en las aplicaciones de escritorio, `vite dev` prepara, junto con CEF, el código runtime necesario para ese servicio en Node.js.
- Si se omite `stagePath`, se utilizará `.muon/<public-target>`, que se encuentra en la raíz del proyecto Vite.
- Al activar `enableDebugger`, los ajustes de desarrollo activan CDP y permiten abrir muon DevTools con `F12` y reiniciar muon con `Ctrl+F12`.
  Para activar muon DevTools en la versión distribuida, configura `cdp` o `browser.keybind` en `muon.json`. Los argumentos del plugin de Vite solo afectan al desarrollo.
- Si se especifica `allowInsecureLocalhost`, ese valor se almacenará en el archivo de configuración generado para el desarrollo, en el lugar correspondiente a `network.localAccess.allowInsecureLocalhost`, después de `muon.json` del proyecto.
  La prioridad en `vite dev` es la siguiente: primero se utiliza la opción del plugin Vite, y luego `muon.json` y `false`.
  En `muon run`, la opción `--allow-insecure-localhost` tiene prioridad sobre las opciones del plugin de Vite.
  `vite build` ignora las opciones del plugin Vite. En las versiones de construcción destinadas a distribución, se utilizan los valores incluidos en `muon.json`.
- Si se omite `exitWithServer` o se reemplaza por `true`, entonces, cuando muon-core termina su funcionamiento, el servidor de desarrollo de Vite también se detiene.
  En el proceso de reinicio de reciclaje de muon, el servidor de desarrollo de Vite no se cierra.
- En caso de que la ejecución de muon-core fracase, o en caso de que se produzca una terminación no nula, distinta al código de terminación 88, o en caso de que se produzca una terminación por señal, el sistema mostrará el motivo de la terminación en los registros de Vite. Si se logra ejecutar el archivo, también se indicará la ruta de acceso, así como los destinos de salida estándar y de error. La cantidad máxima de información de diagnóstico que se puede almacenar es de 64 KiB.
  Por lo general, Vite también se cierra, y el código de finalización de la CLI será 1. Si ya se ha establecido un código de finalización que no es cero, se mantendrá ese valor.
- En el caso de `exitWithServer: false`, también se muestra una diagnosis de finalización anormal. Sin embargo, Vite continúa ejecutándose, y el código de finalización de la interfaz de línea de comandos no cambia.
  Si se detiene desde el lado de Vite, entonces muon también se detiene. Se trata, por lo tanto, como una detención normal.

## Clave dev

`dev.config` pasa los valores de `config` de la aplicación únicamente al proceso de muon iniciado con `vite dev`.
Estos valores se almacenan en los parámetros de generación para el desarrollo, que se leen después del valor `muon.json` del proyecto.
Por lo tanto, la misma clave sobreescribirá los ajustes del proyecto, mientras que las demás claves se agregarán.

```ts
import { defineConfig } from "vite";
import muon from "muon-ui/vite";

export default defineConfig({
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
      },
    },
  },
  plugins: [
    muon({
      dev: {
        config: {
          apiBaseUrl: "/api",
        },
      },
    }),
  ],
});
```

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com"
  }
}
```

El código de la aplicación obtiene los valores seleccionados en `muon.environments.getConfigValues()`.
El valor `dev.config` se ignora en `vite build`, `muon run`, los materiales de distribución y los paquetes instalados posteriormente. En estos formatos de inicio, se utiliza el valor normal `muon.json`.
Los valores de `dev.config` son todos de tipo cadena. Dado que pueden ser referenciados a través del código de renderer, no se debe incluir ninguna información confidencial en ellos.

## Iniciar solo el servidor de Vite

Si no se ejecuta muon, y solo se ejecuta el servidor de desarrollo Vite normal, se debe especificar `--no-muon` después de `--`, que representa el final de los parámetros de Vite.

```console
vite dev -- --no-muon
```

Las opciones de tipo Vite, como las relacionadas con puertos, deben especificarse antes de `--`. Los parámetros que vienen después de `--` no se consideran como opciones de tipo Vite.

```console
vite dev --port 3000 -- --no-muon
```

`--no-muon` tiene prioridad sobre `muon({ open: true })` y solo desactiva la preparación del entorno de desarrollo y el inicio de muon en `vite dev`. Las demás funciones del plugin de muon para Vite siguen activas, incluidos los módulos virtuales, la vigilancia de cambios y la lectura de los ajustes de muon. También se actualizan las entradas de muon en `.gitignore`. No afecta a `vite build`.

Cuando el script de `package.json` es igual a `"dev": "vite dev"`, npm pasa los parámetros a Vite. Por lo tanto, se ejecuta de la siguiente manera

```console
npm run dev -- -- --no-muon
```

Si se utiliza una secuencia de comandos que solo ejecuta el servidor Vite, se puede incluir el final de los parámetros en el lado del script.

```json
{
  "scripts": {
    "dev:vite": "vite dev --"
  }
}
```

```console
npm run dev:vite -- --no-muon
```

## Clave pluginAccess

`pluginAccess` es una configuración que tiene la misma forma que `plugin` en `muon.json`. Se trata de una configuración que sirve para sobreescribir parte de los datos desde el lado de Vite.
En caso de omisión, se utilizará la configuración `plugin` correspondiente a `muon.json`. En caso de omisión de `plugin.mode`, se considerará que es `"validate"`.
En el modo `validate`, `window.muon` no se revela públicamente. Se importan los módulos virtuales que han sido autorizados, y se llaman a las funciones correspondientes. La verificación de los módulos se realiza durante el proceso de compilación. En el lado nativo, se verifican las capacidades y las funciones permitidas. No se evita que se realicen llamadas desde otro código que haya obtenido las capacidades en la misma página.
También se puede utilizar el modo validate en Android. Para los plugins externos, son necesarias las bibliotecas y los metadatos correspondientes a cada ABI. Las condiciones de la página y las funciones asociadas tienen restricciones específicas de Android. [Configuraciones de Android](./android.md#importaciones-en-modo-validate)

```ts
muon({
  pluginAccess: {
    mode: "validate",
    pages: ["asset://main/**"],
    plugins: [
      {
        name: "internal",
        imports: [
          {
            sources: ["src/native/**"],
            allow: ["muon.executor.spawn"],
          },
          {
            packages: ["@example/trusted-muon-helper"],
            allow: ["muon.executor.spawn"],
          },
        ],
      },
    ],
  },
});
```

| Clave | Tipo | Valor predeterminado | Resumen |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `mode` | `"validate" \| "simple"` | `plugin.mode` | Se trata del espacio de nombres de los plugins y del modo en que se exponen las funciones. |
| `pages` | `readonly string[]` | `plugin.pages` | Es una lista de URLs que permiten acceder al espacio de nombres de los plugins y a las funciones desde la página. |
| `plugins` | `readonly object[]` | `plugin.plugins` | Es una lista de los plugins que se pueden activar, así como de aquellos que tienen permiso para ser importados. |
| `plugins[].name` | `string` | Ninguno | Es el nombre de la plataforma que se va a activar. |
| `plugins[].allow` | `readonly string[]` | Ninguno | Se trata de una lista de permisos para las rutas de funciones que se pueden publicar en modo `simple`. |
| `plugins[].imports` | `readonly object[]` | Ninguno | Lista de importaciones de capacidades permitidas por importador en modo `validate`. |
| `plugins[].imports[].sources` | `readonly string[]` | Ninguno | Es la ruta de importación relativa desde la raíz del proyecto Vite. |
| `plugins[].imports[].packages` | `readonly string[]` | Ninguno | Es una lista de nombres de paquetes NPM a los que pertenece el importador. |
| `plugins[].imports[].allow` | `readonly string[]` | Ninguno | Ese es el path glob de las funciones de plugins que se permiten en ese importer. |

- Los campos son los mismos que los de `plugin` en `muon.json`. Para los valores predeterminados que no se definan, se usan los campos correspondientes de `muon.json`.

## Clave build

Si se especifica `build` junto con `false`, solo se ejecutará la compilación normal de Vite. Además, se desactivará la creación del directorio destinado a la distribución de muon.
En este estado, tanto `muon build` como `muon pack` también se consideran errores. Por lo tanto, no se realiza la construcción del archivo de distribución.
Si se especifica un objeto en `build`, se pueden proporcionar opciones adicionales al build correspondiente a muon, después de `vite build`.
Si se especifica `true` en `build`, o si se omite, entonces se considerará que corresponde a `{}`.

Cuando se definen los servicios de Node.js, `muon build` y `muon pack` contienen el código del servicio y los paquetes de dependencia necesarios para su ejecución. La herramienta de distribución, al iniciarse, se asegura de que el Node.js utilizado sea la versión adecuada para cada servicio. [Configuración de los servicios](./services.md)

| Clave | Tipo | Valor predeterminado | Resumen |
| :----------------- | :------------------ | :----------------------------- | :------------------------------------------------------------------------------ |
| `targets` | `readonly string[]` | Todos los objetivos de escritorio | Es una lista de las ID de objetivos públicos que son objeto de construcción. |
| `allTargets` | `boolean` | `targets` Cuando se omite algo, se utiliza lo equivalente a `true`. | Se trata de si los paquetes instalados son capaces de construir todos los destinos de escritorio correspondientes. |
| `appName` | `string` | `name` de `package.json` | Es el nombre del archivo del paquete de aplicaciones. |
| `appId` | `string` | `name` de `package.json` | Es el ID base del identificador de la aplicación en tiempo real. En los dispositivos con sistema operativo Windows, se incluye el valor `<appId>.<arch>`. |
| `outputRoot` | `string` | `"."` | Es un directorio padre que crea directorios de salida específicos para cada tipo de destino, como el que se muestra en el caso de `dist-muon/linux-amd64/`. |
| `configPath` | `string` | Exploración automática | Se trata de los archivos de configuración muon que se incrustan en el tiempo de ejecución y en el lanzador del programa. |
| `iconPath` | `string` | Icono predeterminado de `muon.json` o muon. | Se trata de archivos PNG que se utilizan como iconos estáticos. |
| `distributionFiles` | `readonly string[]` | `files` de `package.json` | Se trata de una lista de archivos que se copian directamente en la carpeta de distribución. |
| `windowsResource` | `object` | `windows.resource` | Se trata de los metadatos de recursos que se incluyen en el lanzador de Windows y en los instaladores/desinstaladores NSIS. |
| `windowsCodeSigning` | `object \| false` | `windows.codeSigning` | Se trata de una orden de corrección de código externa para los archivos ejecutables de Windows. |
| `linuxDesktop` | `object` | `linux.desktop` | Metadatos relacionados con la entrada en el escritorio de Linux y con los iconos. |
| `packageDirectory` | `string` | Paquete muon ya instalado | Es la carpeta del paquete muon, que incluye los archivos `runtime/` y `native/`. |

- Si se omite tanto `targets` como `allTargets`, el paquete muon ya instalado generará todos los destinos de escritorio correspondientes.
  Si `allTargets` vale `true`, tiene prioridad sobre `targets`.
  En `targets`, se puede especificar uno de los valores `linux-amd64`, `linux-armhf`, `linux-arm64`, `windows-i686`, `windows-amd64`, `android`.
- Si se omite `appName`, entonces se generará desde `name` que se encuentra en `package.json`.
  Si no existe `name`, entonces se utiliza `muon-app`.
  En los nombres de los paquetes que incluyen el atributo “scope”, se utiliza el nombre sin ese atributo. Los caracteres que no pueden ser utilizados como nombres de arranque se regularizan con `-`.
  En los dispositivos con sistema operativo Windows, el valor `.exe` se asigna automáticamente.
- Incluso si se omite `appId`, se seguirá generando el ID de base desde `name`, que se encuentra en `package.json`.
  El carácter `@scope/name` se convierte en `scope.name`. Los demás caracteres que no pueden ser utilizados, se normalizan a `-`.
  En el target Linux, los valores generados se almacenan directamente como `launcher.appId`. Estos valores luego se incluyen en el archivo de lanzamiento, junto con `muon-core`.
  En el caso de Windows Target, se insertarán `<appId>.amd64` en `windows-amd64` y `<appId>.i686` en `windows-i686`.
- Si se especifica una ruta relativa a `outputRoot` y `configPath`, entonces se utilizará esa ruta como ruta relativa desde la raíz del proyecto Vite.
  Si se omite `configPath`, se buscará en el directorio raíz del proyecto Vite, en el orden de `muon.json5`, `muon.jsonc`, `muon.json`.
  Si no existe ningún archivo de configuración, se considerará que se trata de `{}`.
- `iconPath` Se resuelve como una ruta relativa desde la raíz del proyecto Vite.
  `windowsResource.iconPath` y `linuxDesktop.iconPath` son override que se aplican únicamente a cada uno de los objetivos en cuestión.
- Si se omite `distributionFiles`, entonces se utilizará `files` que se encuentra en `package.json` como lista de candidatos.
  Si se especifica, entonces `files` de `package.json` tendrá prioridad sobre el resto. En este caso, un array vacío se considerará como un archivo adicional.
  Los pasos candidatos solo aceptan los pasos relativos. Los pasos absolutos no pueden utilizarse.
  Por lo general, lo que se copia son solo los archivos. El destino de la copia es la carpeta `basename`, que se encuentra directamente bajo la carpeta de distribución del destino específico.
  Los incluye/excluye implícitos de los directorios, glob y npm no se desencadenarán.
  Se excluyen el contenido de la ruta resuelta como `asset.sourcePath`, los directorios `node_modules` y `.git`, y todo el contenido del directorio de distribución de destino.
  Si hay varios candidatos que pueden ser copiados al mismo `basename`, se producirá un error.
- Cuando se compila la versión de escritorio utilizando el plugin Vite, el parámetro `build.outDir` se utiliza como origen de los recursos. Además, los recursos que se encuentran en el archivo ZIP reciben el prefijo `main/`.
  Por lo tanto, los recursos obtenidos después del proceso de construcción pueden ser referenciados desde el valor `asset://main/`.
- `windowsResource` acepta el mismo clave que `windows.resource` de `muon.json`. Se trata con la misma prioridad que la opción `--windows-*` del CLI.
- `windowsCodeSigning` acepta el mismo código que `muon.json` en `windows.codeSigning`. Si se especifica `false`, entonces la configuración de firma de `muon.json` se deshabilitará.
- `linuxDesktop` acepta el mismo clave que `linux.desktop` de `muon.json`. Se trata con la misma prioridad que la opción `--linux-*` del CLI.

> Nota: En cuanto al parámetro `packageDirectory`, se trata de un parámetro utilizado para pruebas y validaciones de paquetes.
> Se omite la explicación.

## Crear una AppImage

En `vite build`, se genera el directorio de distribución. Si se desea crear un archivo de ejecución único para Linux, denominado AppImage, debe ejecutar el siguiente comando en la raíz del proyecto.

```bash
npx muon pack --type appimage --target linux-amd64
```

`muon pack` lee la configuración de muon de `vite.config.*`. Luego, lleva a cabo el proceso de generación de un archivo de tipo AppImage desde la versión Vite. No es necesario realizar el proceso de `vite build` de antemano. El formato de distribución se especifica mediante la opción `--type` del CLI. La herramienta Vite no cuenta con opciones para especificar el formato de distribución, como `type` o `pack`.

Si se desea registrar el script npm, por favor, agregue los siguientes elementos en el campo `scripts` del elemento `package.json`.

```json
{
  "scripts": {
    "pack:appimage": "muon pack --type appimage --target linux-amd64"
  }
}
```

Se puede ejecutar en `npm run pack:appimage`. Para obtener información sobre el destino de salida, las especificaciones para ARM, y los herramientas necesarias, por favor consulte [Crear y ejecutar una AppImage](./muon-cli-advanced-topics.md#crear-y-ejecutar-una-appimage).
