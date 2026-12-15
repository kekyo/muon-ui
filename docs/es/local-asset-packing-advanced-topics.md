# Empaquetado de recursos locales

En la versión para Android, es necesario especificar la ruta donde se encuentran los recursos, y luego incluirlos en el archivo APK.
En la versión de escritorio, los recursos locales se pueden agrupar en un único `assets.zip`.
Se asegura que los archivos no estén dispersos por todas partes. Además, se pueden comprimir los archivos para reducir el espacio de almacenamiento. Esto también permite verificar si hay algún daño en los archivos.
Por defecto, al generar los paquetes, los recursos locales se incluyen automáticamente en el paquete.

El formato de embalaje es un archivo zip. Se puede utilizar cualquier herramienta de compresión de archivos zip para realizar el proceso de embalaje.
La estructura del archivo en formato ZIP debe seguir exactamente la estructura del directorio `assets/`.
En otras palabras, se coloca de la siguiente manera

```text
assets.zip
├── main/
|   ├── index.html
|   ├── app.js
|   ├── style.css
|   └── images/
|       └── logo.png
└── sub/
    ├── index.html
    └── child.js
```

Luego, se debe especificar ese archivo en `asset.sourcePath`.

```json
{
  "asset": {
    "sourcePath": "./assets.zip"
  }
}
```

Cuando `asset.sourcePath` indica que se trata de un archivo, se considera que muon es un recurso local que está almacenado en ese archivo, y por lo tanto, se puede acceder a él de esa manera.

Además, es posible realizar una verificación completa del archivo de packing.

```json
{
  "asset": {
    "sourcePath": "./assets.zip",
    "signature": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "salt": "0d48cab58f2a45efa1f883c1f0c6f88c"
  }
}
```

- El parámetro opcional `asset.signature` fija el resumen SHA-256 del archivo ZIP. Solo admite una cadena de 64 dígitos hexadecimales.
  Si especificas este valor, debes indicar también `asset.salt` como una secuencia de bytes en hexadecimal con un número par de dígitos.
  muon concatena los bytes del ZIP con los bytes decodificados de la cadena hexadecimal `asset.salt`, en ese orden. Después calcula `SHA-256(zip bytes || decoded salt bytes)` y compara el resultado con el valor indicado.
- Si `muon build` o `muon pack` genera un archivo de archivos de recursos, entonces `salt` y `signature` también se generarán automáticamente y se insertarán en la configuración final.
  Si se utiliza directamente un archivo zip ya comprimido, se pueden especificar estos valores manualmente. Sin embargo, se recomienda utilizar la herramienta muon CLI.
- El descubrimiento de `salt` que se ha publicado constituye una verificación de consistencia, con el fin de detectar cualquier daño en los recursos.
  Un atacante que pueda sustituir tanto los atributos como los valores de configuración, también podrá recalcular los datos de la cadena de bits. Por lo tanto, no se puede garantizar la autenticidad del contenido, ni la capacidad de resistir tales ataques.
  Cuando estos elementos son necesarios, es necesario asegurarlos fuera del entorno de muon, utilizando sistemas de paquetes, código de seguridad adecuado y vías de distribución confiables.

Si `asset.signature` y `asset.salt` no se especifican correctamente, esta verificación fracasará. En ese caso, no será posible iniciar la aplicación muon.
