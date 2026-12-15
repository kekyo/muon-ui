# Limitaciones

## Rutas largas en Windows

En Windows, `muon.fs` admite rutas locales con la notación habitual que superan el límite tradicional de `MAX_PATH` (260 caracteres, incluido el terminador). No necesitas privilegios de administrador, modificar `LongPathsEnabled` ni reiniciar el equipo. Se aplica el mismo criterio a las descargas, la extracción y las copias de builder. La longitud se mide en unidades de código UTF-16. Por ejemplo, la mayoría de los caracteres japoneses ocupan una unidad y muchos emojis ocupan dos.

En esta respuesta, persisten las siguientes restricciones en cuanto a la disposición de los elementos.

| Elemento | Condiciones de uso |
| --- | --- |
| El tiempo de ejecución, los perfiles y los directorios temporales necesarios para ejecutar CEF. | Por favor, utilice pasajes de nombre corto y sencillo. También es necesario tener espacio suficiente para agregar nombres de archivos internos. El hecho de poder acceder a pasajes de datos largos no garantiza que el CEF pueda iniciarse desde el mismo lugar. |
| `browser.profilePath` | Si el paso después de resolver el problema es de 260 o más, o si comienza con el valor `\\?\`, entonces se rechaza la inicialización. No se realiza ningún cambio automático en la ubicación de almacenamiento. |
| El runtime del launcher, `muon.executor`, `cwd`, el proyecto de servicios de Node.js. | El camino que se utiliza como directorio de trabajo en Windows debe estar compuesto por caracteres de código UTF-16, y debe ser de menos de 260 caracteres. Si se utilizan módulos de una estructura jerárquica más compleja, se leerán los archivos desde la ruta absoluta del proyecto, utilizando caminos relativos. |
| NSIS y los accesos directos | El lugar donde se instalará el programa está limitado por la longitud del nombre del archivo incluido en el paquete. Por favor, consulte el contenido de [Descripción del lugar donde se realizará la instalación](./package-install-location-advanced-topics.md). |
| Inicio automático | El conjunto completo de comandos para registrar las teclas Run, incluyendo los símbolos utilizados, debe tener un tamaño total de 260 caracteres o menos. |

Las condiciones de configuración de CEF están determinadas por los valores [Procesamiento de datos de longitud fija en el lugar de ejecución](https://github.com/chromium/chromium/blob/147.0.7727.138/base/base_paths_win.cc) y [Procesamiento de directorios temporales, etc](https://github.com/chromium/chromium/blob/147.0.7727.138/base/files/file_util_win.cc) que se encuentran en el Chromium de referencia. La relación entre el directorio de trabajo y el inicio de los procesos se describe en [Especificaciones de Windows](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory). Para conocer el límite máximo de inicio automático, consulte [Especificación de la clave de registro Run](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys).

En el sistema de archivos, existen límites tanto en cuanto a la longitud de cada elemento de ruta, como en cuanto al tamaño total de la ruta entera. muon no reduce el nombre del archivo para continuar con el proceso. La notación de longitud extendida que comienza con `\\?\` tiene reglas de análisis diferentes. Por lo tanto, no se debe aplicar de forma uniforme la notación de I/O a los archivos en las configuraciones de CEF, en los shells, en los URI, ni en los parámetros de los procesos externos. [Longitud de los caminos en Windows y reglas de análisis](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

## Wayland y Vulkan

El CEF actual (`147.0.14+g76d2442`) no soporta completamente la utilización de Vulkan en entornos Linux+Wayland. En muchos casos, esta combinación puede causar problemas. Por lo tanto, en muon, cuando el backend de visualización de Linux se determina como Wayland, las funciones relacionadas con Vulkan del CEF se desactivan automáticamente.
Por ejemplo, se trata de casos en los que se detectan los valores `XDG_SESSION_TYPE=wayland`, `WAYLAND_DISPLAY` o `--ozone-platform=wayland`.
Por otro lado, cuando el backend X11 está especificado de forma explícita, como en el caso de `--ozone-platform=x11`, esta inhabilitación no se realiza.

Además, en entornos Wayland en los que no se especifica explícitamente el backend de ANGLE, CEF se ajusta para utilizar el backend OpenGL de ANGLE, a fin de evitar el uso de ANGLE a través de Vulkan.

## Filtrado de importaciones de módulos virtuales

Tenga en cuenta que la función de filtrado de los módulos virtuales del plugin muon no logra eliminar completamente los ataques en la cadena de suministro.
Esto se aplica cuando se generan solicitudes al código muon durante la ejecución. En ese caso, se utiliza el ID de capacidad aleatorio que genera Vite para filtrar las llamadas a las funciones.
Este ID es un valor difícil de deducir. Sin embargo, si el ID se determina mediante el análisis dinámico del archivo cargado, o por medio de código malicioso que se ejecuta en la misma página, entonces es posible que se pueda superar el filtro de seguridad.

Por otro lado, la filtración de las URL de las páginas (en el modo `validate` se realiza de forma automática; en el modo `simple`, la filtración se realiza manualmente) tiene como efecto principal el impedir que el objeto muon sea referenciado directamente desde JavaScript. De este modo, la función de filtración se vuelve muy efectiva.
Por lo tanto, deben tener cuidado de no exponer las funciones de plugins innecesarias.

## Backend de Android WebView

Para conocer cómo crear APK utilizando la CLI y qué entorno se utiliza para su verificación, por favor consulte [Compilar y distribuir aplicaciones para Android](./android.md). En las aplicaciones Android, se puede incluir el componente [Servicio de QuickJS](services.md). FCM no está disponible en este caso.

El backend de Android WebView no intercepta de manera integral las comunicaciones de red que se realizan a través de WebView. En otras palabras, muon no intercepta todas las comunicaciones de red que se realizan a través de WebView. En la versión CEF, los valores `network.allow`, `network.authorizedOrigin`, `network.localAccess` pueden permanecer en el valor común `muon.json`. Sin embargo, en Android, estos valores no se aplican como condiciones para permitir o rechazar la comunicación a través de WebView. En tal caso, se generará una advertencia cuando se configure de forma explícita.

En Android, los valores de `INTERNET` en el archivo Manifest, las permisos de red locales según el dispositivo y el nivel de API, así como la configuración de seguridad de red, actúan como restricciones generales para todas las aplicaciones, más allá de las restricciones impuestas por muon. Las restricciones de las plataformas web como CORS y CSP también se aplican, tal como es habitual. En un entorno donde se le ha asignado el valor `INTERNET`, se asume que es posible comunicarse desde WebView hacia el exterior, incluso sin tener una lista de destinatarios permitidos para los muon.

La conexión RPC con muon solo se acepta desde el mainframe del origen HTTPS en el que se confía. Las conexiones RPC desde otros mainframes externos, iframe externos o iframe dentro del mismo origen se rechazan. Sin embargo, no se garantiza que los iframe dentro del mismo origen puedan acceder a los objetos de la página principal. Tampoco es posible autenticar el JavaScript dentro de la misma página, según el archivo de origen. En el modo simple, se puede utilizar la API pública; en el modo validate, se pueden llamar las funciones disponibles dentro del rango de capacidades válidas obtenidas. Se recomienda utilizar tanto CSP como el manejo de las relaciones de dependencia. [Información de origen de WebMessageListener](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener)

En el modo validate, los parámetros `sources` y `packages` se refieren a la verificación de las importaciones directas por parte de Vite. En el lado nativo, se verifican las ID de capacidades y las funciones permitidas. El parámetro `plugin.pages` se omite; se trata de un array vacío. Los parámetros `asset://main/**` y `https://main.asset.muon.invalid/**` también se manejan de manera similar. Todas las demás condiciones se rechazan durante el proceso de compilación. Un array vacío provoca la detención del proceso de bridging. La regla origin no filtra las URL completas que incluyen caminos, por lo que no se garantiza una compatibilidad completa con las URL de páginas de CEF. [Reglas de inyección de WebViewCompat](https://developer.android.com/reference/androidx/webkit/WebViewCompat)

