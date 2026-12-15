# Permisos de los recursos locales

En la versión de escritorio, el `asset://` URL Scheme se trata, en la medida en que no existe ningún certificado, como un origen confiable y independiente, al igual que en el caso de `https://`.
Esto puede afectar a CORS y CSRF. Por lo tanto, es necesario tenerlo en cuenta cuando se realiza un diseño estricto.

Por cierto, los recursos locales deben estar ubicados en algún subdirectorio.
Por lo general, los recursos se almacenan en la subcarpeta `main/`, como se indica en el ejemplo `assets/main/`.

El nombre `main` corresponde, al igual que en el caso de `asset://main/`, a la parte del nombre de dominio de la URL. En cambio, cuando se dividen los directorios, como en el caso de `assets/sub/`, es posible que se actúe como diferentes orígenes.
En la versión de escritorio, el nombre `main` no tiene ningún significado especial. En la versión para Android, los recursos se encuentran únicamente en el origen único `https://main.asset.muon.invalid`.

Esta función, junto con los controles de CORS y CSRF mencionados anteriormente, así como `plugin.pages` y `browser.allowUnsafeJavaScriptParentAccess`, permite ajustar en detalle los permisos de acceso a las páginas en muon. A continuación se presenta la definición predeterminada

```json
{
  "plugin": {
    // Por lo general, se utiliza en el modo validate
    "mode": "validate",
    // La función del plugin muon solo puede utilizarse en la página correspondiente al número `asset://main/`
    // Por ejemplo, en la página `asset://sub/`, no es posible acceder al plug-in muon
    "pages": ["asset://main/**"]
  }
}
```
