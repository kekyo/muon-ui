# Compilación de muon-ui desde el código fuente

Se instalan los paquetes que son necesarios.

```bash
apt-get update
apt-get install -y \
  build-essential ca-certificates cmake curl dbus file g++-mingw-w64 \
  git libasound2-dev libdrm-dev libgbm-dev libgtk-3-dev \
  libnss3-dev libxss-dev ninja-build wine xvfb
apt-get install -y \
  nodejs npm
```

- Node.js se ha probado en la versión 24. También se puede instalar desde el archivo [nvm](https://github.com/nvm-sh/nvm).

Para la construcción y pruebas completas del dispositivo muon, que incluye componentes Android, se necesita el JDK 17 a 25, además del Android SDK. Se ha probado con el JDK 25.0.3. Después de realizar el proceso [Preparación de la aplicación para Android](./android.md#requisitos), es necesario agregar el NDK y CMake para poder crear los componentes nativos del dispositivo. Para los usuarios habituales de la aplicación muon, esta adición no es necesaria.

```bash
android --sdk="$ANDROID_HOME" sdk install ndk/29.0.14206865 cmake/4.1.2
```

## Organización del código fuente

Las funciones que se ejecutan en tiempo real se encuentran en `core/`. Las funciones relacionadas con la interfaz CLI y con el programa Vite, así como las funciones relacionadas con la construcción y distribución de aplicaciones, se encuentran en `ui/`. Cada uno de los `common/` corresponde a procesos comunes, mientras que los `cef/` y `android/` corresponden a procesos específicos del backend. Los tests, por su parte, se encuentran en los niveles `common-test/`, `cef-test/` y `android-test/`, que son del mismo nivel que la implementación del software.

En el directorio `builder/`, se encuentran las herramientas de construcción nativas. En el directorio `node/`, se encuentra el código utilizado para ejecutar las aplicaciones Node.js. La fuente del paquete npm `muon-ui`, destinado a los usuarios, se encuentra en la carpeta `ui/`.

## Compilar y probar

```bash
npm install
npm run build
npm run test
```

Se inicia el proceso de depuración utilizando muon.

```bash
npm run dev
```

## Pruebas en dispositivos Android

La prueba completa incluye la creación del archivo APK y las pruebas estáticas. Para las pruebas en el dispositivo, se deben ejecutar los siguientes comandos después de conectar con ADB. El emulador se utiliza para probar la versión API 37, x86_64, con un tamaño de página de 16 KiB. En cuanto al Pixel 6, se utiliza la versión API 37, arm64-v8a, con un tamaño de página de 4 KiB.

```bash
ANDROID_SERIAL=emulator-5556 npm run test:android --workspace muon-android-tester
ANDROID_SERIAL=your-pixel6-serial npm run test:android:pixel6 --workspace muon-android-tester
```

La aplicación independiente que solo usa paquetes npm permite comprobar la CLI pública, la integración con Vite, la firma, el guardado, el reinicio y la conservación de datos tras una actualización. La aplicación de prueba `dev.muon.e2e.publicconsumer` se vuelve a crear en el dispositivo para la verificación.

```bash
npm run build --workspace muon-ui
mkdir -p .run/android-e2e
npm pack --workspace muon-ui --pack-destination .run/android-e2e
ANDROID_SERIAL=your-device-serial node ui/android-test/test-packaged-application.mjs .run/android-e2e/muon-ui-0.0.1.tgz
```

Por favor, utilice el nombre “tgz” que corresponda a la versión real del archivo. Si se utiliza el símbolo `--plugins`, primero genere la versión de prueba utilizando `npm test --workspace muon-android-tester`. El resultado se almacenará en `core/android-test/.build/plugins/<abi>/`. Si se utiliza también `--validate`, se ejecutará también la verificación de permisos en modo validate. En el proceso de CI, se también valida la misma aplicación independiente en un emulador de 16 KiB.

## Pruebas de extremo a extremo de los binarios de Windows

Para realizar pruebas E2E con el binario de Windows, se necesita una máquina con Windows 11 (amd64) y que cuente con un agente remoto como [agent-rover](https://github.com/kekyo/agent-rover/). También se pueden utilizar máquinas virtuales. Es necesario que en la ruta de acceso esté instalado Node.js. Las pruebas se realizan con Node.js 24. Después de la instalación, es necesario reiniciar el agente “agent-rover” y asegurarse de que la ruta de acceso refleje los cambios realizados.

Para la conexión, se utiliza la configuración estándar de “agent-rover” 0.11.0. Siga las instrucciones de [Configuración de conexión en el archivo README oficial](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#接続設定ファイル) y registre la dirección de conexión en el directorio de usuario donde se ejecuta la prueba, en la carpeta `~/.agent-rover`. Si ya se ha realizado el registro, no es necesario copiar el host y el token en las variables de entorno.

Por favor, prepare también el agente para Windows con la versión 0.11.0. En las actualizaciones desde la versión 0.10.0, es necesario cerrar el agente en Windows, reemplazar los archivos distribuidos y luego reiniciar el sistema. Por favor, consulte el documento [instrucciones oficiales de actualización](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#windows-エージェントの更新) para obtener más información.

Ejemplo de un archivo de configuración.

```ini
[win11]
test-agent.example.com=<access-token>
```

Con el comando normal `npm test`, también se realizan pruebas en la pantalla de Windows i686・amd64, así como pruebas en el equipo real. El comando que se utiliza únicamente para realizar pruebas en el equipo real es el siguiente

```bash
npm run test:windows-e2e --workspace muon-core-tester
npm run test:windows-nsis-e2e --workspace muon-ui
```

Por defecto, se utiliza la sección `win11`. Si se desea elegir otra sección, por favor, especifique el comando `MUON_E2E_AGENT_SECTION=vm`, entre otros. La selección de la conexión y los intentos de conexión que se realizan en el momento actual son manejados por el SDK. El SDK prioriza el archivo `.agent-rover` que se encuentra en el directorio de trabajo en tiempo de ejecución. Por lo tanto, si se colocan archivos con el mismo nombre en el espacio de trabajo de npm, es necesario tener cuidado con la prioridad de configuración de dichos archivos.

En casos en los que no exista un archivo de configuración, o cuando el SDK no pueda establecer la conexión, se mostrará una mensaje explicativo y se omitirá la prueba en el dispositivo real. Los errores que ocurran durante el proceso de compilación, transferencia o verificación después de establecer la conexión se considerarán como fallos en la prueba. Durante el proceso de compilación local y al finalizar cada uno de los componentes del software, se libera la conexión con el dispositivo real.

La carpeta de trabajo en el dispositivo real puede modificarse en `MUON_E2E_REMOTE_WORK_DIR`. Si Node.js no está en el PATH del dispositivo, se pueden especificar los archivos de ejecución que se utilizarán para los procesos de prueba en `MUON_E2E_REMOTE_NODE_PATH`. Las pruebas de pantalla identifican automáticamente las rutas de comunicación IPv4 para CDP y HTTP. En redes donde es necesario especificar otro destino para el servidor HTTP, se puede utilizar `MUON_E2E_REMOTE_HTTP_HOST`.

## Creación de paquetes

```bash
# Prerequisities
sudo apt-get install -y podman
sudo podman run --rm --privileged docker.io/multiarch/qemu-user-static --reset -p yes

# Verify QEMU is working:
podman run --rm --platform linux/arm64 docker.io/library/debian:trixie-slim uname -m
# Should output: aarch64
```

Antes de generar el paquete, es necesario preparar las imágenes de contenedor para la construcción. En esta etapa, se realizan las construcciones nativas.
Para poder introducir las dependencias necesarias para la verificación de la plataforma en las imágenes de Podman, según el target correspondiente, se realiza esto cada vez que se genera un paquete.
Se puede reducir el tiempo necesario para instalar los paquetes apt dentro de cada contenedor.

```bash
# Build prerequisite images
./prereq.sh
```

Luego, con el siguiente comando, se compilan todos los binarios para todas las plataformas, y se genera el paquete NPM.

```bash
npm run pack
```

La entrada para generar el paquete es `build_package.sh`. Si desea pasar directamente las opciones de generación, por favor ejecute `build_package.sh`.

- Para poder compilar y probar el código nativo en todas las arquitecturas que son compatibles con él, se necesita mucho tiempo. Puede llevar más de 30 minutos.

### Compilación de referencia para Linux y dependencias

Las distribuciones basadas en Linux se compilan en contenedores de Debian 12, creados por `prereq.sh`. Se utilizan GCC 12 y `scripts/linux-baseline.Containerfile`, que definen el entorno necesario para las bibliotecas compartidas. GTK y GLib se vinculan a los paquetes del sistema del contenedor. En tiempo de ejecución, se utilizan las bibliotecas del sistema del propietario de la distribución. No se realizan ningún proceso adicional para añadir a la distribución las bibliotecas compartidas relacionadas con GTK, los módulos de entrada, los lectores de imágenes y los datos de configuración.

Si se actualizan los CEF o el entorno de referencia, es necesario crear nuevas imágenes y materiales de distribución. Si solo se quiere verificar el amd64, se debe agregar el parámetro `--arch amd64` a ambos comandos.

```bash
bash prereq.sh --force
bash build_package.sh --target dist
```

En el archivo `core/cef/dist-linux-*/linux-dependencies.json` correspondiente a cada objeto, se guardan los datos relacionados con el CEF utilizado durante la compilación, las necesidades de las bibliotecas, el entorno de referencia y las dependencias del archivo deb. El archivo `.json.txt` ubicado en el mismo lugar es la versión legible del mismo. Si durante el proceso de construcción no se logran resolver los símbolos de requerimiento y las bibliotecas necesarias, entonces se presentará un informe de error y se considerará el proceso como un fracaso.

Estas informaciones de dependencia se almacenan en el archivo `ui/dist/runtime/<target>/`. Cuando se empaqueta la aplicación, no es necesario volver a obtener CEF, ya que esta información y los componentes nativos de la aplicación se utilizan para generar las solicitudes necesarias. Incluso si se modifica la política de selección de CEF durante la ejecución, el CEF utilizado para el análisis de la entrada no cambia.

Se pueden verificar los resultados de las pruebas antes de la distribución de NPM, así como la generación de archivos en formato AppImage, deb o tar.gz desde aplicaciones independientes. Después de realizar la compilación de un solo archivo, es necesario agregar `linux-amd64` al final de la orden de compilación.

```bash
npm run verify:package-runtime --workspace muon-ui
mkdir -p .run/linux-package-check
npm pack --workspace muon-ui --ignore-scripts --pack-destination .run/linux-package-check
node ui/cef-test/test-packaged-appimage.mts .run/linux-package-check/muon-ui-0.0.1.tgz linux-amd64 linux-armhf linux-arm64
```

Ajusta el nombre del archivo tgz a la versión real. La prueba instala el paquete npm en un directorio temporal y genera los tres formatos con la CLI pública. Comprueba los archivos incluidos, las licencias, las dependencias y la ausencia de CEF. Al descargar la herramienta para generar AppImage, se verifica su hash y se guarda en caché. La integración continua ejecuta la misma prueba con la compilación de referencia de amd64. Por lo general, el `npm test` también realiza pruebas en las versiones de desarrollo. Por lo tanto, antes de crear el NPM, es necesario completar el proceso de preparación del archivo de distribución.
