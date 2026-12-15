# Compilar e distribuir aplicativos Android

Com o pacote npm do muon-ui, você pode criar um APK do Android com os recursos da web incluídos. Use a compilação do Vite e a CLI pública sem editar os arquivos do Gradle nem o código JNI. O APK distribuído funciona sem servidor de desenvolvimento.

É possível criar o APK de debug e o APK assinado publicamente, utilizando a CLI. No caso de [Serviços em segundo plano](services.md), é possível usar linguagens como C/C++ ou QuickJS para desenvolver aplicações baseadas em JS/TS. A criação de AAB com a ajuda da FCM e da CLI ainda não está disponível.

## Pré-requisitos

| Item | Requisitos |
| --- | --- |
| Computador de compilação | Linux x64 |
| Node.js/npm | Testado com Node.js 24. Atenda aos requisitos de execução do Vite e das demais dependências |
| JDK | De 17 a 25. Testado com 21.0.12.1 e 25.0.3 |
| Android SDK | Platform `platforms/android-37.0`, Build Tools `build-tools/36.0.0` |
| Gradle/AGP | Gradle 9.4.1 e AGP 9.2.1 com o Gradle Wrapper incluído |
| ABI do aplicativo | `arm64-v8a` e `x86_64`. Por padrão, ambos são incluídos. |
| Dispositivo | Testado no Pixel 6 com API 37 e no emulador x86_64 com as APIs 33, 35, 36 e 37. Páginas de 16 KiB testadas nas APIs 36 e 37 |

Para compilar um aplicativo comum, você não precisa do NDK, do CMake nem do código-fonte do muon. O pacote npm inclui os componentes Java e nativos do muon em um AAR pré-compilado. É preciso ter conexão de rede para baixar o Gradle, o AndroidX e outras dependências pela primeira vez. A compilação dispensa o Android Studio e um dispositivo conectado.

