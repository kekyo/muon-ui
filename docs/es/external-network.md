# Acceso a redes externas

En la versión de escritorio (Linux y Windows), se restringe la dirección de correo electrónico de las páginas web utilizadas, mediante la creación de una lista blanca.
En la versión para Android, las configuraciones de seguridad de Android y los permisos relacionados con la comunicación a través de WebView se aplican automáticamente. [Limitaciones en Android](./limitation.md#backend-de-android-webview)

`muon.json` Se puede agregar la siguiente lista de permisos, de modo que sea posible acceder a la red externa.

```json
{
  "network": {
    "allow": [
      "asset://main/**"
    ]
  },
}
```

Al agregar una lista de URL en `network.allow`, se podrá acceder a esos URL.
El valor predeterminado cuando se omite algo es `["asset://**", "data:image/**"]`. Esto permite el acceso a todos los recursos locales y a los datos de imágenes incorporadas.
Si se especifica `network.allow`, entonces no se tratará de una adición a la lista predeterminada, sino de una sustitución de la misma.

Por ejemplo, si se establece intencionalmente una lista vacía (`network.allow: []`), todas las accesos a los recursos locales se desactivarán, y no se podrá ver nada.
Sin embargo, si lo probamos en la práctica, veremos que, incluso si iniciamos los servidores Vite y muon con el valor `npm run dev`, el resultado será correcto.
Esto ocurre porque, cuando se hace el paso `npm run dev`, la lista `network.allow` contiene temporalmente el URL del servidor Vite.
Si se ejecuta la construcción sin crear una lista vacía, se generará una aplicación muon inválida. Por lo tanto, tenga cuidado al hacerlo.

- Nota: Los URL de datos internos como `data:...` también son objeto de tratamiento por parte de `network.allow`.
  Solo se permiten los datos de imágenes que coincidan con el valor `data:image/**`. Si, a pesar de establecer explícitamente el valor `network.allow`, todavía es necesario utilizar imágenes en línea, entonces esta opción debe incluirse en la lista de configuraciones.

Si la página que usted está implementando hace referencia a servidores externos, por ejemplo, si los datos de imágenes que se encuentran en la etiqueta `<img>` se refieren únicamente a un servidor externo `https://img.example.com/images/...`, entonces

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ]
  },
}
```

De esa manera, se añaden URLs válidas. De este modo, se puede hacer referencia únicamente a los recursos locales y a los servidores externos.

- No solo las imágenes, sino también todos los accesos a la red (el acceso a los archivos CSS, el uso de etiquetas como `iframe` y `fetch` API, así como el uso de WebSocket, etc.) son objeto de este proceso. Por lo tanto, es necesario agregar todos los URL necesarios.
- En esta URL, se puede utilizar el formato de búsqueda simulado. `*` no supera los límites de `:`, `/`, `?` y `#`. Sin embargo, `**` se aplica a todos los caracteres posteriores.

## Acceso a la red local

El Chromium solicita permiso para acceder a la red local o a la red de loopback, para poder realizar las solicitudes correspondientes.
Añada la dirección URL de destino en `network.allow`. Además, especifique el origen de la solicitud en `network.localAccess`.

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "http://localhost:5171/**"
    ],
    "localAccess": {
      "loopbackOrigins": [
        { "scheme": "asset", "domain": "main" }
      ],
      "localNetworkOrigins": []
    }
  }
}
```

`loopbackOrigins` se refiere a las direcciones localhost o “loopback”. `localNetworkOrigins` en cambio, se refiere a las direcciones de los hosts que se encuentran dentro de la red LAN.
En ambos casos, se debe especificar el origen de la página de forma completamente exacta. No se pueden utilizar tarjetas “wildcard”.
Las solicitudes de permisos que no se hayan especificado serán rechazadas de forma explícita.

`network.localAccess.allowInsecureLocalhost` es una configuración independiente de esas autorizaciones y de `network.allow`.
Solo se modifica la forma en que se manejan las certificaciones HTTPS inválidas de localhost.
