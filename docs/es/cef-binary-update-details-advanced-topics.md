# Detalles de la actualización de los binarios de CEF

Esta información contiene detalles sobre los procesos de preparación del CEF y del Node.js. Se presenta esta información con el fin de facilitar el análisis en caso de que ocurran problemas.
`muon-launcher.ini` No se pretende que esto se configure manualmente. Por lo tanto, tenga esto en cuenta.

## Política de versiones de CEF

En la sección `versionPolicy` del `[cef]` de `muon-launcher.ini`, se especifican los siguientes valores

| Valor | Comportamiento |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `tested` | Se utiliza el archivo de artefactos CEF incorporado, que fue verificado durante el proceso de compilación de muon-core. Es el valor predeterminado. |
| `same-major-latest` | Se utiliza el último artefacto que tenga el hash de CEF API coincidente, entre aquellos que son candidatos a ser considerados como versiones estables o mínimas de CEF major, al igual que en el caso de `cefReference.version`. Si no se encuentra, entonces es `tested`. |
| `compat-latest` | De entre todos los candidatos de tipo “stable/minimal”, se utiliza el artefacto más reciente cuyo hash de CEF API coincida con el de los demás artefactos. Si no se encuentra ninguno, se utiliza el valor `tested`. |
| `exact` | Se utilizará la versión de CEF que se especifica en `exactVersion`. Es necesario que la versión utilizada sea la misma que la indicada en `tested`. Además, es obligatorio que el hash de la API de CEF sea el mismo en ambas versiones. |

Estas políticas y el valor `exactVersion` son exclusivos de CEF. No afectan la selección de la versión de Node.js.

Si se desea incrustar `muon.json` en el archivo ejecutable `muon embed-config`, para que `launcher.defaultVersionPolicy` funcione también durante la inicio de `muon-launcher`, es necesario especificar no solo `muon-core`, sino también el archivo ejecutable `muon-launcher` al que se va a iniciar.

```bash
muon embed-config \
  --runtime-path ./dist/runtime/linux-amd64 \
  --launcher-path ./myapp \
  --config ./muon.json
```

## Catálogo, selección de versión y caché

El catálogo de CEF se almacena en el archivo `cef-catalog.json`. El índice oficial de las versiones de Node.js, por su parte, se encuentra en el archivo `node-catalog.json`. Ambos archivos se guardan directamente en el directorio de almacenamiento de muon.
El `catalogRefreshIntervalSeconds` de `[runtime]` representa el intervalo de actualización automática del catálogo que se aplica en cada inicio de sesión.
El valor predeterminado es de 7 días (`604800`). Si se especifica `0`, entonces no se realizará una actualización automática según el intervalo establecido.
Si la actualización falla, se puede utilizar el catálogo existente como alternativa.

