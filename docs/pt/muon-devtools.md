# muon DevTools

No desktop, siga as etapas abaixo para abrir o muon DevTools, depurar o aplicativo e medir o desempenho como no Chromium ou no Chrome.
Para inspecionar uma WebView de depuração no Android, conecte o dispositivo via ADB e abra `chrome://inspect/` no Chrome. [Depuração remota do WebView](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)

Ao iniciar pelo Vite com `vite dev`, os atalhos `F12` para o muon DevTools e `Ctrl+F12` para reiniciar a aplicação são ativados automaticamente. Por padrão, o muon DevTools não está disponível na versão de distribuição.

Ao adicionar explicitamente as seguintes definições em `muon.json`, é possível que o aplicativo muon, após a construção, também exiba o DevTools.

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

Este é um exemplo de como atribuir a chave `F12` à exibição no DevTools. É possível também especificar outras chaves ou combiná-las, como no caso da chave `shift+f12`.

O DevTools também pode ser utilizado de outras maneiras para exibir o conteúdo.
Ao usar a funcionalidade de depuração remota chamada CDP (Chrome DevTools Protocol), é possível exibir o DevTools de forma remota, utilizando o Chromium ou o Chrome.

No entanto, essa função também está desativada por padrão. Adicionaremos a seguinte definição ao mesmo `muon.json`

```json
{
  "cdp": {
    "enable": true
  },
}
```

Após iniciar o aplicativo muon com essa configuração, você poderá exibir a página `chrome://inspect/` no navegador Chromium ou Chrome.

![chrome://inspect/](../../images/inspect.png)

Aqui, se você clicar no link `inspect` que aparece em “Remote Target”, será possível conectar esse muon ao CDP e exibir o Remote DevTools.

O muon permite que o DevTools seja exibido automaticamente. Portanto, não há necessidade de usar o CDP para fazer a exibição do DevTools remotamente. No entanto, ao usar o CDP, é possível utilizar outros ferramentas de depuração também.

Por exemplo, para iniciar uma sessão de depuração no VS Code, basta adicionar a seguinte definição ao arquivo de configuração do VS Code, que é o arquivo `.vscode/launch.json`.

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

No `port`, é especificado o mesmo valor que o `cdp.port` no `muon.json`. O valor padrão é `9222`.
