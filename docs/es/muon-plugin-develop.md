# Desarrollo de plugins de muon

La plugin muon está implementada en lenguaje C/C++. Puede utilizarse en sistemas Linux, Windows y Android, utilizando el mismo abierto de C que CEF. Para crear proyectos independientes, para diagnosticar las condiciones necesarias para su ejecución, para elegir entre las herramientas Make y CMake, y para distribuir código a través de NPM, por favor consulte el documento [Guía del SDK](muon-plugin-sdk.md). A continuación, se explicarán las reglas relacionadas con la API nativa y la forma de llamar a dicha API.

## Resumen

Tomando como ejemplo la versión de escritorio (CEF), explicaremos el proceso de inicialización de los plugins y las llamadas a las funciones.

### Inicializar y conectar el plugin

De acuerdo con lo indicado en `muon.json`, se carga la biblioteca so/dll, en la cual está implementada la extensión muon. Además, se inicializa la biblioteca para que pueda ser referenciada desde la aplicación muon.

- Los plugins proporcionan un punto de entrada llamado `muon_init_plugin()`. Cuando la aplicación muon llama a este punto de entrada, se da inicio al proceso de inicialización. Con los datos devueltos, se pueden utilizar funciones JavaScript en el lado de la aplicación muon.
- En ese momento, la extensión muon se carga en el proceso llamado “proceso del navegador” del CEF. El CEF también mantiene procesos de renderización diferentes para cada ventana del navegador. Por lo tanto, el “proceso del navegador” es un proceso de gestión separado de estos procesos de renderización.
  Por lo tanto, el plugin muon no opera directamente sobre cada proceso de renderización.
- Basándonos en los metadatos que devuelve la función del plugin, se realiza el “wireing” para que muon pueda establecer comunicación IPC con el mundo de JavaScript.
  muon prepara las llamadas de JavaScript como mensajes de comunicación entre procesos (IPC) destinados al proceso del navegador. La comunicación es transparente.
- Por último, si es necesario, se puede insertar código JavaScript personalizado desde la plataforma de plugins.
  En los pasos de cableado mencionados anteriormente, existen limitaciones en cuanto a la forma en que se representan los parámetros y los valores devueltos. Por lo tanto, es posible insertar código de conversión de JavaScript, de modo que la definición sea más fácil de manejar desde JavaScript.
  Dado que se trata de una opción, si se puede lograr el funcionamiento utilizando solo las reglas de cableado estándar, entonces no es necesario incluir código JavaScript en el código fuente.

### Llamar a las funciones del plugin desde una aplicación muon

Cuando el código JavaScript de una aplicación muon llama a una función expuesta, la solicitud se envía por IPC desde el proceso de renderizado al del navegador.
IPC funciona como una especie de RPC (Llamada a Funciones Remotas). Por lo tanto, desde el punto de vista de JavaScript, parece que simplemente se está llamando a las funciones de la plataforma.

Las solicitudes que se transfieren al proceso del navegador son llamadas a una función específica de la plataforma (implementada en lenguaje C o C++). De esa manera, tu código nativo puede ejecutarse en ese contexto.
Sin embargo, como las funciones de los plugins siempre devuelven el valor `Promise`, las funciones en el código nativo también deben tener en cuenta el procesamiento asincrónico.

En el caso de implementación en C/C++, no existe una secuencia de acción estándar que pueda reemplazar a `Promise`. Por lo tanto, es necesario definir la sintaxis de la función según las siguientes reglas.
Por ejemplo, supongamos que, desde JavaScript, esta es la función que se utiliza (para fines de explicación, se escribe en TypeScript)

```typescript
// La sintaxis de las funciones que proporciona la extensión
function plugin_add(a: number, b: number) : Promise<number> { ... };
```

El código correspondiente en C(C++) es el siguiente