En CEF, se seleccionan los artefactos de la lista oficial de CEF, de acuerdo con las políticas establecidas.
Cuando se utilizan servicios de Node.js, es necesario elegir aquellos que cumplan con todos los requisitos de la versión oficial para la plataforma en cuestión. En otras palabras, se deben seleccionar aquellos servicios que satisfagan tanto los requisitos de `engines.node` como los de muon. [Lista de las versiones oficiales de Node.js](https://nodejs.org/dist/index.json)
Cualquier servicio que no especifique `engines.node` utilizará la versión LTS más reciente que cumpla con los requisitos. Si no existe ninguna versión LTS que cumpla con los requisitos, la preparación fracasará.
Si algún servicio especifica `engines.node`, se dará prioridad al último lanzamiento de la versión LTS que cumpla con los requisitos. Si no existe ninguna versión LTS que cumpla con los requisitos, se elegirá la versión más reciente de todas las versiones disponibles.

La distribución del dinero en el saldo es la siguiente

```text
<cache>/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── <CEF archive>
    └── node
        └── <version>
            └── <Node.js archive>
```

CEF Archive verifica los datos proporcionados por los catálogos externos de CEF, en cuanto al valor SHA1 y al tamaño del archivo.
El archivo de archivos de Node.js se verifica en cada lanzamiento del producto, utilizando el archivo oficial `SHASUMS256.txt`. En este archivo, se selecciona una sola cadena de caracteres que corresponde al nombre del archivo en cuestión. Luego, esa cadena se verifica mediante el algoritmo SHA-256.
También se utiliza SHA-256 para verificar la integridad de los archivos de assets generados por la herramienta muon, así como para verificar que el lanzador esté en estado de funcionamiento adecuado.

Cuando se necesitan tanto CEF como Node.js, se preparan los catálogos y archivos correspondientes para cada uno de ellos, de forma paralela.
Los puntos en los que se llama a las funciones de callback para mostrar el estado del proceso en paralelo se ordenan en secuencia.
Cuando no se puede utilizar la paralelización, no se realiza ningún proceso en paralelo; en cambio, se procede de forma secuencial.

En las pruebas y operaciones de mirroring, se puede sobreescribir la URL del archivo de catálogo utilizando la variable de entorno `MUON_CEF_CATALOG_URL`. La URL del artefacto se determina basándose en el mismo directorio que la URL del catálogo.
En Node.js, se puede usar `MUON_NODE_DIST_URL` para reemplazar el valor predeterminado, que es `https://nodejs.org/dist`. El archivo `index.json`, así como los archivos `SHASUMS256.txt` de cada versión, se manejan según esta URL.

## Estado del lanzador y solicitudes de actualización

`muon-launcher.ini` se divide en las siguientes 4 secciones

```ini
[runtime]
catalogRefreshIntervalSeconds=604800

[cef]
versionPolicy=tested
lastCatalogUpdateUnix=0

[node]
lastCatalogUpdateUnix=0

[update]
requested=false
requestedAtUnix=0
```

Los valores `lastCatalogUpdateUnix` de `[cef]` y `[node]` se actualizan únicamente cuando los respectivos catálogos son reemplazados por otros.
Cuando se llama a la extensión `triggerUpdate()` del lanzador, el elemento `requested=true` se guarda en el archivo compartido `[update]`. De esta manera, la próxima vez que se inicie el `muon-launcher`, se intentará actualizar el catálogo correspondiente.
En las aplicaciones que no requieren el runtime de Node.js, el catálogo de Node.js no es aplicable.
La solicitud de actualización se regresa a `requested=false` solo si todos los catálogos afectados pueden ser actualizados en el momento de su inicio.
El fallo en la retrocesión a los catálogos existentes no se considera un éxito en la actualización. Por lo tanto, en ese caso, las solicitudes siguen existiendo.

## Transacción de publicación del entorno de ejecución

En la preparación durante la ejecución, es necesario colocar el archivo distribuido en el directorio “dist” y también en el directorio “CEF”. Si es necesario utilizar Node.js, entonces solo se deben colocar los archivos `runtimes/node/LICENSE` y `runtimes/node/bin/node` (en Windows, también `node.exe`).
No se instalarán los archivos de npm, Corepack y otros archivos que se encuentran dentro del archivo de archivos de Node.js.
Durante la construcción de `muon-core`, se utiliza el mismo CEF preparer para desplegar el árbol CEF necesario para la construcción en `core/cef/.cef/`.

En el archivo “runtime-prepared”, se encuentra el valor `.muon-runtime-ready.json`. Este archivo también contiene las huellas digitales SHA-256 correspondientes a los archivos distribuidos por muon, CEF y Node.js.
En los casos en que no es necesario utilizar Node.js, se utilizan elementos de configuración que no se aplican a Node.js, como el “sentinel” compuesto por 64 dígitos de `0`. En la preparación de los materiales de distribución portátiles, se utiliza el mismo “sentinel” para el fingerprint del proveedor de los materiales de distribución, que es muon.
Los valores de fingerprint que coinciden entre sí se reutilizan.

En las etapas normales de desarrollo, cuando se actualiza el contenido del runtime, se escribe todo el contenido del archivo muon, del CEF, de Node.js, del `muon-launcher.ini` y del marcador de preparación en un directorio temporal. Una vez que esa versión está lista, se la publica como runtime. Si el fingerprint coincide con el de la versión existente, se utiliza esa versión. Solo se reemplaza el estado del lanzador de manera atómica.
En la preparación de los materiales de distribución portátiles, es necesario desactivar los marcadores de preparación existentes antes de realizar los cambios. Solo después de que se haya completado con éxito la instalación de CEF y Node.js, así como la guarda del estado del lanzador, se puede publicar el nuevo marcador.
Por lo tanto, el runtime que se encuentra en una etapa de preparación, o aquel que se encuentra en un estado no definido, no se considera como un runtime listo para ser utilizado.
