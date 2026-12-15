# Referência de muon.json

Na seção `android`, refira-se ao escopo de aplicação das configurações comuns e à indicação da assinatura, conforme descrito em [Compilar e distribuir aplicativos Android](./android.md). As configurações do CEF são aplicadas na versão de desktop.

`muon.json` Determina o comportamento do muon. Algumas funções só podem ser definidas neste arquivo.
Em particular, a lista de permissões para realizar determinadas ações não pode ser alterada de forma programável.

Os arquivos de configuração são procurados em ordem: `muon.json5`, `muon.jsonc`, `muon.json`.

> Nota: Independentemente do extensão do arquivo, todos eles são interpretados como JSON5.

Quando o plugin muon é iniciado a partir do arquivo de configurações Vite (`vite dev`), se o arquivo de configurações não existir ou não puder ser processado, uma mensagem de alerta será exibida. Nesse caso, as configurações do projeto serão iniciadas com os valores padrão.
`muon run` Nesse caso, se o arquivo de configuração não existir, o programa será iniciado apenas com as configurações de desenvolvimento. No entanto, se os arquivos existentes não puderem ser lidos ou processados, ocorrerá um erro.

Por outro lado, no caso de `muon build`, se não existir um arquivo de configuração, todos os valores serão tratados como padrão. No entanto, se o arquivo existente não puder ser lido ou processado, ocorrerá um erro de construção.
Se não existir o arquivo de configuração especificado em `--config`, também ocorrerá um erro.

A seguir, está um exemplo do `muon.json` na versão de desktop.

```json
{
  "iconPath": "icons/app.png",
  "config": {
    "apiBaseUrl": "https://api.example.com"
  },
  "browser": {
    "userAgent": "MyApp/1.0",
    "initialWindowState": "normal",
    "backgroundColor": "system",
    "titleBarType": "muon",
    "initialTitleBarVisibility": true,
    "keybinds": {
      "devtools": "f12",
      "zoomIn": "ctrl+plus",
      "zoomOut": "ctrl+minus"
    }
  },
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.examples.com/images/**"
    ]
  },
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": [
              "muon.environments.getConfigValues",
              "muon.environments.getCommandLine"
            ]
          },
          {
            "packages": ["@example/trusted-muon-helper"],
            "allow": ["muon.fs.readTextFile"]
          }
        ]
      },
      {
        "name": "foobar",
        "config": {
          "foobar.mode": "strict"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["foobar.native.*"]
          }
        ]
      }
    ]
  },
  "cdp": {
    "enable": true,
    "port": 9222
  }
}
```

## Chaves de nível superior

| Chave | Tipo | Valor padrão | Resumo |
| :--------- | :---------------- | :--------------- | :------------------------------------------------------------------- |
| `iconPath` | `string` | Ícone padrão do muon | É um arquivo PNG que é utilizado como ícone estático. |
| `config` | `readonly object` | `{}` | Trata-se de uma configuração de tipo chave-valor, que pode ser referenciada a partir do código do renderer. Essa configuração é utilizada para as aplicações que podem acessar essa informação. |
| `notifications` | `object` | `{ "enabled": false }` | É uma configuração de notificações local, comum tanto para Android quanto para CEF. |
| `android` | `object` | Nenhum | [Configurações de compilação e exibição do Android](./android.md) Sim. |
| `services` | `object` | `{}` | É uma lista de serviços que são executados de forma independente da tela principal. |

- `iconPath` aceita apenas `.png`. Os caminhos relativos são resolvidos a partir do diretório onde `muon.json` está localizado.
- `iconPath` é a fonte comum para os ícones da barra de títulos durante o arranque, tanto no Windows PE/NSIS quanto no ambiente de trabalho do Linux.
  Internamente, ele será alocado no elemento `asset://main/.muon/app-icon.png"`. Portanto, se houver um mesmo elemento no ativo existente, ocorrerá um erro de compilação.
- Se você deseja ter ícones separados apenas para Windows ou apenas para Linux, então defina `windows.resource.iconPath` e `linux.desktop.iconPath` como override, respectivamente.
- Se, durante a execução, você deseja apenas alterar o ícone da barra de título da janela do navegador, use o `window.muon.browser.setTitleBarIcon()`.

## Chave services

Use o ID do serviço como chave, e especifique os seguintes valores. O ID deve conter no máximo 64 caracteres, sendo que esses caracteres podem ser alfanuméricos, `_`, `.` ou `-`. O caminho para acessar o arquivo de configuração é determinado como um caminho relativo a esse arquivo.

| Chave | Tipo | Valor padrão e condições | Descrição |
| --- | --- | --- | --- |
| `runtime` | `"native" \| "quickjs" \| "node"` | Obrigatório | Modo de execução do serviço. `node` pode ser utilizado na área de trabalho. |
| `artifact` | `string` | Obrigatório para native | Os resultados dos serviços gerados pelo SDK são armazenados em um arquivo com o nome `muon-plugin.json`. |
| `project` | `string` | Obrigatório para Node.js | É um diretório onde existe o serviço `package.json`. O padrão para os caminhos relativos é o `muon.json`. |
| `entry` | `string` | O QuickJS é essencial no uso do Node.js. | É um arquivo JS/TS que define `defineService()` como export default. No Node.js, o caminho relativo para acessar `project` é utilizado. |
| `autostart` | `boolean` | `false` | Configuração de permanência, caso não haja edições feitas pelos usuários. |
| `config` | `object` | `{}` | É o conjunto de caracteres que representa o chave e o valor a serem passados para o serviço. O caractere NUL não deve ser incluído nesse conjunto. |
| `plugins` | `object` | Apenas QuickJS | Para cada nome de plugin nativo, `native`, `allow`, e qualquer `config` desejado. |
| `android` | `object` | Obrigatório para dispositivos Android. | `foregroundServiceType` e `notification`. No campo “specialUse”, também é necessário incluir `specialUseSubtype`. |

