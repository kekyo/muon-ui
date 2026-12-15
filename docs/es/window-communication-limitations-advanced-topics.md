# Limitaciones de la comunicación entre ventanas

A continuación, se presentan las configuraciones para la versión de escritorio. En la versión para Android, se puede omitar el valor `browser.allowUnsafeJavaScriptParentAccess` o se puede especificar un array vacío.

`browser.allowUnsafeJavaScriptParentAccess` Se trata de una función que determina si es posible acceder a los objetos de la página madre desde la página hija, cuando se abre una página desde otra página (en una ventana diferente).
Por definición, se trata de una lista vacía. En todas las páginas, no se permite el acceso al objeto de la página principal.

Este filtro se aplica a los URL de las páginas de descendientes que se abren.
Por ejemplo, las páginas secundarias se pueden colocar entre los números `asset://sub/` y `main`. De esta manera, las páginas secundarias quedan separadas de las páginas principales. Se permite la existencia de páginas secundarias de la siguiente manera

```json
{
  "browser": {
    "allowUnsafeJavaScriptParentAccess": [
      "asset://sub/**"  // Se permite el enlace desde la página hija hacia la página madre
    ]
  }
}
```

Página principal (`asset://main/index.html`)

```javascript
// Ejemplo de cómo almacenar en la ventana la información que se consulta en la página secundaria
window.foobarText = "ABC";

// Abrir la página subordinada (`asset://sub/index.html`)
window.open("asset://sub/index.html", "sub-window");
```

Página hija (`asset://sub/index.html`)

```javascript
// Desde la página hija se puede acceder a la información de la página madre
const parentFoobarText = window.opener.foobarText;
```

Al utilizar este método, es posible transferir información de la página principal a las páginas secundarias, independientemente del origen de esa información.
Esta configuración simplemente determina si se permite o no el referente a la página principal por parte de `window.opener`. No se modifican las operaciones que se pueden realizar en la ventana principal, ni el ciclo de vida de las ventanas padre-hija.
Si en la página se especifica `noopener` o `noreferrer`, entonces, incluso si esa página coincide con esta lista de permisos, el enlace `window.opener` se romperá.

Por cierto, esta función funciona en forma de lista blanca, debido a los riesgos que implica.
Existe la posibilidad de que, a través de los objetos de la página principal, se pueda acceder fácilmente a las funciones del plugin muon.

```javascript
// Si en la página principal aparece el plugin muon, entonces…
// Se puede llamar desde la página hija, a través de la página madre (!!)
await window.opener.muon.fs.writeTextFile(
  ".BABEL", "BABELBABELBABEL", "utf8");
```

Por lo tanto, es necesario tener mucho cuidado al utilizar esta función. Básicamente, no se recomienda utilizar esta función en absoluto.

- En el desarrollo de aplicaciones web convencionales, se recomienda no depender de las referencias proporcionadas por `window.opener`, sino utilizar [Almacenamiento local](https://developer.mozilla.org/en/docs/Web/API/Window/localStorage) o los mecanismos de [Funciones de asignación de páginas](https://reactrouter.com/) de los frameworks para la transmisión de información.
- Además, el método de gestión de ventanas, que se denomina “modal dialog”, tampoco es adecuado. La libertad de diseño también es menor en este caso.
  Además de la complejidad en el manejo de los datos, también se requiere mucho esfuerzo para gestionar el historial de URL y evitar las transferencias de páginas anormales. A primera vista, parece ser una solución simple, pero en realidad, esto genera otros problemas adicionales.
- Si es necesario realizar una transición entre pantallas, se puede utilizar, por ejemplo, [Componentes modales](https://mui.com/material-ui/react-modal/) de React MUI. En todo el aplicación, se puede implementar esto mediante [SPA](https://dev.to/seyedahmaddv/how-to-build-a-single-page-application-spa-with-react-285).
