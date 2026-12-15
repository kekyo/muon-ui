# Desarrollo de plugins externos con el SDK independiente y distribución por npm

Al agregar `muon-plugin-sdk` como dependencia de desarrollo, es posible crear plugins en C/C++ sin necesidad de obtener el repositorio de muon-ui. CEF utiliza el mismo ABI C en Linux, Windows y Android. Las autorizaciones para acceder a las aplicaciones se especifican en los `muon.json` de la aplicación.

Cuando se implementa un servicio, se puede generar un modelo especial en `init --kind service`. Para lo relacionado con la API TS para QuickJS, la comunicación con la pantalla y las llamadas nativas desde el servicio, por favor consulte [Servicios en segundo plano](services.md).

## Tu primer plugin

Se ejecuta en la carpeta del aplicativo. Los valores estándar son C++20, cardio, y Make y pkg-config. Para el SDK, utilice la misma versión que la de muon-ui.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

El valor generado por `plugin.cpp` se publicará en `muon.counter.increment`. En JavaScript, se devuelve el valor `Promise<number>`. También se implementan las funciones de llamada asincrónica para completar y finalizar el proceso cardio. Si se elige la versión C99, se debe agregar `--language c` a `init`. En la versión en C, no se utiliza el enlace a cardio, sino que se utiliza la función de llamada asincrónica para completar el proceso. Para información sobre la inicialización, los metadatos de tipo y la propiedad de los valores, consulte [Descripción de los plugins ABI](muon-plugin-develop.md).

## Comprobar e instalar los requisitos

El sistema operativo estándar para el host de desarrollo es Linux. Para Windows, se utiliza MinGW; para Android, se utiliza NDK. `doctor` Permite seleccionar el idioma y el método de compilación necesarios. También se indica qué bibliotecas deben utilizarse en el SDK, así como qué archivos de sistema y qué bibliotecas pkg-config deben incluirse. Se muestran los elementos que faltan, y se proporcionan instrucciones sobre cómo instalarlos o cómo utilizar los documentos oficiales. Este proceso de verificación se realiza también al inicio de la compilación.

| Lo que es necesario | Ejemplo de instalación en Debian y Ubuntu o instrucciones de configuración |
| --- | --- |
| Node.js | Se utiliza la versión correspondiente que se indica en el archivo package.json del SDK. Se puede utilizar Node.js 24. |
| Make・pkg-config・GCC | `sudo apt install build-essential pkg-config` |
| Libraries de desarrollo para Linux de C++ y cardio | `sudo apt install libglib2.0-dev`. Se necesita GIO 2.74 o posterior. |
| Creación de builds con CMake de forma independiente | `sudo apt install cmake`. Usa CMake 3.24 o posterior. |
| Windows i686・amd64 | `sudo apt install mingw-w64` |
| Compilador cruzado para Linux armhf y arm64 | `sudo apt install g++-arm-linux-gnueabihf g++-aarch64-linux-gnu` |
| Android | Ejecuta `sdkmanager "ndk;29.0.14206865"` con Android command-line tools y configura `ANDROID_HOME`. |

