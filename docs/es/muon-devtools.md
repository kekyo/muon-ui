# muon DevTools

En la versión de escritorio, abre muon DevTools como se indica a continuación para depurar la aplicación y medir su rendimiento igual que en Chromium o Chrome.
Para inspeccionar una WebView de depuración en Android, conecta el dispositivo mediante ADB y abre `chrome://inspect/` en Chrome. [Depuración remota de WebView](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)

Si se inicia desde Vite con `vite dev`, los atajos de teclas correspondientes a muon y DevTools en `F12`, así como el atajo de reciclaje en `Ctrl+F12`, se activarán automáticamente. Sin embargo, después de compilar el aplicativo muon, por defecto, no es posible abrir la aplicación muon ni DevTools.

Al agregar explícitamente las siguientes definiciones en `muon.json`, es posible que la aplicación muon se muestre también en DevTools, incluso después de la construcción del proyecto.

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

Este es un ejemplo en el que la tecla `F12` se asigna para ser visible en DevTools. También es posible asignar otras teclas, o combinarlas, como se hace en el caso de `shift+f12`.

DevTools puede ser utilizado de otras maneras también.
Si se utiliza la función de monitoreo remoto llamada CDP (Chrome DevTools Protocol), es posible ejecutar DevTools de forma remota, utilizando Chromium o Chrome.

Sin embargo, esta función también está desactivada por defecto. Se añadirá la siguiente definición en el mismo `muon.json`

```json
{
  "cdp": {
    "enable": true
  },
}
```

Después de iniciar la aplicación muon con esta configuración, se mostrará la página `chrome://inspect/` en el navegador Chromium o Chrome.

![chrome://inspect/](../../images/inspect.png)

Aquí, si haces clic en el enlace `inspect` que corresponde a la instancia de muon mostrada en “Remote Target”, podrás conectar ese muon con CDP y visualizar el “Remote DevTools”.

El muon puede abrir DevTools por sí mismo. Por lo tanto, no es necesario utilizar CDP para abrir DevTools de forma remota. Pero al poder utilizar CDP, también se pueden utilizar otros herramientas de depuración.

Por ejemplo, para poder iniciar una sesión de depuración en VS Code, se puede agregar la siguiente definición al archivo de configuración de VS Code, que se encuentra en el archivo `.vscode/launch.json`.

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "chrome",
      "request": "attach",
      "name": "Attach to muon",
      "port": 9222,
      "webRoot": "${workspaceFolder}"
    }
  ]
}
```

En el parámetro `port`, se debe especificar un valor igual al de `cdp.port` en el archivo `muon.json`. El valor establecido es `9222`.
