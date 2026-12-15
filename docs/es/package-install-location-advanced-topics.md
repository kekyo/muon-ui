# Rutas de instalación de los paquetes

La ubicación donde se instalan los paquetes deb es `/usr/lib/<packageName>/` y `/usr/bin/<packageName>`.
También se colocan `/usr/share/applications/<desktopId>.desktop` y `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png` como archivos pertenecientes al paquete, con el fin de que puedan ser utilizados en la presentación del paquete.
Al desinstalar el programa, el directorio de estado del usuario no se elimina. Sin embargo, la entrada en el escritorio del sistema y las iconas relacionadas con el programa son eliminadas por parte de dpkg. Por lo tanto, la representación del programa en el escritorio desaparece.

El AppImage se coloca en el lugar que el usuario decida. Durante el inicio del sistema, se preparan los archivos CEF, el Node.js necesario, las iconas, etc., en la ruta `$XDG_STATE_HOME/<appId>/runtime/`. Si no se especifica ninguna ruta, se utiliza la ruta `~/.local/state/<appId>/runtime/`. El lugar de registro en el menú es `$XDG_DATA_HOME/applications/<desktopId>.desktop`. Si no se ha especificado ningún lugar, se utiliza `~/.local/share/applications/<desktopId>.desktop`. El lugar desde donde se inicia el proceso, después de la registración, es el mismo AppImage original. Por lo general, las iconas se refieren al directorio de estados. Cuando las notificaciones están activas, las iconas se registran en el tema correspondiente al usuario.

Si se activa la activación automática a través de la API, se creará un archivo con el nombre `$XDG_CONFIG_HOME/autostart/<appId>.desktop`. Si no se ha especificado ningún nombre, se creará un archivo con el nombre `~/.config/autostart/<appId>.desktop`. Después de mover y cambiar el nombre del archivo AppImage, es necesario iniciarlo directamente una vez más para actualizar la información de registro. La activación automática desactivada y el registro de otros aplicaciones no se modificarán.

Incluso si se elimina el archivo AppImage en sí, los menús, la inicio automático y los datos almacenados seguirán existiendo. Para eliminarlo, primero deben desactivarse las opciones de inicio automático en la aplicación. Si las notificaciones están activas, es necesario realizar el proceso de desactivación de las mismas. Después, se deben eliminar los archivos y directorios relacionados con el estado de la aplicación. Los perfiles y los lugares de almacenamiento que haya especificado la aplicación se seguirán utilizando según esos ajustes.

La ubicación de instalación predeterminada de nsis es `%LOCALAPPDATA%\Programs\<packageName>-<arch>`.
En los campos “Nombre”, “Atalaje del Menú Inicio” y “Entrada para desinstalar”, se debe utilizar el valor `<packageName> (<arch>)`.
Al desinstalarlo, también se elimina el estado de ejecución correspondiente a `%LOCALAPPDATA%\<appId>.<arch>`.
`<arch>` es igual a `amd64` o `i686`.

## Registro de notificaciones al distribuir la aplicación