Hay detalles detallados sobre los campos [Introducción a Node.js](https://nodejs.org/en/download), [Condiciones de compilación de GLib](https://docs.gtk.org/glib/building.html), [CMake](https://cmake.org/download/), [MinGW-w64](https://www.mingw-w64.org/getting-started/) y [Introducción al NDK](https://developer.android.com/studio/projects/install-ndk). Los comandos de diagnóstico no permiten la instalación ni el consentimiento para los términos de licencia.

```bash
npx muon-plugin doctor --target windows-amd64 --language c
npx muon-plugin doctor --target android-arm64-v8a --android-sdk-path "$ANDROID_HOME"
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64 --json
```

En Crossville, las bibliotecas como GLib no se consideran como bibliotecas destinadas a los host. En lugar de eso, se utilizan bibliotecas de desarrollo específicas para esa CPU. Se puede especificar la ubicación de las bibliotecas mediante `--sysroot` o `--pkg-config-directories`. Si es necesario, se pueden especificar los parámetros del compilador mediante `--cc` y `--cxx`. Los parámetros del compilador no se incluyen en estas opciones.

```bash
npx muon-plugin doctor --target linux-arm64 --sysroot /opt/sysroots/arm64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-arm64 --sysroot /opt/sysroots/arm64
```

Si las bibliotecas externas también se incluyen en el diagnóstico, se debe indicar en el parámetro `packages` de las configuraciones de compilación, cómo se instalan dichas bibliotecas utilizando el comando pkg-config. El autor de la biblioteca debe especificar la forma adecuada de instalarla en el entorno en cuestión. Esto se trata de una configuración para verificar la existencia de la biblioteca; las configuraciones reales de enlace se especificarán por separado en herramientas como Make o CMake.

```json
{
  "packages": [
    {
      "name": "libexample >= 1.0",
      "install": "Install libexample-dev for the selected target architecture.",
      "documentation": "https://example.org/libexample/install"
    }
  ]
}
```

En las aplicaciones que utilizan únicamente los plugins NPM ya compilados, no es necesario contar con el SDK, el compilador ni el NDK para los plugins. Para crear un APK de Android, es necesario utilizar el JDK especificado por muon-ui, además de los componentes del SDK de Android, que se encuentran en el archivo [Entorno para aplicaciones](android.md).

## Elegir la plataforma de destino

| Elemento | Nombres de los objetivos del SDK |
| --- | --- |
| CEF / Linux | `linux-amd64`, `linux-armhf`, `linux-arm64` |
| CEF / Windows | `windows-i686`, `windows-amd64` |
| Android | `android-arm64-v8a`, `android-x86_64` |

En el campo `targets` del plugin, se deben especificar los objetos que se van a proporcionar. Si los objetos solicitados durante la construcción de la aplicación no se convierten en productos finales, se producirá un error. Si se utilizan los campos `build` para cada objeto en el mismo directorio de salida, los productos finales pueden ser agregados al mismo `muon-plugin.json`. Si se cambian los nombres o catálogos de funciones, se deben utilizar nuevos destinos de salida.

En C++, se utiliza la misma cabecera, definiciones y bibliotecas compartidas que las del módulo cardio. El módulo cardio que viene con el SDK es únicamente para enlaces; en las aplicaciones, se utiliza el módulo muon. No se debe incluir ningún otro módulo cardio o módulo de ejecución de C++ en los plugins. El SDK relaciona el ABI con los identificadores de la cabecera del módulo cardio. Sin embargo, no se garantiza la compatibilidad binaria entre compiladores diferentes o con futuros SDKs.

El nivel mínimo predeterminado de Android es el API 24. Los plugins o servicios nativos que utilizan las nuevas API del NDK deben especificar el nivel de API necesario en la configuración de compilación `androidApi`. Por ejemplo, si se especifica el valor 33, el SDK compilará el código para el API 33 y registrará ese valor en el archivo de manifiesto de distribución. Los aplicaciones que se incluyen deben especificar un valor igual o superior a `android.minSdk`. El motor de ejecución de C++ utiliza `c++_shared`. Además, las bibliotecas compartidas de las que depende también son compatibles con páginas de 16 KiB. [Configuración de la plataforma Android en NDK](https://developer.android.com/ndk/guides/cmake#android_platform) [Lenguaje de programación C++ en Android](https://developer.android.com/ndk/guides/cpp-support) [Adaptación a los tamaños de página](https://developer.android.com/guide/practices/page-sizes)

Cuando se incluye una biblioteca compartida que ya está compilada en Android, se debe especificar el nombre del archivo en el formato `dependencies`. Este nombre debe ser el mismo que el nombre registrado en el archivo ELF, es decir, el SONAME. Si la biblioteca proporcionada desde el exterior no tiene un SONAME definido, se debe especificar ese nombre en los parámetros `androidDependenciesWithoutSoname` de la configuración de compilación, para cada ABI. Por ejemplo, se puede especificar `{ "android-arm64-v8a": ["libvendor.so"] }`. Esta especificación puede utilizarse para las bibliotecas dependientes normales. El SDK registra el hash SHA-256 del archivo binario original en el manifiesto de distribución. El generador de APK, por su parte, detiene la construcción del archivo si existe alguna biblioteca con el mismo nombre pero con contenido diferente, y que utiliza la misma ABI. [Manera en que Android Link maneja los nombres SONAME](https://github.com/aosp-mirror/platform_bionic/blob/main/android-changes-for-ndk-developers.md#missing-soname-enforced-for-api-level--23)

## Usar el plugin solo en la aplicación

No es necesario convertir los plugins en paquetes NPM. En el archivo `muon.json` del aplicativo, se debe especificar la ruta relativa a la fuente del código. La CLI y Vite cargan el catálogo de funciones después de compilar la fuente del código. El resultado se almacena en el archivo `.muon/plugins/` del aplicativo.

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [
      {
        "name": "counter",
        "native": { "source": "native/counter/muon-plugin.build.json" },
        "imports": [{ "sources": ["src/**"], "allow": ["muon.counter.*"] }]
      }
    ]
  }
}
```

```typescript
import { increment } from 'muon:counter';
const value = await increment(41);
```

En el archivo `native.source` se especifican las configuraciones de compilación. En el archivo `native.manifest` se indica el nombre del paquete `muon-plugin.json`. En el archivo `native.package` se especifica el nombre del paquete en NPM. Se elige uno de estos tres opciones. El campo `name` debe coincidir con el nombre de registro del producto resultante. El nombre de registro, el nombre del paquete NPM y el nombre del archivo de la biblioteca son valores diferentes.

Cuando se compila el código fuente a través de la aplicación, también se pueden especificar los valores de `native.sysroot` y `native.androidSdkPath`. Si las condiciones de compilación cruzada varían según cada código fuente, es posible que el desarrollador ejecute `build` y que la aplicación utilice ese `native.manifest` como referencia. Los valores de `signature` y `salt` deben establecerse para cada destino específico. Por lo tanto, no se especifican en los campos correspondientes a `native`.

## Compilar con Make, CMake u otro sistema

En Make, se compila el contenido del archivo `sources` dentro del archivo `muon-plugin.build.json`. En `build.args`, se pueden pasar valores como `CPPFLAGS` y `LDLIBS`. La compilación mínima del SDK requiere que cada llamada a la función de compilación se realice nuevamente; por lo tanto, cualquier cambio en las cabeceras o en los parámetros también se refleja en la compilación. Si es necesario realizar compilaciones incrementales por objeto, se deben utilizar archivos como Makefile o CMake para ello. En los caminos establecidos por Make, se pueden utilizar caracteres alfanuméricos y `_ . / + -`. En los caminos que incluyan espacios, se deben utilizar CMake o archivos de compilación propios.

El modelo de CMake se crea de la siguiente manera: se utilizan los valores `find_package(MuonPlugin CONFIG REQUIRED COMPONENTS Cardio)` y `Muon::Cardio`. En la versión C, se utilizan los valores `find_package(MuonPlugin CONFIG REQUIRED)` y `Muon::Plugin`.

```bash
npx muon-plugin init native/counter --name counter --build-system cmake
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

Si se desea conectar el SDK únicamente a los proyectos existentes, se puede obtener la configuración necesaria y luego realizar la compilación. `env --shell` está diseñado para uso con shells POSIX. También se puede utilizar `env` para generar archivos JSON. Si se desea ejecutar directamente el archivo Makefile generado, también es necesario configurar esta entorno.

```bash
eval "$(npx muon-plugin env --target linux-amd64 --shell)"
pkg-config --cflags --libs muon-plugin-cardio
make -C native/counter
cmake -S native/counter -B .build/counter -DMuonPlugin_DIR="$MUON_SDK/cmake" -DMUON_PLUGIN_TARGET=linux-amd64 -DMUON_PLUGIN_OUTPUT_DIRECTORY="$PWD/.build/plugin" -DMUON_PLUGIN_OUTPUT_NAME=counter
```

Cualquier build se puede especificar utilizando `build.system: "custom"` y `commands`. Cada comando se ejecuta sin necesidad de pasar por el shell. Para los parámetros y los caminos de los archivos dependientes, se pueden utilizar los valores `{{source}}`, `{{build}}`, `{{output}}`, `{{sdk}}` y `{{target}}` de funcity. `build.directory` representa el camino relativo desde la configuración de fuente. El producto se coloca en `{{build}}`, y la plataforma completa se exporta a `{{output}}`. Las herramientas adicionales se añaden a los objetos que se van a analizar en `build.tools`.

```json
{
  "build": {
    "system": "custom",
    "tools": ["ninja"],
    "commands": [
      { "command": "cmake", "args": ["-S", "{{source}}", "-B", "{{build}}", "-G", "Ninja", "-DMuonPlugin_DIR={{sdk}}/cmake", "-DMUON_PLUGIN_TARGET={{target}}"] },
      { "command": "cmake", "args": ["--build", "{{build}}"] }
    ]
  }
}
```

En este ejemplo, se asume que el archivo CMakeLists.txt personalizado utiliza las variables de entorno `MUON_OUTPUT` para determinar el destino final del archivo resultante. Los caminos relativos como `./compile` para `commands[].command` y `tools` se determinan basándose en `build.directory`. Incluso en la construcción personalizada, se utilizan las cabeceras y definiciones de compilación del SDK. Finalmente, se realiza la misma verificación del resultado final.

## Código externo y bibliotecas compartidas convencionales

Las fuentes de los proveedores y los submódulos pueden utilizarse de acuerdo con el método de compilación utilizado en ese proyecto. Los códigos de conexión y las configuraciones de compilación relacionadas con muon deben almacenarse en el área de control propia. No se debe escribir el producto de la compilación en fuentes externas o en node_modules. En [ejemplos independientes](../../sdk/examples/README_es.md), la biblioteca C de un directorio separado se incluye mediante el comando `add_subdirectory` de CMake. Luego, esta biblioteca se utiliza en los plugins C.

Si se desean especificar directamente las configuraciones de compilación desde la CLI, utilizando fuentes externas o los directorios node_modules, se debe indicar el destino de salida a través del parámetro `--out`. Cuando se omite algo, el archivo se genera en el directorio `.muon-plugin/`, que se encuentra junto al archivo de configuración. En el archivo `native.source` del aplicativo, es el propio aplicativo el que especifica el destino de salida de los datos generados.

Si se desea mantener las bibliotecas compartidas, se debe especificar los caminos correspondientes para cada biblioteca en `dependencies`. Para las bibliotecas dependientes normales, no es necesario utilizar `muon_init_plugin`. Los archivos que son necesarios únicamente durante el desarrollo, como las bibliotecas de importación de Windows, se deben agrupar en `linkLibraries`.

```json
{
  "dependencies": {
    "linux-amd64": ["{{build}}/libexample.so"],
    "windows-amd64": ["{{build}}/example.dll"],
    "android-arm64-v8a": ["{{build}}/libexample.so"]
  },
  "linkLibraries": { "windows-amd64": ["{{build}}/libexample.dll.a"] }
}
```

En la verificación del resultado, se lee el valor de DT_NEEDED en ELF y el valor de importación de PE. Se verifica también si todos los dependientes necesarios están presentes. Se rechaza la creación de bibliotecas con el mismo nombre, pero con contenido diferente, así como la sustitución de los tramas reservados. En Linux, para las bibliotecas que dependen de otras bibliotecas que se encuentran en el mismo directorio, se utiliza el valor `$ORIGIN` o $RUNPATH para especificar el camino a dicho directorio. Los plantillas de Make y CMake del SDK ya están configuradas. Se trata de una disposición basada en los valores de [Especificaciones del linker dinámico](https://man7.org/linux/man-pages/man8/ld.so.8.html) y [Búsqueda de DLL en Windows](https://learn.microsoft.com/en-us/windows/win32/api/libloaderapi/nf-libloaderapi-loadlibraryexw).

## Distribuir el plugin como paquete npm

Si se escriben los valores de `headers`, `types` y `licenses` en la configuración de compilación de la fuente, estos se incluirán en los archivos `include/`, `types/` y `licenses/`, respectivamente. Los archivos correspondientes se copian directamente en la carpeta donde se encuentran. Se debe evitar que haya nombres de archivos duplicados. Además, los incluye en la cabecera de publicación también deben seguir esta organización. La declaración de tipos y el catálogo de funciones son gestionados por el autor.

```bash
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64 --out packages/counter
npx muon-plugin build native/counter/muon-plugin.build.json --target windows-amd64 --out packages/counter
npx muon-plugin verify packages/counter/muon-plugin.json --target linux-amd64
```

Coloque el archivo package.json en el directorio que se haya creado. Luego, verifique el resultado con `npm pack`. En el directorio `native` se incluirán los archivos .so/.dll y los archivos de dependencia necesarios. No es necesario realizar el proceso de compilación con `postinstall`.

```json
{
  "name": "my-muon-counter",
  "version": "1.0.0",
  "types": "./types/index.d.ts",
  "exports": {
    ".": { "types": "./types/index.d.ts" },
    "./muon-plugin.json": "./muon-plugin.json"
  },
  "files": ["muon-plugin.json", "native", "include", "types", "licenses"]
}
```

```bash
cd packages/counter
npm pack
```

Si su propia implementación ya genera los archivos .so/.dll, puede pasarlos a la API de Node.js, a los parámetros `packagePlugin` o `muon-plugin package <config.json>`. Los ajustes se realizan de la misma manera que en el caso del tipo `PackagePluginOptions`. Se deben especificar `outputDirectory`, `name`, `functions`, `targets` y cualquier otro archivo que se desee publicar. La eliminación de datos binarios y la firma deben completarse antes de la empaquetación. Dado que se genera un hash SHA-256 durante el proceso de empaquetamiento, cualquier proceso posterior de verificación fallará.

## Usar un paquete npm

```bash
npm install my-muon-counter
```

Se cambia el valor de `native` en la configuración de la aplicación a `{ "package": "my-muon-counter" }`. La aplicación selecciona los resultados que se van a compilar, y desde el catálogo de funciones, genera los módulos virtuales de Vite. No es necesario ejecutar archivos DLL de Windows en el ordenador donde se realiza la compilación. Además, durante la ejecución, se compara el resultado obtenido con el catálogo real.

La declaración de tipo es utilizada por el autor para proporcionar las declaraciones necesarias para los módulos virtuales. En la aplicación, esta declaración se conecta de la siguiente manera. El modelo predeterminado del SDK genera la interfaz `counterPlugin`.

```typescript
// src/plugins.d.ts
// Keep this file free of top-level imports so this declares an ambient module.
declare module 'muon:counter' {
  export const increment: import('my-muon-counter').counterPlugin['increment'];
}
```

Incluso si se utiliza la propiedad `native` para referenciar los archivos distribuidos, las permisos de acceso en JavaScript no aumentan. Los valores `mode`, `imports`, `allow`, y la `config` uración específica de cada plugin, son definidos por el propio aplicativo. Por favor, consulte el documento [Cómo utilizar los plugins](muon-plugins.md).
