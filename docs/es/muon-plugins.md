# Uso de plugins de muon

Si se utilizan fuentes locales o plugins NPM ya compilados, por favor, consulte el campo [Introducción y distribución de plugins externos](muon-plugin-sdk.md). La configuración de permisos mencionada a continuación también se aplica a los plugins externos.

Hasta ahora, hemos explicado el ciclo de desarrollo necesario para crear la aplicación muon. Sin embargo, para que la aplicación funcione como una aplicación nativa, todavía faltan algunas funcionalidades.

Por ejemplo, las operaciones de control detallado del propio cuadro muon, la lectura y escritura de archivos locales, el acceso a la información relacionada con el proceso en sí, así como la iniciación de procesos, no están disponibles en el entorno JavaScript de los navegadores estándar.
muon cuenta con una estructura de plugins extensible, lo que le permite acceder a estas funciones nativas. A esto se le llama “plugin muon”.

> Nota: muon no se refiere al plugin Vite.

Las funciones básicas del plugin muon son proporcionadas por el plugin integrada en muon.
Además, al implementar la API de la extensión muon y cargarla en muon, es posible expandir las funciones de la misma, de la misma manera que ocurre con las extensiones internas.

Android admite los modos simple y validate. Solo se puede llamar a los plugins desde el marco principal del origen de los recursos. Incluye en el APK las bibliotecas de los plugins externos para cada ABI. Los ejemplos siguientes sobre procesos secundarios e instalación de plugins son para escritorio. [Configuraciones de Android y API compatibles](./android.md#configuración-y-api-de-muon)

En los ejemplos siguientes, se utilizal plugin incluida en muon para iniciar subprocesos.

```ts
// Se refiere al lugar donde se genera el “spawn” dentro del espacio de nombres muon.executor
import { spawn } from "muon:executor";

// Se utiliza la función “spawn”
const child = await spawn({
  command: "ps",
  args: ["xw"],
});
const result = await child.wait();
```

“Por supuesto, esto es muy simple. ¡Vamos a intentarlo de inmediato!” Pero, en realidad, esto no funciona así tal como se supone.
La razón es que todas los plugins de tipo muon se controlan mediante un filtro basado en la lista blanca.

## Permisos de acceso a las funciones de los plugins de muon

En primer lugar, en el campo `"plugin"` de `muon.json`, se especifica qué funciones de plug-in pueden ser importadas desde qué JavaScript.
El plugin de muon para Vite lee esta configuración y permite el acceso a los plugins de muon.

```json
{
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["muon.executor.spawn"]
          }
        ],
        "config": {
          "foobar.settings": "John Doe"
        }
      }
    ]
  }
}
```

- `mode` determina el método de acceso a los plugins. Puede omitirse; por defecto, es `"validate"`.
- La versión de escritorio de `pages` es la cadena de URL que permite el acceso a la extensión muon.
  Por defecto, solo se permite el acceso a la página `asset://main/**`. Desde otras páginas, no es posible acceder a la función del plugin muon.
- `name` es el nombre del plugin. Solo se utiliza un `"internal"` especial para los plugins integradas.
  Las demás plugins cargan los archivos de plugins que se encuentran en la carpeta `plugins/` (`*.so` o `*.dll`). Sin embargo, la parte del nombre del archivo, excluyendo el extensión, debe especificarse en `name`.
  `spawn()` es una función que se encuentra en el espacio de nombres `muon.executor`. Se trata de una herramienta integrada en muon.
  Para hacer que esto sea llamable, se debe especificar que `name` contenga `"internal"`, y que `imports[].allow` contenga `"muon.executor.spawn"`.
- `config` Se trata de la cadena de texto key-value que se pasa a esa plugin durante el proceso de inicialización.
  Tanto “key” como “value” deben ser cadenas de texto. No se pueden especificar valores como “object”, “array”, “number”, “boolean” o “null”.
  Si no se especifica, se considerará que la configuración es vacía. El significado de los valores varía según cada plugin.
- En `imports`, solo se permite importar las funciones de los plugins de muon indicadas en `allow` desde archivos de código fuente cuyas rutas coincidan con las de `sources`. La importación se realiza con `import` de TypeScript o JavaScript.
  En `allow`, no solo se pueden especificar caminos de función completos como `muon.executor.spawn`, sino también globos como `muon.executor.*` y `muon.**`.

Luego, se proporciona al compilador de TypeScript la capacidad de referenciar las definiciones de tipos.
En el archivo `tsconfig.json`, en la propiedad `compilerOptions.types`, por favor, agregue explícitamente las definiciones de tipos relacionadas con muon.

```json
{
  "compilerOptions": {
    "types": [
      "vite/client",   // Definición del tipo Vite
      "muon-ui"        // Definición del tipo de los plugins incluidas en muon (para su adición)
    ]
  }
}
```

De esta manera, es posible implementar el código utilizando los plugins incorporadas en muon.

La forma en que se hace referencia al plugin muon utilizando los métodos mencionados anteriormente se denomina `validate` modo.
También existe el modo `simple`.

```json
{
  "plugin": {
    "mode": "simple",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "allow": ["muon.executor.spawn"]
      }
    ]
  }
}
```

En el modo `simple`, se puede acceder al conjunto de funciones del plugin muon, mediante el seguimiento del objeto `window` a través del espacio de nombres.

```javascript
// Se inicia un subproceso en modo simple
var child = await window.muon.executor.spawn({
  command: "ps",
  args: ["xw"],
});
var result = await child.wait();
```

Con este método, no es necesario aplicar el proceso de compilación realizado por el plugin muon Vite.
Abre muon DevTools y pruébalo directamente en la consola.

![muon API](../../images/muon-api.png)

| Modo | Plugin de Vite | Filtro de páginas | Filtro de código de origen | Detalles |
|:----|:----|:----|:----|:----|
| `validate` | Necesario | Sí | Sí | Está establecido de forma predeterminada. Cuando la especificación no se hace, se utiliza este modo. En este modo, se puede filtrar el código que permite importar las funciones del plugin muon, a través de archivos de origen o paquetes NPM que se hayan especificado explícitamente. |
| `simple` | No es necesario | Sí | No | En este modo, los objetos y funciones del espacio de nombres del plugin muon se insertan directamente debajo del objeto `window`. Es un método sencillo. Sin embargo, no es posible realizar filtros basados en la referencia del código, como en el modo `validate`. |

> Se recomienda encarecidamente que en muon se utilice el modo `validate`.
> La razón es que, en el modo `validate`, es posible restringir el acceso a la función de plug-in muon mediante un filtro de lista blanca.
> Por ejemplo, se puede restringir el acceso a las funciones de la plataforma muon únicamente a los archivos `myfoobar.ts` que usted mismo haya creado, y a los paquetes NPM `foobar`. De esta manera, será más difícil que otros códigos JavaScript puedan llamar a las funciones de la plataforma muon.
> Esto permite mejorar la resistencia del NPM a los ataques en la cadena de suministro.

## Leer la configuración de muon.json

Los plugins pueden referenciar desde `muon_plugin_init_context` de `muon_init_plugin()` hasta `plugins[].config` de `muon.json`.
`plugin_name` y `config_entries` son únicamente válidos durante la llamada a `muon_init_plugin()`. Los valores que se utilicen después de la inicialización deben ser copiados por parte de la plataforma de la aplicación.
La tabla de ayuda puede ser referenciada, como de costumbre, desde el valor `context->helpers`. También puede ser almacenada en el lado de la plataforma de plugins.

```cpp
extern "C" const muon_plugin_metadata* muon_init_plugin(
    const muon_plugin_init_context* context) {
  const char* mode = muon_plugin_get_config_value(context, "foobar.mode");
  if (mode != NULL && strcmp(mode, "strict") == 0) {
    /* enable strict behavior */
  }
  return &metadata;
}
```

El término muon simplemente pasa el valor `config` como un array de cadenas de texto. El contenido de esos valores no se interpreta en ningún modo.
En los casos en que se requieran formatos como división por comas, globos, expresiones regulares, etc., estos se definen y implementan como especificaciones de cada plugin.

## Firmas de las funciones de los plugins de muon

Tenga en cuenta que todas las funciones que se publican mediante el plugin muon están definidas como funciones que devuelven el valor `Promise`.
En general, para obtener el resultado de una función asincrónica que devuelve `Promise`, basta con realizar `await`.

La API proporcionada por los plugins incorporados en muon incluye una definición de tipos en TypeScript, tal como se describe en `muon.d.ts`.
Esto se puede hacer desde el momento en que se instala la extensión muon. Por lo tanto, cuando se utiliza TypeScript para escribir código, se pueden aprovechar las ventajas que ofrecen las importaciones de módulos virtuales como `muon:executor`, o bien, se puede realizar una verificación de tipos en la estructura `window.muon`.

![intellisense](../../images/intellisense.png)

> Nota: Todas las funciones de plugins solo serán utilizables aquellas que estén incluidas en la lista blanca indicada en la sección anterior.
> Sin embargo, la definición de tipo de `muon.d.ts` se basa en la suposición de que dichas API realmente existen. Por lo tanto, es importante tener en cuenta que si se omiten los datos necesarios para la lista blanca, podrían producirse errores durante la ejecución del programa.

### Liberar los proxies de las funciones del plugin

Cuando las funciones de la plataforma nativa devuelven un objeto de función, en el lado JavaScript se procede de la siguiente manera
Se toma como `MuonPluginFunctionProxy<TArgs, TResult>`.
Al igual que las funciones de plugins normales, la llamada al proxy siempre devuelve el valor `Promise`.

Después de usar el proxy, por favor, llame a `release()`.

```typescript
// La función nativa del plugin devolvió un objeto de función
const proxy = ...;

try {
  const result = await proxy("value");
  console.log(result);
} finally {
  // Liberar los objetos de funciones que no son necesarios
  proxy.release();
}
```

El proxy implementa `Releaseable`. Además, `release()` y `[Symbol.dispose]()` realizan el mismo proceso de liberación.

Si se llama al proxy después de llamar a `release()`, se devuelve el valor “rejected” `Promise`.
Además, si se pasa un proxy ya liberado como argumento de otra función plugin, se producirá un error de validación en ese argumento.
El GC también ayuda a liberar las tareas de posterior procesamiento que se ejecutan cuando se termina el contexto de ejecución de JavaScript en la página. Pero todo esto es solo un mecanismo de respaldo. No deben confiar en estos mecanismos como alternativa definitiva para liberar los recursos.

Los proxy obtenidos a partir de los valores de retorno nativos de cada función, aunque representen la misma función nativa, no garantizan que sean el mismo objeto JavaScript.

Por otro lado, cuando se pasa desde el renderer a los plugins, como parámetro de la llamada de JavaScript normal, los valores `release()` y `[Symbol.dispose]()` no se añaden a esa llamada.
La función que devuelve `MuonAdhocLibrary.getFunction()` también es diferente de este proxy. La biblioteca en sí se libera mediante `MuonAdhocLibrary.release()`.