```cpp
#include "muon_plugin_api.h"

// Código C++ en el lado del plugin
extern "C" void plugin_add(muon_completion_func comp, int32_t a, int32_t b) {
  const auto result = a + b
  // En lugar de devolver un valor de vuelta, se llama a `comp`
  comp(&result, nullptr);
}
```

`comp` Indica una función de continuación de proceso. Al llamarla, se devuelve un valor de retorno.
Esta forma puede parecer extraña a primera vista. Pero lo que realmente tiene su ventaja es que, tanto en los casos en que se devuelve el resultado de inmediato, como en aquellos en los que la devolución del resultado se retrasa, se puede obtener el mismo resultado, utilizando el mismo método.

Cuando el procesamiento de una función lleva mucho tiempo, es necesario tratarlo como un proceso asincrónico. En este caso, se puede guardar el valor de `comp`, y luego, en cualquier momento en que el proceso esté completo, se puede llamar a `comp`. De esta manera, se puede notificar el final del proceso de forma asincrónica.
Se puede considerar que se trata simplemente de una función de llamada que sirve para notificar los resultados obtenidos.

### Herramientas para operaciones asíncronas

De esta manera, todas las funciones de plugins son compatibles con el procesamiento asincrónico.
Por otro lado, todas las funciones de plugins no deben bloquear el procesamiento durante períodos prolongados de tiempo.
Por ejemplo, en la versión de escritorio, al llamar a las funciones de plugins, se utiliza el hilo de CEF para realizar dichas llamadas. Por lo tanto, si se bloquea el proceso de ejecución de estos hilos, esto afectará el funcionamiento de CEF.

CEF es un motor que sirve como base para Chromium. Al utilizarlo, los usuarios finales pueden esperar una experiencia de navegación similar a la de Chromium/Chrome.
Sin embargo, si se bloquean los hilos de ejecución dentro de las funciones de plugin, es posible que esto afecte directamente el funcionamiento de la ventana de navegación del navegador CEF.

Si las operaciones de E/S causan retrasos, será necesario utilizar operaciones de E/S asincrónicas.
Si el proceso de cálculo que depende de la CPU continúa durante mucho tiempo, es necesario utilizar los hilos de trabajo para reducir la carga de procesamiento. Una vez que el proceso de cálculo haya terminado, se llamará a la función `comp`.