Los recursos del APK público se encuentran fijados en `https://main.asset.muon.invalid`. Este host es utilizado por muon para el procesamiento local; además, los recursos que no existen en el sistema no se transfieren al red externa. Las modificaciones relacionadas con la utilización de múltiples hosts o hosts específicos no son compatibles con las construcciones públicas. Para obtener información sobre las configuraciones anteriores y los procedimientos de verificación, consulte [Registro de verificación de filtros de red](../../filter-limitation.md).

La versión actual de `muon.fs` para Android solo maneja los caminos del sistema de archivos que el sistema operativo Android permite. La especificación directa de la URI `content://` y `muon.fs.dialogs` no son compatibles. Tampoco se publicarán `muon.launcher` y `muon.executor`. Los plugins nativos externos pueden utilizarse tanto en el modo simple como en el modo validate, siempre y cuando sean incluidos en el archivo APK. No existe ninguna función que permita agregar plugins adicionales fuera del archivo APK después de la instalación. [Configuración de los plugins externas](./android.md#plugins-nativos-precompilados)

## Limitaciones para activar el aislamiento de CEF en Linux

En los distribuidores normales de muon, el sandbox CEF se desactiva por defecto. Si se utiliza el método setuid, es necesario instalar el archivo deb generado con `muon pack --type deb --linux-sandbox=setuid` a través de APT. Este método requiere que el archivo se coloque en el área del sistema, además de que sea necesario utilizar programas auxiliares del sandbox que pertenezcan al usuario root. [Configuración de Linux en el CEF Sandbox](https://chromiumembedded.github.io/cef/sandbox_setup.html#linux)

El formato AppImage y el formato tar.gz no son compatibles con el modo setuid. Además, rechazan las especificaciones mencionadas durante el proceso de empaquetado. El formato AppImage no ofrece la capacidad de obtener permisos de administrador, ni de modificar la configuración del sandbox del host.