La API de notificación común puede utilizarse en las aplicaciones compiladas con `notifications.enabled: true`. La visualización de las notificaciones, las operaciones en curso y el inicio de las aplicaciones que ya han terminado su proceso de ejecución requieren condiciones diferentes. Por favor, consulte `getCapabilities()` para obtener información detallada sobre `interaction`, `launch` y `persistence`. [API de notificación](./muon-built-in-plugin-reference.md#api-común-de-notificaciones)

### Windows

Al implementarlo en NSIS, se registran los siguientes datos para los usuarios actuales: el identificador de la aplicación de notificación, el nombre de la aplicación, su icono y el lugar desde donde se inicia la ejecución de la aplicación. La versión 32 bits y la versión 64 bits utilizan identificadores diferentes. En las ejecuciones normales, se pueden utilizar las notificaciones y las operaciones en curso. Sin embargo, no se realiza el registro necesario para iniciar la aplicación desde las notificaciones. Si hay algún registro insuficiente, se puede verlo con el mensaje `launch.state: "unsupported"`.

Si desea actualizar las notificaciones manteniendo su estado activo, asegúrese de utilizar el mismo ID de aplicación y la misma arquitectura. Las notificaciones previas a la actualización, así como los eventos guardados pero no recibidos, se transmitirán al nuevo estado. Si cambia el destino de registro en NSIS, asegúrese de actualizar el registro en el nuevo destino. Los desinstaladores con configuraciones antiguas no eliminarán los registros de notificaciones que pertenecen a las nuevas configuraciones.

En las actualizaciones de NSIS para anular las notificaciones, se eliminan los registros y las configuraciones de las notificaciones de la versión anterior. Los eventos y perfiles que aún no han sido recibidos se mantienen. En el caso de una desinstalación normal, se eliminan las notificaciones asociadas a esa aplicación, y se cancela el registro de inicio. Si no se logra eliminar los registros, se devuelve un error, y se mantiene la aplicación antigua.

### Linux

Para poder iniciar una aplicación que ya ha terminado su funcionamiento a través de las notificaciones, es necesario que la aplicación utilice la API de registro de aplicaciones del host. Esto solo es posible desde la versión `xdg-desktop-portal 1.20` en adelante. En KDE, además, se requiere que la versión utilizada sea `xdg-desktop-portal-kde 6.2.5` o superior. El antiguo Portal se encargaba de mostrar las notificaciones y de gestionar las operaciones que se estaban realizando en ese momento. En el antiguo KDE, no se garantiza que las aplicaciones que ya han terminado de ejecutarse puedan ser iniciadas nuevamente. [API de registro de host en el portal](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.host.portal.Registry.html) [Correcciones en KDE](https://github.com/KDE/xdg-desktop-portal-kde/commit/ddb05b229991e13a8b086bf4c006a2cd2ba55ab0)

`getCapabilities()` Verifica si el registro y el uso de la API del Portal son posibles. Sin embargo, no se puede determinar si las modificaciones realizadas en KDE también son válidas. En KDE, también es necesario verificar las condiciones de versión mencionadas anteriormente. Las notificaciones que se almacenan en el sistema operativo y los eventos no recibidos en muon son cosas diferentes. No se puede garantizar que las notificaciones del sistema operativo permanecerán activas después de reiniciar el servicio de notificaciones. [Especificaciones de Portal Notification](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Notification.html)

| Formato de distribución | El momento adecuado para registrarse y el lugar donde se iniciará el proceso. |
| --- | --- |
| Ejecutar el archivo en formato tar.gz | La instalación se registra por cada usuario, al momento del primer inicio del programa. El lugar donde se ejecuta el programa es el lugar donde se encuentra la instalación. |
| AppImage | En la primera inicio de ejecución de AppImage, se realiza el registro del usuario en particular. El lugar donde se ejecutará AppImage es el mismo que el de AppImage original. |
| deb | Se debe registrar este paquete en el sistema al momento de su implementación. El lugar donde se debe iniciar el proceso es `/usr/lib/<packageName>/<target>/<launcher>`. |

Los lugares de registro por usuario son `$XDG_DATA_HOME` y sus subdirectorios: `applications/<desktopId>.desktop`, `dbus-1/services/<desktopId>.service`, y `icons/hicolor/256x256/apps/<desktopId>.png`. Si se omite la cadena de caracteres `XDG_DATA_HOME`, se utilizará `~/.local/share`. Los archivos correspondientes se almacenan en la carpeta `/usr/share`. El sistema dpkg se encarga de gestionarlos. Solo con la descomposición manual del archivo AppImage en la carpeta AppDir, no se crea ningún registro de inicio de sesión para el archivo AppImage original.

Por favor, mantenga el mismo ID de aplicación y realice las actualizaciones correspondientes. Si se mueve o cambia el lugar donde se instala la aplicación, o si se cambia el nombre del archivo AppImage, asegúrese de iniciar la aplicación directamente desde el nuevo lugar. De esta manera, se actualizará la información de registro. Antes de iniciar la aplicación, todavía se utiliza la información de registro antigua. Por lo tanto, el lugar de inicio de la aplicación no cambiará automáticamente.

### Actualizar y desinstalar en Linux

Después de cerrar la aplicación, se puede ejecutar el siguiente comando desde el archivo de inicio que corresponde a la configuración actual. Por favor, reemplace `./my-app` con el nombre real del archivo de inicio o con la ruta al archivo AppImage.

```bash
# Remove this application's OS notifications.
./my-app --muon-notification-clear-history

# Remove OS notifications and this launcher's user registration.
./my-app --muon-notification-unregister
```

Tanto los eventos como los perfiles que ya han sido guardados pero aún no han sido recibidos, no serán eliminados. Se verificará quién es el propietario de las registraciones, utilizando la ID de la aplicación y la ruta de inicio. Las registraciones que ya se encuentran en otra ubicación no serán desactivadas. Si no se logra eliminar las notificaciones, se devolverá un error, pero las registraciones se mantendrán.

Cuando se eliminan los archivos de distribución o el AppImage, primero es necesario ejecutar `--muon-notification-unregister`. También, si se desea actualizar a una versión que no cuenta con la función de notificación, se debe desactivar la versión antigua y luego reemplazarla por la nueva. Si se mantiene la función de notificación activa durante el proceso de actualización, se debe mantener el registro de las notificaciones existentes.

El sistema de registro de deb es eliminado por dpkg. Antes de desinstalar el paquete o de actualizarlo a una versión sin notificaciones, es necesario ejecutar `--muon-notification-clear-history` como el usuario que publicó las notificaciones en el escritorio. El proceso de eliminación de los paquetes no elimina las notificaciones que se encuentran en las sesiones de escritorio de cada usuario.

## Usar rutas largas en Windows

En el modo `user-state` de Windows, se separa el lugar de distribución del lugar donde se ejecuta el programa. El launcher lee los archivos que forman parte de la distribución, y prepara los archivos necesarios para la ejecución de herramientas como CEF. Todo esto se hace en el archivo `%LOCALAPPDATA%\<appId>.<arch>\runtime\`. También, cuando se utilizan caminos largos para la distribución, se recomienda utilizar caminos cortos y de forma normal en los directorios de ejecución, perfiles y directorios temporales. Si el valor de `LOCALAPPDATA` es muy largo, este método no será suficiente para resolver el problema. La forma `in-place` se ejecuta desde el lugar donde se distribuye el código. Por lo tanto, en ese lugar se aplican las restricciones relacionadas con la ejecución del programa. [Restricciones de configuración como las de CEF](./limitation.md#rutas-largas-en-windows)

En el campo `browser.profilePath`, se puede especificar el lugar donde se guardarán los perfiles cortos. Con esta configuración, la ubicación de runtime no cambiará. La longitud se calcula en unidades de código, utilizando el formato de caracteres UTF-16 de Windows; no se incluyen los caracteres de finalización. Si la cantidad de bytes en el directorio de trabajo de runtime supera los 260, el lanzador devolverá un error antes de poder comenzar con el proceso de preparación. Los cambios en las políticas del sistema operativo no son necesarios para los datos, archivos de configuración, recursos y plugins que maneja muon.

El instalador de NSIS tiene limitaciones en cuanto a la configuración de los directorios donde se puede instalar el software. Estas limitaciones no dependen de las políticas de acceso del sistema operativo. El límite superior para el nombre y la jerarquía de los archivos que se instalan varía. Se verifica que la ruta absoluta de los archivos no exceda los 260 caracteres, y que los directorios creados no excedan los 248 caracteres. También se verifica el lugar donde se guardarán las enlaces cortos, así como el lugar donde se alojará el código runtime dentro del directorio de estado del usuario. Si alguna de estas condiciones no se cumple, la instalación se detiene antes de que se pueda desplegar el software. En el modo de inicio normal, se muestra un error. En el modo de ejecución en silencio, con la opción `/S`, se devuelve el código de finalización `206`. Por favor, seleccione un lugar de instalación y un nombre de aplicación cortos.

En NSIS se ha agregado el elemento `longPathAware` (que sirve para notificar a Windows sobre la manipulación de datos de gran tamaño). Sin embargo, persisten las restricciones relacionadas con la eliminación de archivos y carpetas. No se puede garantizar que NSIS pueda eliminar archivos de cualquier tamaño que hayan sido creados por la aplicación en el directorio de estado posteriormente. Las aplicaciones que almacenan datos de gran tamaño deben eliminar esos datos utilizando el elemento `muon.fs`, y luego desinstalar la aplicación. [Notas relacionadas con los pasos largos de NSIS](https://nsis.sourceforge.io/Docs/Chapter4.html#longpathaware) [Proceso de eliminación de NSIS](https://github.com/kichik/nsis/blob/v309/Source/exehead/util.c#L176)