Para exemplos de implementação, sobre os usos do Android, notificações, ativação automática, e comunicação com a tela, consulte [guia de serviços](services.md). As permissões para operar o serviço são especificadas separadamente em `plugin`.

## Chave config

`config` Armazena as configurações para a aplicação, na forma de strings de tipo chave-valor. Tanto a chave quanto o valor devem ser strings. O muon não interpreta o significado do conteúdo dessas strings.
O aplicativo muon obtém o objeto com o valor efetivo, que é representado por `muon.environments.getConfigValues()`.

Quando o aplicativo muon é iniciado e várias arquivos de configuração são especificados, os valores correspondentes ao parâmetro `config` de cada arquivo são combinados, seguindo a ordem em que eles foram especificados na linha de comando.
A mesma chave é substituída pelo valor posterior. As chaves que não entram em conflito são adicionadas.
Não existe uma sintaxe que permita a exclusão de um chave. Portanto, não é possível excluir uma chave a partir das configurações anteriores.

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com",
    "environmentName": "production"
  }
}
```

Todos os valores podem ser obtidos a partir do aplicativo muon. Portanto, não armazene informações confidenciais, como senhas ou tokens, no campo `config`.
`plugin.plugins[].config` é outro banco de configurações. Ele é passado apenas durante a inicialização da plataforma nativa correspondente.

## Chave notifications

`notifications` é uma configuração de notificações local comum para Android, Windows e Linux.

| Chave | Tipo | Valor padrão | Uso |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | Incluir a API de notificação e as informações necessárias para a distribuição no processo de construção do aplicativo. |
| `defaultCategory` | `string` | Nenhum | ID a ser usado quando a classificação é omitida no método `post()`. |

```json
{
  "notifications": {
    "enabled": true,
    "defaultCategory": "orders"
  }
}
```

Mesmo após a efetivação, não são solicitadas permissões do sistema operacional. Por favor, especifique também quais funções são permitidas no arquivo `plugin.plugins`. Nos builds inválidos, a API de notificação não é exibida. Portanto, é necessário também remover a importação da função de notificação e as configurações relacionadas a ela.

`defaultCategory` é uma string que não está vazia; possui no máximo 128 unidades de código UTF-16. No Android, é necessário especificar o ID declarado em `android.notifications.channels`. No CEF, ele é tratado como uma classificação de uso arbitrário; portanto, não são necessárias configurações específicas para o Android. Para as configurações relacionadas a ícones pequenos para notificações, canais e configurações de inicialização do sistema, consulte [Guia do Android](./android.md#notificações-locais-e-configurações-do-sistema).

Para a inicialização do aplicativo a partir da notificação, é necessário que o sistema operacional esteja compatível com essa funcionalidade, além de que o aplicativo deve estar registrado no local onde será distribuído. Somente com essas condições é possível garantir que o aplicativo funcione corretamente. `enabled: true` não garante a compatibilidade do aplicativo. [API comum de notificações](./muon-built-in-plugin-reference.md#api-comum-de-notificações) [Registro de notificações na distribuição](./package-install-location-advanced-topics.md#registro-de-notificações-na-distribuição)

## Chave browser

Os valores padrão da tabela referem-se à versão para desktop. A página de início da versão para Android, por padrão, é `https://main.asset.muon.invalid/index.html`. [Configurações do Android](./android.md#configuração-e-api-do-muon)

| Chave | Tipo | Valor padrão | Resumo |
| :------------------------------------ | :---------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------- |
| `startPage` | `string` | `"asset://main/index.html"` | É o URL que é lido pela primeira vez, durante a inicialização do sistema. |
| `userAgent` | `string` | `""` (Funcionamento padrão do CEF) | Especifique a sequência completa do User-Agent que será utilizada no navegador. |
| `profile` | `string` | state profile | É o diretório onde os perfis do Chromium são salvos. |
| `initialWindowState` | `string` | `"normal"` | É a situação da janela no momento da inicialização. |
| `backgroundColor` | `string` | `"system"` | É a cor de fundo do navegador, quando a página ainda não foi carregada ou quando a cor de fundo da página não é especificada. |
| `titleBarType` | `string` | `"muon"` | Geralmente, trata-se da implementação da barra de título na janela do navegador. |
| `contextMenu` | `object` | `{"mode":"standard"}` | É a configuração do menu de contexto nativo na área da página. |
| `initialTitleBarVisibility` | `boolean` | `true` | Trata-se de determinar se o título personalizado muon será exibido ao iniciar o programa. |
| `keybind` | `object` | `{}` | São atalhos de teclado que são atribuídos à operação do navegador. |
| `allowUnsafeJavaScriptParentAccess` | `readonly string[]` | `[]` | É uma lista de URLs que permitem o acesso do JavaScript da página principal para a página onde o pop-up está localizado. |