Es posible implementar todo esto en lenguaje C. Pero, como en el caso de muon, se utiliza el valor [`cardio`](https://github.com/kekyo/cardio/) internamente. Por lo tanto, en su proyecto de complementos, también puede utilizar el valor `cardio` para simplificar significativamente la implementación.
En `cardio`, se pueden utilizar funciones como `co_await` y `co_return`, las cuales son compatibles con C++20 y posterior. Esto permite implementar código más fácil de leer, al eliminar la necesidad de utilizar llamadas a funciones.
Por supuesto, también se puede utilizar otras bibliotecas que son compatibles con el procesamiento asincrónico.

El ejemplo de implementación del plugin muon se encuentra en la carpeta [`core/common-test/plugins/`](../../core/common-test/plugins). Puede utilizarlo como referencia.
Estas son implementaciones destinadas a los tests relacionados con `muon-core`. Se trata de implementaciones de tamaño reducido, adaptadas a los casos de prueba. Por lo tanto, se puede entender fácilmente cuál es la implementación mínima necesaria.

### Metadatos de la firma

El cableado de las funciones de plugin se realiza utilizando el valor [`tra-ffic`](https://github.com/kekyo/tra-ffic/).
El `tra-ffic` actual solo puede manejar definiciones de tipos limitadas. En particular, solo puede manejar tipos primitivos, tipos de cadena, tipos de función, así como tipos que involucran la nesting de tipos de función.
Estos datos no se proporcionan como “información en tiempo de ejecución”, ni en el código nativo de JavaScript, ni en el código nativo de C/C++.
Por lo tanto, para que el cableado sea exitoso y se pueda lograr el IPC, es necesario que los desarrolladores proporcionen esta información de metadatos desde el lado de los plugins.

A continuación, se presenta un ejemplo de la definición de los metadatos para el valor `plugin_add()` del apartado anterior

```cpp
// Definición de i32_t (int32_t)
static const muon_type_descriptor type_i32 = {
  MUON_TYPE_I32,
  nullptr,
};

// Definición del grupo de parámetros
static const muon_type_descriptor plugin_add_args[] = {
  type_i32,   // El tipo de la parámetro a
  type_i32,   // El tipo de la parámetro b
};

// Definición de un grupo de funciones públicas
static const muon_plugin_function_metadata plugin_function = {
  "plugin_add",  // Nombre de la función
  reinterpret_cast<muon_native_function>(&plugin_add),  // Puntos de entrada de funciones
  {2, plugin_add_args, &type_i32},  // Definición de la sintaxis de la función (número de parámetros, definición de los parámetros, tipo de valor devuelto)
  nullptr
};
```

De esta manera, es necesario definir en el código C/C++ qué tipo de argumentos y valor de retorno tienen las funciones de plugin.
Estas definiciones se establecen como listas de todas las funciones que se encuentran dentro del espacio de nombres. En última instancia, se devuelve un valor que corresponde al elemento `muon_init_plugin()`.

A continuación, se muestra la implementación del valor final `muon_init_plugin()`

```cpp
// Lista de funciones dentro del espacio de nombres de los plugins
static const muon_plugin_function_metadata* const plugin_functions_pointers[] = {
  &plugin_function,
  nullptr
};

// Definición del espacio de nombres de los plugins
static const muon_plugin_namespace plugin_namespace = {
  "foobar.baz",               // Nombre del espacio de nombres
  nullptr,
  plugin_functions_pointers   // El grupo de funciones dentro de este espacio de nombres de plugins
};

// Lista de espacios de nombres (un plug-in puede soportar varios espacios de nombres)
static const muon_plugin_namespace* const plugin_namespaces_pointers[] = {
  &plugin_namespaces,
  nullptr,
};

// Definición de los metadatos de los plug-ins
static const muon_plugin_metadata plugin_metadata = {
  plugin_namespaces_pointers,
};

// Funciones de inicialización
extern "C" const muon_plugin_metadata* muon_init_plugin(
  const muon_plugin_init_context* context) {

  // Se puede acceder a los valores del campo “config” desde el archivo muon.json
  const auto* value = muon_plugin_get_config_value(context, "foobar.startAt");

  // Se devuelven los metadatos
  return &plugin_metadata;
}
```

### Dejar de observar al cerrar la página

Cuando varias páginas monitorean eventos utilizando el mismo plugin, para desactivar el monitoreo de las páginas cerradas, es necesario tener un identificador que relacione las registraciones con las desactivaciones. Si se especifica el número de parámetros de la función que se publica en el espacio de nombres como `MUON_RENDERER_SCOPED_ARGS(n)`, entonces muon pasará el identificador correspondiente al lugar donde se llama a la función.

Por ejemplo, cuando se publica un valor sin parámetros, como `watch()`, la sintaxis correspondiente es `{MUON_RENDERER_SCOPED_ARGS(0), nullptr, &type_void}`. Aquí, `type_void` es el descriptor de tipo de `MUON_TYPE_VOID`. En C++, esto se declara como `void watch(muon_completion_func complete, const char* owner_token)`. En JavaScript, se denomina `await watch()`.

Durante el proceso de registro, copie la cadena de texto `owner_token` y guárdela junto con las notificaciones. Las llamadas desde la misma página utilizan el mismo identificador. En las páginas recuperadas posteriormente, se utiliza un nuevo identificador. Utilice la función registrada en `muon_plugin_metadata`, en `renderer_context_released`, para desactivar las notificaciones que coincidan con el identificador asignado.