O valor mínimo para a instalação do APK é 24. Além da versão do sistema operacional, é necessária também a funcionalidade WebView. A funcionalidade WebView requer os arquivos `WEB_MESSAGE_LISTENER`, `WEB_MESSAGE_ARRAY_BUFFER` e `DOCUMENT_START_SCRIPT`. Se esses arquivos não estiverem disponíveis, uma mensagem de erro será exibida na tela de inicialização. Os valores do WebView verificados são: 153.0.8010.36 no Pixel 6, e 149.0.7827.5 no emulador. A configuração de 16 KiB para o arquivo arm64 já foi verificada. A verificação de execução é realizada no ar64, com 4 KiB no Pixel 6; no emulador x86_64, ela é realizada com 4 KiB e 16 KiB. [Detecção de recursos do WebView](https://developer.android.com/reference/androidx/webkit/WebViewFeature) [Suporte para páginas de 16 KiB](https://developer.android.com/guide/practices/page-sizes)

Prepare o JDK e o [Android CLI](https://developer.android.com/tools/agents/android-cli). Após verificar a licença do SDK, instale os pacotes do SDK necessários.

```bash
export JAVA_HOME=/path/to/jdk-21
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
android --sdk="$ANDROID_HOME" sdk install platforms/android-37.0 build-tools/36.0.0 platform-tools
```

O local de instalação do SDK e do JDK deve ser determinado de acordo com as condições do ambiente. O arquivo `platform-tools` é utilizado durante a instalação no dispositivo real. O arquivo `prepare` do muon serve para diagnosticar eventuais falhas ou incompatibilidades entre o SDK/JDK, e também para preparar a versão fixa do Gradle. Não será realizada a instalação do SDK/JDK, nem a aceitação das licenças necessárias para sua utilização.

## Adicionar o muon a um projeto Vite

Em projetos existentes que utilizam o framework Vite e o idioma TypeScript, adicionaremos o componente muon-ui como um componente dependente do projeto.

```bash
npm install -D muon-ui
```

Configure o plugin muon no arquivo `vite.config.ts` da seguinte maneira: As plugins existentes, como o React, devem continuar a ser utilizados. A seguir, veja um exemplo no modo simple. Quanto ao modo validate, em que é possível especificar os módulos virtuais e as funções de permissão, falaremos sobre isso mais adiante.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [muon({
    pluginAccess: false,
    build: { targets: ['android'] },
  })],
});
```

As informações sobre o aplicativo são descrevidas no campo `muon.json`, localizado abaixo do projeto. O campo `icons/app.png` pode ser preenchido com a imagem PNG do próprio aplicativo, ou, se for utilizada a ícone padrão, então o campo `icon` pode ser omitido.

```json
{
  "android": {
    "applicationId": "com.example.notes",
    "label": "Muon Notes",
    "versionCode": 1,
    "versionName": "1.0.0",
    "abis": ["arm64-v8a", "x86_64"],
    "icon": "icons/app.png"
  },
  "config": { "channel": "production" }
}
```

Realizamos o diagnóstico do SDK/JDK e as preparações necessárias para o uso do Gradle.

```bash
npx muon prepare --target android
```

O `muon build` utiliza as configurações de Vite mencionadas acima para executar todo o processo de criação do aplicativo na web, até a geração do APK de debug.

```bash
npx muon build --target android
```

`vite build` No entanto, é possível gerar o mesmo APK de debug. `muon build` E `vite build` – qualquer um dos dois já é suficiente.

```bash
npx vite build
```

O local de saída do APK é `dist-muon/android/com.example.notes-1-debug.apk`. No arquivo com o mesmo nome, `.json`, são registrados informações como a versão do aplicativo, estado de assinatura, ABI, ID do aplicativo e versão. Os resultados também podem ser obtidos no CLI, através do arquivo `--json`. O arquivo `.muon/android` é um espaço que será substituído na próxima build. Portanto, não edite esse arquivo diretamente.

O Android é escolhido de forma explícita através da configuração `--target android` ou Vite. Os alvos definidos e o argumento `--all` são destinados ao ambiente desktop. A funcionalidade de inicialização automática do Android a partir do servidor de desenvolvimento do Vite, bem como a HMR, não estão incluídas neste escopo.

Em projetos em que o plugin Vite do muon não está configurada, é possível especificar os ativos da Web que já foram compilados, utilizando o campo `--assets`.

```bash
npx muon build --target android --assets ./dist
```

## Configuração e API do muon

Cada item de `android` também pode ser especificado no `build.android` de Vite. A prioridade é determinada pela especificação explícita de Vite/API, `muon.json`, ou pelos valores padrão. Os `--app-id` e `--name` da CLI substituem o ID e a etiqueta do `muon.json`. Se houver especificações explícitas para `build.android.applicationId` e `label`, essas serão priorizadas.

| Item | Descrição e valor padrão |
| --- | --- |
| `applicationId` | Identificadores de instalação e atualização. Quando omitidos, o `dev.muon.…` é gerado a partir do nome do pacote. |
| `label` | Nome exibido no lançador. O nome padrão é o nome do pacote. |
| `versionCode` | Números inteiros entre 1 e 2100000000. O valor padrão é 1. O valor é aumentado a cada versão lançada. |
| `versionName` | Indica a versão do sistema. O valor padrão é `package.json`. |
| `abis` | ABIs a incluir. Por padrão, inclui as duas ABIs compatíveis. |
| `minSdk` | O nível mínimo de API necessário para a instalação. É possível especificar um número inteiro, que vai desde o nível de API mínimo do runtime (24 por padrão) até o nível de API desejado. [Nível de API do Android](https://developer.android.com/guide/topics/manifest/uses-sdk-element) |
| `features` | Para cada função, defina se ela é obrigatória ou não. Se for obrigatória, especifique `true`; se for opcional, especifique `false`. Por exemplo, `{"android.hardware.usb.host": true}` indica que o USB Host é obrigatório. O valor padrão é vazio. [Declaração de recursos do Android](https://developer.android.com/guide/topics/manifest/uses-feature-element) |
| `icon` | Caminho da imagem PNG |
| `libraries` | Os caminhos para os arquivos JAR e AAR que devem ser incluídos no APK. O manifesto e as recursos do AAR são integrados ao aplicativo. As bibliotecas nativas são especificadas como plugins ou como dependências deles. [Biblioteca do Android](https://developer.android.com/studio/projects/android-library) |
| `permissions` | É um array com o nome completo das permissões indicadas pelo aplicativo. O valor padrão é vazio. [Permissões adicionadas na compilação e solicitadas em tempo de execução](#permissões-adicionadas-na-compilação-e-solicitadas-em-tempo-de-execução) |
| `permissionTargets` | É uma tabela que mostra a correspondência entre os nomes das permissões que podem ser consultadas ou solicitadas a partir da página, e os nomes das permissões no Android. As permissões correspondentes também são adicionadas ao Manifesto. |
| `sdkPath` | Local do SDK. Se omitido, usa `ANDROID_HOME`, `ANDROID_SDK_ROOT` ou o adb em PATH para encontrá-lo |
| `plugins` | Plugins pré-compilados descritos a seguir. A lista é vazia por padrão |
| `systemBars` | Barra de sistema e disposição dos conteúdos durante o arranque do sistema |
| `notifications` | Ícone pequena para notificações e canais estáticos |
| `signing` | Configurações de assinatura da versão, conforme descrito posteriormente. |
| `fcm`, `quickjs` | Não foi fornecido. O campo é omitido ou aceita apenas valores falso. |

O padrão para os caminhos relativos dentro do arquivo `muon.json` é o diretório em que esse arquivo está localizado. O caminho fornecido pela Vite/API é baseado na rota do projeto. Se você deseja alternar o SDK usando a opção `prepare`, por favor, defina as variáveis de ambiente, o arquivo `muon.json` ou a opção `--sdk-path`.

O URL padrão para inicialização da página de embalagem é `https://main.asset.muon.invalid/index.html`. Se o Vite tiver um subpath `base`, esse subpath também será utilizado. Na página de embalagem, o valor é `asset://main/…`; na página que será distribuída pelo servidor, o URL em formato HTTPS deve ser definido como `browser.startPage`. A capacidade de usar a API nativa só é possível para o mainframe que abre a página com o mesmo URL de inicialização.