- `userAgent` é aplicado durante a inicialização e é utilizado tanto na tela principal quanto nos pop-ups.
  Por exemplo, se for especificado `"MyApp/1.0"`, então a leitura da página, o cabeçalho HTTP `User-Agent` de `fetch`, e o valor `navigator.userAgent` do JavaScript, formarão essa cadeia de caracteres.
  Não se trata de adicionar algum texto à string já existente, mas sim de substituir toda a string por outra. Para que as mudanças sejam aplicadas, é necessário reiniciar o aplicativo.
  Quando não foi especificado ou quando o valor é uma string vazia, será utilizado o [Funcionamento padrão do User-Agent da CEF](https://cef-builds.spotifycdn.com/docs/147.0/structcef__settings__t.html).
  Se forem especificados vários arquivos de configuração, o valor indicado pelo `userAgent` será priorizado. Os arquivos omitidos continuarão a ter o valor anterior. Se um arquivo posterior especificar uma string vazia, a sobreposição entre os valores será desativada.
  Cadeias de caracteres que não contêm apenas caracteres normais (incluindo o caractere `null`), ou que contêm os caracteres CR/LF/NUL, causam erros de configuração.
  Este item é destinado à string de caracteres User-Agent. Não se trata de configurações separadas para os “User-Agent Client Hints” (headers do tipo `navigator.userAgentData` ou `Sec-CH-UA`).
- Se o caminho relativo para `profile` for especificado, ele será resolvido como o caminho relativo a partir de `muon.json`.
  Se não for especificado o caminho `profile`, então o caminho `<appId>/profile/` da pasta de estado do usuário será utilizado.
- No `initialWindowState`, podem ser especificados os valores `"normal"`, `"hidden"`, `"minimized"`, `"maximized"`, `"fullscreen"`.
  No entanto, o estado final da exibição pode ser ajustado pelo sistema operacional ou pelo gerenciador de janelas.
- Em `backgroundColor`, pode-se especificar `"system"` ou `"RRGGBB"`/`"#RRGGBB"`, que são representações em formato hexadecimal de RGB.
  Quando é possível obter as configurações de contraste do sistema operacional, `"system"` será exibido como preto ou branco. Caso não seja possível obter essas configurações, serão utilizados os valores padrão do CEF.
- Em `titleBarType`, pode-se especificar `"muon"` ou `"native"`.
  `"muon"` Utiliza-se o tema de barra de título fornecido por libmuon-ui. `"native"` Por outro lado, utiliza-se o design nativo do sistema operacional/gestor de janelas.
  Quando o valor `"native"` é especificado no Linux, no X11, o gerenciamento de janelas é deixado para a personalização do gerenciador de janelas. No entanto, se se determinar que o Wayland ou outros mecanismos de personalização nativos não podem ser utilizados, um log de alerta será exibido e o sistema recorrerá ao valor correspondente a `"muon"`.
  No título de `"muon"`, se for aplicado o atributo CSS `-webkit-app-region: drag` a qualquer elemento dentro da página, é possível arrastar esse elemento para mover a janela para onde quiser.
  Para os elementos que recebem operações normais, como links, botões e campos de entrada, defina o valor `-webkit-app-region: no-drag`.
- No `contextMenu.mode`, é possível especificar os valores `"standard"`, `"disabled"` e `"custom"`.
  `"standard"` Exibe menus como “Copiar/Pular” do padrão CEF, e adiciona os itens personalizados muon que já estão registrados.
  O `"disabled"` não exibe o menu de contexto nativo, incluindo tanto os itens padrão quanto os itens personalizados.
  O item `"custom"` será removido da lista de itens padrão do CEF. Em vez disso, apenas os itens personalizados muon, que já estão registrados, serão exibidos.
- `initialTitleBarVisibility` Determina se, normalmente, o título da janela do navegador será exibido ou não.
  Se você especificar `false`, a barra de título ficará oculta imediatamente após o sistema iniciar.
- A ícone da barra de título ao iniciar o programa é gerada a partir do número `iconPath`, durante a versão distribuída do programa.
  Quando a página especifica um favicon, o muon tenta, em ordem, os URLs dos favicon fornecidos pelo CEF. A primeira imagem que for obtida e convertida será exibida como a imagem no topo da barra de título.
  Quando ocorre uma mudança de página, se o favicon não existir ou se não for possível obter ou converter o conteúdo do favicon, a interface será redirecionada para a ícone inicial que já foi criada, ou para a ícone muon incorporada no sistema.
  A obtenção do URL do favicon está sujeita às mesmas restrições de rede que as solicitações normais de páginas.
  A resposta do favicon deve ter um tamanho de até 1 MiB, independentemente do formato da imagem. O formato PNG deve ter uma largura e altura de, no mínimo, 256 pixels cada, e o número total de pixels não pode exceder 65.536. Quaisquer candidatos que ultrapassem essas limitações não serão utilizados; em vez disso, será escolhido outro candidato ou a ícone inicial.
  Essa restrição aplica-se apenas ao processo de decodificação das imagens relacionadas à barra de título, à aplicação e à tabela. As outras imagens presentes na página, como o `<img>`, são processadas pelo CEF.
  No titlebar do `"muon"`, é possível utilizar formatos de imagem que podem ser exibidos pelo navegador, como SVG. No entanto, no titlebar do `"native"`, apenas imagens no formato PNG são permitidas.
  No Linux, no caso do `"native"`, pode acontecer que as configurações relacionadas à barra de título não sejam refletidas corretamente.
- No `keybind`, é possível definir os seguintes comandos: `devtools`, `reload`, `hardReload`, `fullscreen`, `zoomIn`, `zoomOut`, `resetZoom` e `recycle`.
  Os valores são, como no caso de `"ctrl+shift+i"`, sequências de caracteres em que a chave de modificação e a chave principal são ligadas por um caractere `+`.
  Para as chaves de modificação, podem ser utilizadas os valores `shift`, `ctrl`/`control`, `alt`, `meta`/`cmd`/`command`/`super`.
  As chaves podem ser utilizadas para os valores entre `f1` e `f24`, `a` e `z`, `0` e `9`, `plus`, `equal`, `minus`, `backspace`, `tab`, `enter`/`return`, `escape`/`esc`, `space`, `insert`, `delete`/`del`, `home`, `end`, `pageup`, `pagedown`, `left`, `right`, `up`, `down`.
  Uma string vazia, uma indicação apenas de chaves de modificação, ou a repetição de um mesmo atalho, resultam em erros de configuração.
- `allowUnsafeJavaScriptParentAccess` É uma configuração que reduz a segurança do sistema. Geralmente, não é necessário especificar esse item.
  Quando não é especificado um array, ou quando o array é vazio, o acesso JavaScript da página pop-up à página principal não é permitido.
  Neste caso, o popup é aberto como uma janela independente, correspondente a `noopener`. Além disso, `window.open()` retorna `null`.
  Se no lado da página for especificado `noopener` ou `noreferrer`, independentemente do conteúdo da lista de permissões, `window.opener` continuará sendo `null`.

## Chave linux

`linux.desktop` são os metadados relacionados ao ambiente de trabalho Linux, destinados à versão distribuída do software.
Essa configuração é utilizada apenas durante as construções de `muon build` e `muon pack`. Ela não é incluída nas configurações de execução que são inseridas em `muon-core` ou no launcher.

```json
{
  "linux": {
    "desktop": {
      "desktopId": "com.example.my-app",
      "name": "My App",
      "comment": "Example app",
      "iconPath": "icons/app.png",
      "categories": ["Utility"],
      "startupNotify": true
    }
  }
}
```

| Chave | Tipo | Valor padrão | Resumo |
| :------------------------ | :--------- | :------------------------- | :------------------------------------------------------------------------- |
| `desktop.desktopId` | `string` | Gerado a partir de `appId` | `.desktop` Nome do arquivo, `StartupWMClass`, ID da aplicação Wayland, e WM_CLASS do X11. |
| `desktop.name` | `string` | `package.json` Nome | É o nome do aplicativo que é exibido no lançador. |
| `desktop.comment` | `string` | `package.json.description` | É a entrada do tipo “desktop entry” com o número `Comment`. |
| `desktop.iconPath` | `string` | `iconPath` ou a ícone padrão de muon. | É um override de ícone PNG que é utilizado apenas no target Linux. |
| `desktop.categories` | `string[]` | `["Utility"]` | É uma categoria do menu de desktop. |
| `desktop.startupNotify` | `boolean` | `true` | É a entrada do tipo “desktop entry” com o número `StartupNotify`. |

- `desktop.iconPath` aceita apenas `.png`. O arquivo PNG inserido será normalizado durante o processo de compilação. Ele será armazenado no diretório de distribuição do Linux, no formato `muon-desktop-icon.png`.
- Se o `desktopId` for omitido, será utilizado o `appId` como ID de aplicação do D-Bus. Por outro lado, o ID estável é gerado a partir da hash de `appId`. Se a notificação for ativada e o `desktopId` for necessário, será necessário um valor válido como ID de aplicação do D-Bus.
- Quando o programa é iniciado a partir de um arquivo portátil (.tar.gz), o arquivo `muon-launcher` prepara o CEF para ser exibido no diretório `<packageName>/<target>`. Além disso, o perfil do CEF é armazenado no diretório `profile/`, e o arquivo `~/.local/share/applications/<desktopId>.desktop` é criado ou atualizado.
  Os valores `Exec` e `TryExec` desta entrada de desktop referem-se ao caminho absoluto para onde a aplicação será instalada. O valor `Icon` representa, normalmente, o caminho absoluto para onde a imagem será instalada. Se a notificação for ativada, a imagem será registrada no tema de ícones do usuário, e o valor `desktopId` será utilizado nesse caso.
- Se o sistema reiniciar no mesmo local de destino, o CEF preparado anteriormente será reutilizado. Se o sistema for iniciado a partir de um arquivo de distribuição que foi descompactado em um diretório diferente, então as preparações necessárias para o CEF e a atualização da entrada no desktop serão realizadas para cada local de destino.
- O AppImage prepara o ambiente de execução para a diretório de estado do usuário. Para menus e arranques automáticos eficazes, o AppImage original é registrado. A localização do arquivo pode ser atualizada durante a movimentação ou renomeação do diretório. Consulte o documento [Criação e execução](./muon-cli-advanced-topics.md#criar-e-executar-uma-appimage) para mais detalhes.
- `muon pack --type deb` gera `/usr/share/applications/<desktopId>.desktop` e `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png`.
  No runtime instalado via deb, o arquivo `muon-install.json` está presente. Além disso, o arquivo `muon-launcher` não cria um novo entrada de desktop no diretório home do usuário.
  A atualização é realizada apenas nos casos em que existem entradas do tipo “muon-managed user desktop”. Quando a notificação é inválida, o comando `/usr/bin/<packageName>` é executado. Quando a notificação é válida, o comando `/usr/lib/<packageName>/<target>/<launcher>` é executado. Quando a notificação é efetiva, também é feita a registração do processo de inicialização do D-Bus. [Registro de notificações na distribuição](./package-install-location-advanced-topics.md#registro-de-notificações-na-distribuição)
- O caminho relativo é determinado a partir do diretório do arquivo que contém as definições dos valores.
  A opção CLI/Vite refere-se à raiz do projeto. `muon.json` representa o diretório onde se encontram os arquivos de configuração do projeto.
- A ordem de resolução dos ícones no Linux é: CLI/Vite option `linuxDesktop.iconPath` ou `--linux-icon`; `muon.json` `linux.desktop.iconPath`; unificação de `iconPath`; `project.json.iconPath`; e o ícone padrão do muon.
- A ordem de resolução dos metadados do ambiente de trabalho Linux é, por campo, conforme indicado na opção CLI/Vite, `muon.json`, `linux.desktop`, `package.json`, e também de acordo com os valores padrão.

## Chave windows

`windows.resource` são metadados de recursos para o Windows PE/NSIS, utilizados nas versões distribuídas do sistema.
Essa configuração é utilizada apenas durante as construções de `muon build` e `muon pack`. Ela não é incluída nas configurações de execução que são inseridas no `muon-core` ou no lançador.
`windows.codeSigning` Também é utilizado apenas durante o processo de construção do programa. Não é incorporado nas configurações executivas.

```json
{
  "windows": {
    "resource": {
      "iconPath": "icons/app.png",
      "productName": "My App",
      "fileDescription": "My App",
      "companyName": "Example Inc.",
      "version": "1.2.3",
      "copyright": "Copyright Example Inc."
    },
    "codeSigning": {
      "command": "signtool",
      "args": ["sign", "/fd", "SHA256", "{path}"],
      "targets": ["runtime", "launcher", "nsisInstaller", "nsisUninstaller"]
    }
  }
}
```

| Chave | Tipo | Valor padrão | Resumo |
| :--------------------- | :------- | :------------------------- | :----------------------------------------------------------------------- |
| `resource.iconPath` | `string` | `iconPath` ou a ícone padrão de muon. | É um override de ícones PNG que é utilizado apenas no Windows Target. |
| `resource.productName` | `string` | `package.json` Nome | É a versão do Windows do recurso `ProductName`. |
| `resource.fileDescription` | `string` | `package.json.description` | É a versão do Windows do recurso `FileDescription`. |
| `resource.companyName` | `string` | `package.json.author` | É a versão do Windows do recurso `CompanyName`. |
| `resource.version` | `string` | `package.json.version` | É `FileVersion`/`ProductVersion`. O valor fixo é normalizado em 4 elementos. |
| `resource.copyright` | `string` | `package.json.copyright` | É a versão do Windows do recurso `LegalCopyright`. |
| `resource.language` | `number` | `1033` | É o ID da linguagem relacionado à versão do recurso “version resource” e ao recurso “icon resource”. |
| `resource.codePage` | `number` | `1200` | É a página de código da versão do recurso. |
| `codeSigning.command` | `string` | Nenhum | É um comando externo de assinatura, que é executado para cada arquivo que deseja ser assinado. |
| `codeSigning.args` | `string[]` | Nenhum | São os argumentos do comando de assinatura. `{path}` é um argumento obrigatório. |
| `codeSigning.targets` | `string[]` | Todos os signatários | Podem ser selecionados os valores de `runtime`, `launcher`, `nsisInstaller`, `nsisUninstaller`. |

- `resource.iconPath` aceita apenas `.png`. O muon gera automaticamente os arquivos `.ico` necessários para que o Windows PE/NSIS possa funcionar corretamente durante o processo de compilação.
- O caminho relativo é determinado a partir do diretório do arquivo que contém as definições dos valores.
  A opção CLI/Vite refere-se à raiz do projeto. `muon.json` representa o diretório onde se encontram os arquivos de configuração, e `project.json` representa a raiz do projeto.
- A ordem de resolução dos ícones do Windows é: CLI/Vite option `windowsResource.iconPath` ou `--windows-icon`; `muon.json` `windows.resource.iconPath`; unificado `iconPath`; `project.json.iconPath`; ícone padrão do muon.
- A ordem de resolução dos metadados de recursos do Windows é, por campo, de acordo com as opções da CLI/Vite, `muon.json`, `windows.resource`, `project.json`, `package.json`, ou os valores padrão.
  No entanto, se `muon pack` for especificado como `--package-version`, então em `resource.version`, o valor de `--package-version` será utilizado no lugar de `package.json.version`.
  A versão explícita do recurso do Windows, definida por `--windows-version`, `muon.json` e `project.json`, continua a ter prioridade sobre `--package-version`.
- A ordem de resolução do problema relacionado ao Windows CodeSniper é: CLI/API option, o plugin Vite, `build.windowsCodeSigning`, `muon.json` e `windows.codeSigning`.
  `command` não refere-se ao processamento de assinaturas realizado pelo muon. Em vez disso, refere-se aos `signtool` e aos scripts de wrapper utilizados para a assinatura, que são fornecidos pelo CI ou pelo ambiente de desenvolvimento.
  O `{path}` de `args` representa o caminho do arquivo a ser assinado. O `{target}` refere-se a um “target” do tipo muon, como `windows-amd64`. Já o `{kind}` é substituído pelo tipo de arquivo a ser assinado.
- Quando `version` é igual a `1.2.3`, o valor fixo de PE e os parâmetros `VIProductVersion` / `VIFileVersion` do NSIS tornam-se `1.2.3.0`.
  Na versão em texto, os caracteres `FileVersion` / `ProductVersion` contêm o valor original `1.2.3`.
- {Os caracteres `muon build` são atualizados diretamente nos arquivos PE, após a inserção das configurações no lançador. Essa atualização é feita pelo caractere `muon-builder resource`.}
  A assinatura do CodeSining será executada após a atualização deste PE, em relação aos valores `runtime` e `launcher`.
- `muon pack --type nsis` produz `Icon`, `UninstallIcon`, `VIProductVersion`, `VIFileVersion`, `VIAddVersionKey` a partir dos mesmos metadados já resolvidos, para o script NSIS.
  Para que as informações sobre o “setup” e o `Uninstall.exe` sejam consistentes, o NSIS é utilizado como diretiva, e não como um complemento após a construção do PE.
  A cópia do código de `nsisInstaller` e `nsisUninstaller` também é executada por meio dos parâmetros `!finalize` / `!uninstfinalize` do NSIS.
  As chaves de registro relacionadas ao arquivo `Name` / `DisplayName` / installer path / uninstall no NSIS são excluídas de acordo com a arquitetura do Windows. No entanto, os metadados dos recursos do Windows, como `ProductName`, bem como os nomes dos arquivos resultantes, mantêm as mesmas regras de metadados.

## Chave asset

A seguir, estão as configurações de ativos no modo de área de trabalho. No modo Android, é necessário especificar o diretório onde os ativos serão armazenados. Durante o processo de compilação, os ativos são incluídos no arquivo APK.

| Chave | Tipo | Valor padrão | Resumo |
| :---------- | :------- | :------- | :------------------------------------------------------------------- |
| `sourcePath` | `string` | `assets` | `asset://` É um diretório de assets ou um arquivo ZIP que deve ser publicado como URL. |

- Se `sourcePath` for omitido, o arquivo `assets`, que se encontra no mesmo diretório que o arquivo de execução, será utilizado.
  O caminho relativo é resolvido como sendo o caminho relativo a `muon.json`.
  Se for especificado um diretório, o conteúdo desse diretório será referenciado como `asset://main/...`. Se for especificado um arquivo ZIP, o conteúdo do arquivo ZIP será referenciado da mesma forma.

> Nota: Os valores `signature` e `salt` que não estão listados aqui são, na verdade, valores que são calculados e inseridos automaticamente no momento da execução de `muon build` ou `muon pack`.
> A explicação será omitida.

## Chave network

As configurações a seguir são aplicadas à comunicação da página web no modo de área de trabalho. Se essas configurações forem especificadas para o Android, serão exibidas alertas durante o processo de compilação. A comunicação com o WebView será controlada pelas permissões do Android e pelas configurações de segurança de rede. [Limitações no Android](./limitation.md#backend-do-android-webview)

| Chave | Tipo | Valor padrão | Resumo |
| :----------------- | :----------------- | :-------------- | :----------------------------------------------------------------------------------- |
| `allow` | `readonly string[]` | `["asset://**", "data:image/**"]` | É uma lista de padrões de URLs que permitem a leitura dos conteúdos. |
| `authorizedOrigin` | `readonly object[]` | `[]` | Permite que as solicitações provenientes do origem especificado tenham acesso adicional à rede. |
| `localAccess.allowInsecureLocalhost` | `boolean` | `false` | Erros relacionados a certificados HTTPS inválidos em localhost são ignorados. |
| `localAccess.loopbackOrigins` | `readonly object[]` | `[]` | É o origem que concede acesso à rede loopback. |
| `localAccess.localNetworkOrigins` | `readonly object[]` | `[]` | É o origem que concede acesso à rede local. |

- `allow` é uma lista de permissões.
  Ao especificar um array vazio, todas as acessões à rede, incluindo os ativos locais, não serão permitidas.
  O URL do protocolo `data:` também faz parte dessa lista. Nos valores padrão, o `data:image/**` é utilizado para permitir o acesso aos dados das imagens. No entanto, a lista explícita de `allow` substitui os valores padrão. Portanto, se ainda for necessário, inclua esse padrão na lista de permissões.
  `data:**` inclui também `data:text/html,...`. Portanto, se um HTML gerado a partir de uma entrada não confiável for carregado, isso pode levar ao executamento de qualquer código HTML ou JavaScript, à falsificação da interface do usuário e ao acesso a redes autorizadas.
  Nos padrões de URL, é possível usar `*` e `**`.
  O `*` não ultrapassa os caracteres `:`, `/`, `?` e `#`. Já o `**` corresponde a todos os caracteres subsequentes.
  As letras maiúsculas e minúsculas dos padrões são distinguidas.
- Em cada elemento de `authorizedOrigin`, é necessário especificar `scheme` e `domain`. O `port` deve ser especificado apenas quando necessário.
  - `scheme` e `domain` são normalizados para serem escritos em letras minúsculas.
  - No `domain`, não podem ser incluídos os valores `:`, `/`, `?`, `#`, `*`.
  - Quando se especifica `port`, é necessário que esse valor seja um número inteiro, entre `1` e `65535`.
  - Essa configuração funciona de maneira semelhante à delegação de permissões. Portanto, certifique-se de especificar apenas origens confiáveis, como provedores de autenticação confiáveis.
- Os elementos `localAccess.loopbackOrigins` e `localAccess.localNetworkOrigins` também seguem a mesma forma `scheme`, `domain`, `port`. Ou seja, eles são exatamente iguais entre si.
  Como o CEF controla apenas as permissões de acesso à rede local que são solicitadas pela página, é necessário permitir o acesso ao URL real, que é `allow`.
  O acesso à rede local, oferecido pela antiga CEF, só é permitido quando o mesmo origem está presente em ambas as listas.
- `localAccess.allowInsecureLocalhost` Ativa a eliminação de erros relacionados às certificações de localhost do navegador Chromium.
  Não são concedidas permissões de destino, nem acesso à rede local, por meio do recurso `allow`.
  Exceto quando for necessário conectar-se ao endpoint HTTPS de localhost utilizando um certificado de desenvolvimento inválido, é recomendado que o certificado permaneça inválido.
  Assim como nos outros ajustes de escalar, os valores da configuração carregados posteriormente substituem os valores anteriores. Se todos os ajustes de configuração forem omitidos, o valor efetivo será `false`.
  `muon build` serve para preencher os valores de `muon.json`. Portanto, esse comportamento também é aplicado às versões destinadas à distribuição.

## Chave plugin

Os valores padrão da tabela referem-se à versão para desktop. Na versão para Android, os plugins externos são incluídos no arquivo APK. Além disso, as permissões permitidas por `pages` são limitadas ao mainframe que contém os recursos originais. [Configurações de plugins do Android](./android.md#importações-no-modo-validate)

| Chave | Tipo | Valor padrão | Resumo |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `path` | `string` | `"./plugins"` | É o diretório onde são procurados os arquivos de plugins externos. |
| `mode` | `"validate" \| "simple"` | `"validate"` | É o espaço de nomes dos plugins e o modo de exibição das funções. |
| `pages` | `readonly string[]` | `["asset://main/**"]` | É uma lista de URLs que permitem acesso ao espaço de nomes de plugins e às funções disponíveis na página. |
| `plugins` | `readonly object[]` | `[]` | É a lista dos plugins que devem ser ativados. |
| `plugins[].name` | `string` | Nenhum | É o nome do plugin que será ativado. |
| `plugins[].config` | `readonly object` | `{}` | É a string key-value que é passada durante a inicialização do plugin. |
| `plugins[name="internal"].config["fs.readFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readFile` É possível especificar o limite máximo de leitura por vez, em unidades de bytes. |
| `plugins[name="internal"].config["fs.readTextFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readTextFile` Especifica o limite máximo de bytes raw que podem ser lidos por vez. |
| `plugins[].allow` | `readonly string[]` | Nenhum | É a lista de permissões para as rotas de funções que são publicadas no modo `simple`. |
| `plugins[].imports` | `readonly object[]` | Nenhum | É a lista de permissões para cada elemento de importação utilizado no modo `validate`. |
| `plugins[].imports[].sources` | `readonly string[]` | Nenhum | É o caminho relativo de importação a partir do caminho do projeto. |
| `plugins[].imports[].packages` | `readonly string[]` | Nenhum | É uma lista de nomes de pacotes NPM aos quais o importador pertence. |
| `plugins[].imports[].allow` | `readonly string[]` | Nenhum | É o caminho das funções de plug-in que são permitidos de acordo com essa regra de importação. |

- Se o caminho relativo para `path` for especificado, ele será resolvido como o caminho relativo a partir de `muon.json`.
- Quando `mode` é especificado como `"validate"`, as funções de plug-in só podem ser chamadas a partir de importações de módulos virtuais com capacidades, como as criadas pelo Vite.
  No `"simple"`, como de costume, o objeto `window.muon` e o objeto do espaço de nomes subjacente são exibidos na página.
- `pages` Ele controla apenas se o plug-in API será inserido na página ou não.
  `"validate"` Nesse caso, trata-se de um bridge não enumerativo, utilizado para chamar funções de capacidade. `"simple"` Já no caso de `window.muon`, essa camada é o objeto que será injetado.
  Para que a versão de desktop possa ler páginas e recursos subordinados, é necessário conceder permissões separadamente, através do parâmetro `network.allow`.
- Na versão de desktop, se o caractere `plugins` for omitido, as funções plug-in não serão disponibilizadas. Na versão para Android, no modo `simple`, se esse caractere for omitido, as funções internas correspondentes também não serão disponibilizadas. Se um array vazio for especificado, as funções internas também não serão disponibilizadas.
  Para ativar os plugins internos, especifique `"internal"` como valor para `name`.
  Para ativar plugins externos, especifique o nome do arquivo, excluindo o extensão, em `name`.
  Por exemplo, quando se utiliza `muon_fs_dialogs_gtk3.so`, então `name` corresponde a `"muon_fs_dialogs_gtk3"`.
  `"internal"` é o nome do reserva. Não pode ser utilizado como nome de um plugin externo.
  Não é possível especificar o mesmo valor `name` mais de uma vez.
- `plugins[].config` é o banco de dados que é passado para a plataforma durante a inicialização.
  Quando não é especificado, ou quando o valor for `{}`, a configuração é considerada vazia.
  O “key” não pode ser uma string vazia. Além disso, tanto o “key” quanto o “value” não podem conter o caractere NUL.
  O que pode ser especificado como “value” é apenas uma cadeia de caracteres. Cadeias de caracteres que contenham espaços em branco ou linhas novas também podem ser especificadas. No entanto, valores como “object”, “array”, “number”, “boolean” ou “null” causarão um erro na configuração.
  A interpretação dos valores contidos em várias linhas, bem como das delimitações de regras globais/regular, é de responsabilidade de cada plugin.
- As plug-ins internos `fs.readFile.maxBytes` e `fs.readTextFile.maxBytes` definem, respectivamente, o limite de bytes brutos que podem ser lidos por vez. Ou seja, `muon.fs.readFile` e `muon.fs.readTextFile` determinam o número máximo de bytes brutos que podem ser lidos por vez.
  O valor deve ser uma string de dígitos ASCII que represente um inteiro decimal sem sinal. O número completo deve estar no intervalo `uint64_t`. Zeros à esquerda são permitidos.
  Cadeias de caracteres vazias, símbolos, espaços, pontos decimais, notação exponencial, sufixos de unidades, e overflow são valores inválidos.
  Quando nenhum valor é especificado, o valor é 64 MiB (`67108864` byte). O campo `"0"` também é válido. No caso de `readFile()`, é permitido apenas um intervalo vazio; no caso de `readTextFile()`, é permitido apenas uma fonte vazia.
  Valores incorretos não são revertidos para o valor padrão. Em vez disso, ocorre um erro na inicialização da placa de hardware relacionada, devido à condição `must be an unsigned decimal byte count`.
  As configurações são definidas durante a inicialização do plugin. Elas não são alteradas durante a execução do mesmo. As mudanças serão refletidas quando o plugin for iniciado novamente ou após uma reciclagem.
  As duas configurações são aplicadas de forma independente apenas às funções correspondentes. Não se trata de uma soma de várias operações. `readTextFile()` permite que o número de bytes de origem atinja o limite máximo. Em caso de excedência, não ocorre o recorte do arquivo; em vez disso, o arquivo é rejeitado antes da verificação do formato UTF-8/NUL.
- `plugins[].allow` é uma lista de permissões que permite que as funções fornecidas pelas plugins, no modo `simple`, sejam acessíveis na camada `window`.
  No modo `simple`, é obrigatório; no modo `validate`, não pode ser especificado.
  É possível especificar padrões como o descrito em `muon.fs.*`.
  O caractere `*` não ultrapassa a barra `.`. Já o caractere `**` corresponde a todos os caracteres subsequentes.
  As letras maiúsculas e minúsculas dos padrões são distinguidas.
  Para que as funções possam ser chamadas a partir da página em questão, é necessário permitir que o injeção de API seja realizada na página em questão, através do valor `plugin.pages`.
- `plugins[].imports` é um permite de importação para o modo `validate`.
  `validate` No modo “Modo”, a indicação do plugin é obrigatória e não pode ser um array vazio. No modo `simple`, essa indicação não é possível.
  `sources` é um padrão glob aplicado ao caminho do arquivo importador em relação à raiz do projeto Vite. `packages` exige uma correspondência exata com o valor de `name` obtido no `package.json` mais próximo do importador.
  O próprio arquivo `package.json` do projeto não é considerado como parte dos `packages`. Em vez disso, ele é tratado como um arquivo de código normal.
  `sources` e `packages` podem ser especificados, um ou ambos. Se ambos forem especificados, então a operação será permitida se houver alguma correspondência entre eles.
  A regra de importação que não especifica nenhum dos dois valores é considerada um erro de configuração.
- `plugins[].imports[].allow` é o caminho da função que é permitido pelo `validate` no modo de importação.
  É necessário que seja um array obrigatório e não pode ser um array vazio.
  É possível usar o mesmo sintaxe de glob como o `plugins[].allow`. Na área de trabalho, as permissões definidas no lado do runtime são passadas diretamente, sem qualquer modificação.
  Por outro lado, quando se gera a exportação nomeada de módulos virtuais como `muon:executor`, ela é transformada em um caminho de função específico no lado do Vite.
  A lista de funções dos plugins internos é exibida no catálogo fornecido pelo muon-ui. Na área de trabalho, as marcas de substituição dos plugins externos são Vite dev/build. Nesse caso, o valor `muon-plugin-inspector` indica que o plugin será carregado, e os metadados correspondentes serão coletados a partir de `muon_init_plugin()`.
  O inspector utiliza `plugins[].config` e `signature`/`salt` para realizar a inicialização e a verificação da assinatura. No entanto, o corpo da função pública não é chamado.
  Se nenhuma das expressões que contêm o wildcard puder ser transformada em uma exportação nomeada, isso causará um erro no lado do Vite.
  No Android, os fornecedores de plugins externos distribuem uma lista de funções em formato JSON, juntamente com o código SHA-256, de acordo com o ABI utilizado. Essas informações são utilizadas para definir as permissões de cada plugin, de forma específica. Para saber como configurar isso, consulte o documento [Plugins externos para o Android](./android.md#plugins-nativos-pré-compilados).

> Nota: `capabilities` é um valor gerado durante o processo de compilação. No ambiente de desktop, `signature` e `salt` também são calculados e inseridos em `muon build` ou `muon pack`. No Android, esses dois valores não precisam ser especificados; utiliza-se o SHA-256 para diferentes ABI’s.
> A explicação será omitida.

## Chave log

| Chave | Tipo | Valor padrão | Resumo |
| :------------------- | :------- | :--------- | :--------------------------------------------------------------- |
| `level` | `string` | `"info"` | É o nível de log de referência para todas as fontes de log. |
| `output.type` | `string` | `"stderr"` | É o local onde as informações de log são exibidas. |
| `output.path` | `string` | Nenhum | É o caminho do arquivo de saída a ser usado no caso em que `output.type` é igual a `"file"`. |
| `sources.muon` | `string` | `"info"` | É o nível de log do próprio muon. |
| `sources.cef` | `string` | `"warning"` | É o nível de log do CEF/Chromium. |
| `sources.console` | `string` | `"debug"` | É o nível de log do output da consola do JavaScript. |
| `sources.plugin` | `string` | `"info"` | É o nível de log de saída da placa nativa. |

- No nível de log, é possível especificar os valores `"debug"`, `"info"`, `"warning"`/`"warn"`, `"error"`, `"fatal"`, `"off"`.
Os logs da fonte para a qual a opção `off` foi definida não serão exibidos.
- Ao especificar `level`, o nível de referência de todas as fontes de log será ajustado para esse valor.
  Além disso, se for especificado `sources` para `muon`, `cef`, `console` e `plugin`, então é possível sobrepor cada um desses elementos individualmente, apenas no código fonte em questão.
  Mesmo quando apenas `sources` é especificado, as fontes que não foram especificadas serão ajustadas para o atual `level`, e depois serão sobrepostas individualmente.
  Portanto, se você deseja manter os valores padrão `cef: "warning"` ou `console: "debug"`, indique isso claramente em `sources`, conforme necessário.
- No `output.type`, é possível especificar os valores `"stdout"`, `"stderr"` e `"file"`.
  No ambiente POSIX, o caractere `"syslog"` também pode ser utilizado.
  No ambiente Windows, também é possível usar `"debug"` e `"eventlog"`.
- Quando `output.type` é igual a `"file"`, então `output.path` é obrigatório.
- O caminho relativo é resolvido como sendo um caminho relativo a `muon.json`. O diretório pai é criado, se for necessário.
  A saída dos arquivos é feita como um ajuste posterior.
- Se `output.type` não for igual a `"file"`, ao especificar `output.path`, ocorrerá um erro de configuração.

## Chave cdp

A seguir, estão as configurações de depuração remota no modo de área de trabalho. No modo Android, é possível omitir o campo `cdp.enable` ou especificar o valor correspondente ao campo `false`.

| Chave | Tipo | Valor padrão | Resumo |
| :------- | :-------- | :----- | :----------------------------------------------- |
| `enable` | `boolean` | `false` | Ativa o Chrome DevTools Protocol. |
| `port` | `number` | `9222` | Número da porta de escuta do DevTools Protocol. |

- Se a `cdp.enable` for transformada em `true`, será possível conectar-se a partir do DevTools externo ou de clientes CDP.
  São configurações destinadas ao desenvolvimento e depuração do software. Em builds distribuídas, elas devem ser ativadas apenas quando necessário.
- `port` deve ser um número inteiro que está entre `1024` e `65535`.

## Chave launcher

| Chave | Tipo | Valor padrão | Resumo |
| :--------------------- | :------- | :--------- | :---------------------------------------------------------------------------------------------------- |
| `defaultVersionPolicy` | `string` | `"tested"` | É uma política de versão do CEF que é utilizada quando `versionPolicy` não está armazenado em `muon-launcher.ini`. |

> Nota: O `appId` que não está listado aqui será calculado e inserido automaticamente no momento do `muon build` ou do `muon pack`.
> Ao definir um serviço no Node.js, o muon gera o valor `launcher.nodeRuntime` a partir da correspondência entre cada serviço e o campo `engines.node`. Se esse valor for especificado nas configurações do usuário, isso causará erros durante a construção do serviço.
