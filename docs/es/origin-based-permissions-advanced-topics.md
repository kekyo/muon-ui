# Permisos de acceso por origen

Para permitir el acceso a los servicios en la nube desde la versión de escritorio, es posible que sea necesario especificar varios patrones de URL en `network.allow`.

Por ejemplo, si `https://auth.example.com/**` representa la página de inicio de sesión de un proveedor de autenticación, y se permite que esta página sea accedida a través de `network.allow`, entonces si la página de inicio de sesión del proveedor de autenticación hace referencia a elementos de origen diferentes a este URL, entonces es necesario incluir esos URL en la lista de acceso. De lo contrario, el acceso fallará. Sin embargo, no es fácil identificar estos URL en el contenido externo.

Para resolver este problema, se puede utilizar una lista de `network.authorizedOrigin`, que indica si se puede confiar en el servidor original especificado.
Solo en los casos en que el servidor especificado sea tratado como el servidor original, se permitirá el acceso a URLs que no estén entre los URL especificados en `network.allow`.

A continuación, se muestra un ejemplo específico

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ],
    // En el caso de que este servidor sea el origen de las informaciones, se permite el acceso a sitios externos desde él
    "authorizedOrigin": [
      { "scheme": "https", "domain": "accounts.google.com" },
      { "scheme": "https", "domain": "login.live.com" },
    ]
  }
}
```

- Se trata, en realidad, de una forma de delegar autoridad. Es importante tener en cuenta que los servidores que se añaden a esta lista deben ser considerados como personas de confianza, sin ninguna condición.
  Por ejemplo, si los recursos de otro servidor al que se hace referencia por el servidor externo especificado en `authorizedOrigin` son hackeados por un tercero malintencionado, es posible que esto tenga efectos negativos.
- También es importante que los filtros implementados por `plugin.pages` y `plugin.mode` estén correctamente configurados.
  Incluso si se permite el acceso a las páginas originales en este lugar, eso solo significa que se permite el acceso a través de la red.
  Si está filtrado en el punto `plugin.pages`, entonces no será posible acceder al conector de plugin muon.
  Además, como `plugin.mode` es en realidad `"validate"`, los plugins no pueden llamar a las funciones de plug-in, incluso en las páginas permitidas. Esto se debe a que el bandler no ha generado ningún archivo de importación de capacidades paral plugin.
  Por definición, `plugin.pages` solo hace referencia a los recursos locales (`asset://main/**`). Por lo tanto, el conector de plugin muon no se expondrá a las páginas proporcionadas por los servidores externos.