No campo `android.web.resourceOrigins`, é necessário especificar um endereço HTTPS adicional para que a página possa obter imagens e outros conteúdos. Se o objetivo for obter vídeos a partir de um serviço HTTP no dispositivo, deve-se especificar um diretório como `/video/` no campo `android.web.loopbackResourcePaths`. Para adicionar processos de inicialização às aplicações web existentes, deve-se especificar o arquivo JavaScript no campo `android.web.documentStartScript`. O muon envolve esse arquivo em um APK, e é executado imediatamente após a inicialização da API muon, no mainframe autorizado.

Ao usar uma autoridade de certificação própria, é necessário especificar no arquivo `android.web.certificateAuthority` o certificado da CA pública, em formato PEM ou DER. A confiança nesse certificado é limitada ao host do URL de inicialização. Quando se conecta à página de início na rede local no Android 17 ou versões posteriores, é necessário adicionar `android.permission.ACCESS_LOCAL_NETWORK` ao arquivo `android.permissions`. Se, na primeira leitura, as permissões não forem suficientes, você pode clicar na opção “Allow local network access” na tela de erro e permitir o acesso à rede local. Depois disso, você pode tentar novamente. [Configurações de certificados do Android](https://developer.android.com/privacy-and-security/security-config) [Direitos de acesso à LAN](https://developer.android.com/privacy-and-security/local-network-permission)

Para as informações de localização, utiliza-se o valor `navigator.geolocation`. No campo `android.permissions`, define-se o valor `android.permission.ACCESS_COARSE_LOCATION`. Nos aplicativos que precisam de informações de localização mais precisas, também é necessário especificar o valor `android.permission.ACCESS_FINE_LOCATION`. Quando o usuário solicita informações de localização na tela, a tela de permissões do Android é exibida.

A API muon é inicializada antes do JavaScript da aplicação. Não é necessário importar adaptadores personalizados. Vamos mostrar um exemplo de como usar a API em modo simple, utilizando TypeScript.

```ts
import type {} from 'muon-ui';

const runtime = await window.muon.environments.getRuntimeInfo();
const config = await window.muon.environments.getConfigValues();
await window.muon.fs.writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await window.muon.fs.readTextFile('note.txt', 'utf8');
```

No modo simple, se o parâmetro `plugin.plugins` for omitido, as funções internas correspondentes serão exibidas. Para que a função de notificação seja disponibilizada publicamente, é necessário o uso do `notifications.enabled: true`. Se isso for especificado, então apenas essa lista será considerada como o objeto em questão. Em listas que não contêm colunas vazias ou elementos do tipo `internal`, as funções internas não são disponibilizadas. No campo `allow` de cada entrada, é possível restringir a execução da função. Mesmo quando o RPC é implementado de forma direta, as permissões são verificadas no lado nativo.

### Permissões adicionadas na compilação e solicitadas em tempo de execução

O muon combina as permissões especificadas pelo aplicativo em `android.permissions`, com as permissões adicionais relacionadas às funções que o aplicativo utiliza. Essas permissões são declaradas no Manifesto do APK, após a eliminação de duplicações. Ao escrever as permissões no arquivo de configuração, é necessário adicionar `android.permission.` no início do nome da permissão.

| Recurso ou configuração do aplicativo | As permissões que o muon adiciona durante o processo de construção | O que os desenvolvedores especificam ou exigem |
| --- | --- | --- |
| Comunicação externa com o WebView | O uso do WebView não é suficiente para realizar a adição necessária. | É declarado que `INTERNET` será atribuído durante o processo de instalação. |
| O serviço `io.http.origins` está conectado ao destino especificado, ou então foi especificado o destino `io.server.listen`. | `INTERNET` | Não é necessário incluir mais informações sobre as mesmas permissões. Quando se utiliza o protocolo HTTP Plaintext, os endereços de conexão permitidos devem ser especificados com o prefixo `http://`. O muon permite a comunicação em texto simples apenas no host em questão, no que diz respeito às configurações de segurança da rede. |
| Inclui serviços Android. | `FOREGROUND_SERVICE`, de acordo com o tipo de serviço correspondente. `FOREGROUND_SERVICE_*`, `POST_NOTIFICATIONS`. No `shortService`, não existem permissões específicas para cada tipo de serviço. | Em `services.<id>.android`, deve-se especificar o `foregroundServiceType` adequado para o propósito, bem como o `notification` que será exibido durante a execução do serviço. O `specialUse` também precisa de um `specialUseSubtype` que indique o propósito para o qual o recurso é utilizado. |
| Deve conter pelo menos um serviço do tipo “native” ou QuickJS. | `RECEIVE_BOOT_COMPLETED` E também, um receptor que recebe a notificação de que o terminal foi iniciado com sucesso. Isso acontece mesmo quando todos os serviços estão no estado inicial “OFF”. | Não é necessário ter permissões ou registrar os receptores manualmente. A permissão de recebimento é concedida durante a instalação. Nos APKs que não possuem serviços, o muon não é adicionado automaticamente. |
| Ative as notificações locais (`notifications.enabled: true`). | `POST_NOTIFICATIONS` | No Android 13 e versões posteriores, para exibir as notificações normais, é necessário solicitar a permissão do usuário através do ícone `muon.permissions.request("notifications")`. O serviço de segundo plano pode ser iniciado mesmo sem essa permissão. No entanto, são necessárias notificações ao iniciar o serviço. |

Para que o serviço seja iniciado automaticamente após a reinicialização do dispositivo, por favor, abra o aplicativo após a instalação. As configurações de desbloqueio inicial são as mesmas que as de um aplicativo normal. O valor inicial de `services.<id>.autostart` é “OFF”. Se o usuário alterar essa configuração, o valor salvo será priorizado. O serviço ativado será iniciado sem que seja necessário abrir a tela, desde que as condições de inicialização do Android sejam atendidas. [Inicialização automática após reiniciar o dispositivo](services.md#inicialização-automática-após-reiniciar-o-dispositivo) [Permissões para receber transmissões no Android](https://developer.android.com/reference/android/Manifest.permission#RECEIVE_BOOT_COMPLETED)

Por exemplo, para se conectar a um site externo que utiliza o protocolo HTTPS, é necessário especificar o seguinte

```json
{
  "android": { "permissions": ["android.permission.INTERNET"] }
}
```

Por padrão, os arquivos são procurados em ordem: `muon.json5`, `muon.jsonc`, `muon.json`. O arquivo encontrado primeiro é lido. Se o valor `build.android.permissions` for especificado em Vite, então esse array terá prioridade sobre o array do arquivo de configuração. No exemplo seguinte, o valor `android.permission.INTERNET` está incluído na lista de permissões após a construção do projeto. Ao fazer alterações, é necessário editar as configurações originais e, em seguida, realizar a construção novamente. [apkanalyzer do SDK do Android](https://developer.android.com/tools/apkanalyzer)

```bash
npx muon build --target android
apkanalyzer manifest permissions dist-muon/android/com.example.notes-1-debug.apk
apkanalyzer manifest print dist-muon/android/com.example.notes-1-debug.apk
```

Apenas a declaração feita no Manifest não é suficiente para abrir a janela de permissão durante a execução. Por exemplo, nos serviços de localização, além do `FOREGROUND_SERVICE_LOCATION` que o muon adiciona, o desenvolvedor do aplicativo precisa declarar `ACCESS_COARSE_LOCATION` ou `ACCESS_FINE_LOCATION` para obter a permissão do usuário. Para iniciar em modo de background, também é necessário obter a permissão de `ACCESS_BACKGROUND_LOCATION`, dependendo das condições. A partir da tela, é possível solicitar as permissões declaradas, seguindo os procedimentos adequados. [Requisitos dos serviços de informações de localização](https://developer.android.com/develop/background-work/services/fgs/service-types#location) [permissões de notificação no Android](https://developer.android.com/develop/ui/compose/notifications/notification-permission) [Configurações de segurança da rede](https://developer.android.com/privacy-and-security/security-config)

### Permissões do Android em tempo de execução

Para usar as permissões a partir da página, é necessário declarar o nome do objeto e o nome da permissão do Android em `android.permissionTargets`. Por exemplo, pode-se especificar `{ "mic": "android.permission.RECORD_AUDIO" }`, e adicionar `muon.permissions.mic.getState` e `muon.permissions.mic.request` à lista de permissões permitidas para a função incorporada. Assim, a partir da página, é possível consultar `muon.permissions.getState("mic")`, e na Activity de destino, é possível solicitar permissões para `muon.permissions.request("mic")`. Para usar outro objeto, também é necessário permitir que essa operação seja realizada.

O valor de retorno pode ser `"granted"` (autorizado), `"denied"` (não autorizado) ou `"not-required"` (neste sistema operacional, não é necessário fazer esse pedido). Se o sistema operacional interromper o pedido ou se a tela não estiver visível, o Promise falhará. [Permissões de execução no Android](https://developer.android.com/training/permissions/requesting)

Os plugins que solicitam permissões para cada dispositivo são registrados no catálogo dos plugins nativos existentes, com os valores `muon.permissions.<target>.getState` e `muon.permissions.<target>.request`. Como parâmetro, é recebido o ID da conexão emitido pelo plugin; como retorno, é fornecida a informação sobre o estado de permissão. As operações que não envolvem a indicação do dispositivo podem ser registradas sem parâmetros. As solicitações são retidas até que se receba o resultado do sistema operacional. Quando o dispositivo é removido, a solicitação para o ID antigo é rejeitada por meio do parâmetro `permission_target_gone`. Ao abrir a máquina, verifique se os plug-ins estão autorizados a fazer isso.

Por exemplo, se um plugin registrar um objeto chamado `attachments`, a página chamará para o `muon.permissions.request({ id: "attachments", resourceId: connectionId })`. No modo `validate`, os valores de `muon:permissions` a `request` são importados, e `muon.permissions.attachments.request` é permitido para esse chamador. A lista de permissões está descrita nos itens do plugin que a fornece. Se forem necessárias classes ou Manifest específicas para o Android, o AAR do plugin deve ser incluído em `android.libraries`.

### Importações no modo validate

Desative a configuração `pluginAccess: false` no Vite. Em seguida, especifique, no arquivo `muon.json`, quais importações e funções são permitidas.

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "internal",
      "imports": [{
        "sources": ["src/**"],
        "allow": ["muon.environments.*", "muon.fs.readTextFile", "muon.fs.writeTextFile"]
      }]
    }]
  }
}
```

```ts
import type {} from 'muon-ui';
import { getRuntimeInfo } from 'muon:environments';
import { readTextFile, writeTextFile } from 'muon:fs';

const runtime = await getRuntimeInfo();
await writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await readTextFile('note.txt', 'utf8');
```

Em `sources`, você deve especificar o caminho de origem do projeto. Em `packages`, você deve indicar os nomes dos pacotes do npm que serão permitidos. Vite verifica diretamente o “import”, e a combinação do “ID de capacidade” gerado com a função é verificada pelo lado nativo. No modo validate, o valor `window.muon` não será exibido. Nomes de funções que não são compatíveis, ou padrões em que não existe nenhuma função correspondente, causam erros durante o processo de compilação. O JavaScript do Android e do desktop devem ser compilados separadamente, com o especificação dos respectivos destinos.

Quando a opção `plugin.pages` é omitida, o sistema recebe chamadas RPC do mecanismo principal do ativo de confiança. Os valores que podem ser especificados são `asset://main/**` e `https://main.asset.muon.invalid/**`. Se o array for vazio, o bridge é desativado. Condições não atendidas, como as relacionadas a passos específicos, são rejeitadas durante o processo de compilação.

`sources`・`packages` referem-se às verificações de importação durante o processo de construção do aplicativo. O código que obtém as capacidades válidas dentro da mesma página pode chamar os métodos RPC dentro dos limites permitidos. Não é garantida a autenticação durante a execução, nem a exclusão de acessos provenientes de iframe com o mesmo origin. O destino da mensagem WebMessage é determinado pelo origin e pelo frame principal. O nome do arquivo JS e o URL completo do documento não são incluídos nessa informação. [Especificações do WebMessageListener](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener) [Limitações no Android](./limitation.md#backend-do-android-webview)

O caminho relativo de `muon.fs` refere-se à área de arquivos exclusiva para cada aplicativo. Se o mesmo ID do aplicativo e a chave de assinatura forem utilizados, é possível continuar a usar os dados salvos, mesmo após as atualizações. No entanto, é necessário ter cuidado, pois, ao desinstalar o aplicativo, os dados serão apagados. Os diálogos de seleção de arquivos e `content://` não estão disponíveis. Para mais informações sobre o uso da API, consulte [Referência aos plugins internos](./muon-built-in-plugin-reference.md). As funções que não são suportadas pelo Android não são disponibilizadas, e às vezes são substituídas por funções “no-op”.

A versão para Android não aplica as restrições de destino definidas pela versão CEF, como o `network.allow`. A transmissão de dados via HTTP não é habilitada por padrão. Funções de comunicação que exigem permissões específicas, como as relacionadas às permissões da rede local, não são disponibilizadas no canal público de comunicação. [Permissões adicionadas na compilação e solicitadas em tempo de execução](#permissões-adicionadas-na-compilação-e-solicitadas-em-tempo-de-execução) [Limitações no Android](./limitation.md#backend-do-android-webview) [permissões de rede local no Android](https://developer.android.com/privacy-and-security/local-network-permission)

## Barras do sistema e área segura

A barra de status e a barra de navegação do Android podem ser controladas separadamente em `muon.android.systemBars`. As configurações necessárias para o início do aplicativo podem ser especificadas em `android.systemBars` de `muon.json`, ou em `build.android.systemBars` do Vite.

```json
{
  "android": {
    "systemBars": {
      "statusBar": { "visible": true, "icons": "dark" },
      "navigationBar": { "visible": true },
      "contentLayout": "safe-area"
    }
  }
}
```

A configuração padrão é `safe-area`. Mesmo quando o sistema operacional desenha até o fundo da barra, o muon ainda reserva espaço para a barra e as bordas da página, fora do WebView. No caso de `edge-to-edge`, o WebView é posicionado até o limite da página. As variáveis CSS como `--muon-safe-area-top` são utilizadas para evitar que os componentes da página ocupem esse espaço. Essa variável ainda é necessária no lado da Web, então, no caso de `safe-area`, ela será igual a 0. Não adicione espaço duplo no lado do sistema nativo e no lado do CSS.

O `configure()` em execução atualiza apenas os itens especificados. Ele também compartilha o estado de solicitação com a API fullscreen existente. Na regeneração da Activity, as solicitações em execução são recuperadas. Se o processo for iniciado novamente, ele será iniciado a partir das configurações definidas durante a construção do aplicativo. Mesmo quando as barras superior e inferior são desativadas, o usuário ainda pode visualizar essa exibição temporária por meio dos movimentos de deslize do sistema operacional. O `getState().actual` é o valor reportado pelo sistema operacional; no entanto, não é possível garantir que essa exibição temporária seja sempre detectada.

Dependendo da versão do Android e das funcionalidades de multi-janela, o sistema operacional pode ajustar as requisições de exibição. É necessário separar os valores solicitados dos valores observados. Nas versões API 24 e 25, não é possível definir ícones de cor escura no menu de navegação. Para mais detalhes sobre as APIs e as variáveis CSS, consulte [Referência aos plugins internos](./muon-built-in-plugin-reference.md#barras-do-sistema-e-área-segura-do-android). Para informações sobre as condições do sistema operacional, consulte [Android com recursos “edge-to-edge”](https://developer.android.com/develop/ui/views/layout/edge-to-edge).

## Notificações locais e configurações do sistema

Quando se utiliza as notificações, é necessário ativá-las através do campo comum `notifications`. Além disso, deve-se especificar um pequeno ícone para o Android e a categoria de uso no campo `android.notifications`. O ID da categoria de uso também serve como ID do canal do sistema operacional, a partir da versão API 26.

```json
{
  "notifications": { "enabled": true, "defaultCategory": "orders" },
  "android": {
    "notifications": {
      "smallIcon": "icons/notification.png",
      "channels": [
        {
          "id": "orders",
          "name": "Orders",
          "description": "Order progress and collection",
          "importance": "default"
        }
      ]
    }
  }
}
```

O `smallIcon` é uma imagem PNG quadrada com dimensões entre 24 e 1024 pixels. É necessário que a imagem tenha um fundo transparente, com uma silhueta branca desenhada nele. Não são aceitas imagens coloridas, nem imagens completamente opacas. Além disso, não é permitido usar ícones de lançamento para a criação das imagens. Durante a construção do aplicativo, serão gerados ícones com densidade de 24 dp para cada tela. Os ícones do aplicativo normal serão definidos como de costume, como `android.icon`, por exemplo.

A janela de permissões não abre automaticamente ao iniciar o aplicativo ou ao enviar notificações. Em versões do aplicativo onde as notificações estão ativadas, é necessário explicar ao usuário o propósito de cada notificação e solicitar sua permissão. Em versões do aplicativo onde as notificações estão desativadas, a API de notificações não será disponibilizada. [Permissões adicionadas na compilação e solicitadas em tempo de execução](#permissões-adicionadas-na-compilação-e-solicitadas-em-tempo-de-execução)

Ao ativar a notificação, o nome do objeto para a qual as permissões são aplicadas será registrado como `notifications`. Para usar o exemplo a seguir no modo validate, é necessário permitir que `muon.permissions.notifications.request`, `muon.notifications.getStatus` e `muon.notifications.post` sejam utilizados na página.

```ts
import { getStatus, post } from "muon:notifications";
import { request } from "muon:permissions";

const permission = await request("notifications");
if (permission !== "denied" && (await getStatus()).app.state === "enabled") {
  await post({
    id: "order-42",
    title: "Order ready",
    body: "Your order is ready to collect.",
    data: { orderId: 42 },
  });
}
```

Os canais estáticos são registrados ao iniciar o aplicativo. Se for necessário adicionar canais dinamicamente, é preciso chamar o método `ensureChannel()` antes de publicar o conteúdo. A importância dos canais existentes e as configurações do usuário não são alteradas. A API 24 e 25 não possui funcionalidade relacionada aos canais. Portanto, durante o processo de build, são utilizadas as categorias declaradas. Os parâmetros `ensureChannel()` e `getChannel()` não são utilizados. O parâmetro `defaultCategory` precisa referenciar o ID declarado de forma estática. [Canal do Android](https://developer.android.com/develop/ui/views/notifications/channels)

Para abrir a tela de configurações, use o `muon.android.settings.open()`. Isso permite acesso às informações sobre o aplicativo, às notificações em geral e aos canais registrados. Após retornar ao sistema, você deve recuperar novamente os valores definidos por `muon.permissions.getState("notifications")` e `getStatus()`. Não é possível saber se o usuário alterou as configurações a partir do resultado da abertura da tela.

As notificações podem ser recebidas mesmo quando o aplicativo está em modo de espera. Além disso, os eventos recebidos antes da inicialização da página também são salvos. Use tanto a lista de assinaturas quanto a lista de mensagens não recebidas. Após eliminar as duplicações com o `eventId`, confirme se as mensagens foram realmente recebidas. Se, durante a atualização do APK, as notificações no sistema operacional forem removidas, ainda é possível obter os eventos salvos que ainda não foram recebidos, desde que se mantenha o mesmo ID do aplicativo e os mesmos dados. Não será realizada nenhuma reenvio automático dos posts. [Limites de eventos e de armazenamento](./muon-built-in-plugin-reference.md#eventos-de-notificação-e-confirmação-de-recebimento) [Processamento das notificações durante a atualização do Android](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

Não são disponibilizadas operações em segundo plano para processar as notificações, como o envio de notificações via FCM. O botão de notificação permite que você abra seu próprio aplicativo e forneça o ID da operação. Para continuar com o processo mesmo após o término da tela, você pode usar o [Serviços](services.md).

## Assinar o APK de lançamento

Quando se utiliza a configuração Vite acima, o processo de construção do Web Asset é realizado em `muon pack`. Nesse processo, é possível gerar, assinar e validar o APK final. Não é necessário executar os comandos `muon build` ou `vite build` de antemão.

É necessário preparar um keystore que seja gerenciado pelo próprio usuário. Este keystore deve ser armazenado fora da diretório `public` de Web Assets e do Vite. A seguir, veja um exemplo de como criar novas chaves. Por favor, especifique a senha e as informações do certificado no diálogo `keytool`.

```bash
mkdir -p "$HOME/.local/share/notes-signing"
keytool -genkeypair -keystore "$HOME/.local/share/notes-signing/release.p12" \
  -alias release -keyalg RSA -keysize 2048 -validity 10000
```

No arquivo `muon.json`, defina o nome das variáveis de ambiente que contêm a localização da chave e a senha para o arquivo `android.signing`. Na variável `keystore`, você deve especificar o caminho real para o arquivo de chave. A expressão `$HOME` dentro da cadeia de caracteres não é expandida.

```json
{
  "keystore": "/home/me/.local/share/notes-signing/release.p12",
  "keyAlias": "release",
  "storePasswordEnv": "NOTES_STORE_PASSWORD",
  "keyPasswordEnv": "NOTES_KEY_PASSWORD"
}
```

Se a senha da chave e do keystore forem as mesmas, então o caractere `keyPasswordEnv` pode ser omitido. Não é necessário escrever a senha diretamente no arquivo de configuração. Veja o exemplo de como isso pode ser feito no Bash.

```bash
read -rs -p 'Keystore password: ' NOTES_STORE_PASSWORD
export NOTES_STORE_PASSWORD
npx muon pack --target android --type apk
unset NOTES_STORE_PASSWORD
```

No exemplo acima, se a chave `NOTES_KEY_PASSWORD` for especificada, é necessário também definir essa variável de ambiente. No CI, as informações confidenciais do CI são passadas para a mesma variável de ambiente.

O local de exportação do APK verificado é `artifacts/apk/com.example.notes-1-release.apk`. No arquivo com o mesmo nome, `.json`, será incluído o certificado SHA-256. As informações confidenciais não serão registradas no arquivo resultante. A configuração de assinatura incompleta ou o uso da chave de debug padrão é um erro. [Assinatura de aplicativos Android](https://developer.android.com/studio/publish/app-signing)

Na versão atualizada, são mantidos o `applicationId` e a chave de assinatura. Além disso, o número de `versionCode` é aumentado, e o arquivo é compactado novamente. Como as chaves de assinatura do APK de debug e do APK de lançamento geralmente são diferentes, é necessário desinstalar o aplicativo da versão de debug para passar para a versão de lançamento. Nessa operação, todos os dados salvos também são excluídos.

## Instalação e verificação do funcionamento

Ative a função de depuração por USB ou sem fio no dispositivo, e conecte-o via ADB. Se houver vários dispositivos, especifique o número deles, usando o caractere `ANDROID_SERIAL`.

```bash
adb devices
export ANDROID_SERIAL=your-device-serial
adb install -r artifacts/apk/com.example.notes-1-release.apk
adb shell am start -W -n com.example.notes/dev.muon.runtime.MuonAppActivity
adb logcat -s MuonActivity AndroidRuntime chromium
```

Quando o sistema falha ao iniciar, é necessário verificar o diagnóstico da tela e os logs do sistema. Se ocorrer algum erro durante o processo de construção, por favor, verifique a saída do CLI e os arquivos gerados pelo `.muon/android`. Quando se criam novos APK, também se utiliza a CLI pública.

## Plugins nativos pré-compilados

Os plug-ins individuais devem preparar todos os `.so` associados aos ABI selecionados e registrar esses dados no `android.plugins`. As permissões e as configurações específicas do plug-in devem ser definidas no arquivo `plugin.plugins` com o mesmo nome. Não existe funcionalidade para compilar o plug-in a partir do código-fonte.

```json
{
  "android": {
    "plugins": [{
      "name": "calculator",
      "soname": "libcalculator.so",
      "libraries": {
        "arm64-v8a": "plugins/arm64-v8a/libcalculator.so",
        "x86_64": "plugins/x86_64/libcalculator.so"
      },
      "metadata": "plugins/calculator.json"
    }]
  },
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "calculator",
      "imports": [{ "sources": ["src/**"], "allow": ["muon.calculator.*"] }],
      "config": { "precision": "double" }
    }]
  }
}
```

Neste exemplo, a chamada é feita através do valor `import { add } from 'muon:calculator'`. A declaração do tipo da função em TypeScript é feita pelo fornecedor do plugin. Se você também quiser usar as APIs internas, adicione a entrada `internal`. No modo simple, em vez de `imports`“, é especificado `allow` no local onde se encontra o entrada.

`metadata` é um arquivo JSON em formato fornecido pelo provedor. A string de hash é substituída pelo valor SHA-256 de cada biblioteca, após terem passado por processos de tratamento como o “strip”.

```json
{
  "schemaVersion": 1,
  "functions": ["muon.calculator.add"],
  "sha256": {
    "arm64-v8a": "<64 dígitos hexadecimais em minúsculas>",
    "x86_64": "<64 dígitos hexadecimais em minúsculas>"
  }
}
```

No modo validate, os metadados são obrigatórios. Durante o processo de compilação, é verificado o hash do código fonte para cada ABI. Além disso, o nome completo e os caracteres especiais são comparados com a lista de funções de cada plugin. Na inicialização, a comparação é feita entre as funções permitidas e o resultado real de registro das funções. Se houver discrepância, é exibida uma mensagem de erro com o nome do plugin envolvido. No modo simple, esses metadados podem ser omitidos. No entanto, se especificado, o mesmo processo de comparação será realizado. Não é necessário executar o código binário para Android no host.

O nome de registro, SONAME, ABI, `muon_init_plugin`, as bibliotecas dependentes, e o tamanho total de 16 KiB também são verificados antes do processo de compilação. Os valores de configuração específicos para cada plug-in são representados como cadeias de texto. Os parâmetros comuns `signature` e `salt` não são aceitos no Android. Em vez disso, são utilizados os metadados com o tipo SHA-256, dependendo do ABI. O buffer, os chamados bidirecionais, o proxy da função retornada, e a liberação desse proxy seguem as regras do ABI comum do plug-in. [Desenvolvimento de plugins](./muon-plugin-develop.md)

## Serviços e recursos sem suporte

Dependendo do tipo de serviço e das configurações de comunicação, as permissões necessárias para o APK podem variar. [Permissões adicionadas na compilação e solicitadas em tempo de execução](#permissões-adicionadas-na-compilação-e-solicitadas-em-tempo-de-execução)

O envio de notificações e o processamento em background do FCM são tarefas que serão realizadas posteriormente. Este APK funciona sem a necessidade de configurações do Firebase.

O serviço QuickJS faz a compactação do código em um único ESM no computador de desenvolvimento. Os módulos nativos permitidos são mantidos como referências externas. O código é embutido no APK, e atualizado junto com o aplicativo. Os dados permanentes são separados do código. Não oferecemos compatibilidade com qualquer pacote do npm, nem com o Node.js como um todo. Além disso, não oferecemos atualizações independentes apenas em JavaScript. Para mais informações sobre configurações e ambiente de execução, consulte [guia de serviços](services.md).
