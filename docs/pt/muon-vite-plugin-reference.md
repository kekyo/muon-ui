# Referência do plugin do muon para Vite

No Android, utiliza-se o valor `build.targets: ['android']`. No modo simple, utiliza-se o valor `pluginAccess: false`. No modo validate, é necessário definir quais importações e funções são permitidas. Para mais informações sobre a correspondência entre `build.android` e os módulos virtuais, consulte [Compilar e distribuir aplicativos Android](./android.md). As informações sobre os servidores de desenvolvimento e o CEF abaixo referem-se à versão desktop.

O argumento `options` do plugin do muon para Vite é opcional. Se omitido, tanto a inicialização em desenvolvimento quanto a compilação para distribuição usam o comportamento padrão.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({  // Opções do plugin muon do Vite
      build: {
        targets: ['linux-amd64', 'windows-amd64'],
        outputRoot: 'release',
        appName: 'my-app',
      },
    }),
  ],
});
```

## Chave root

| Chave | Tipo | Valor padrão | Resumo |
| :--------------- | :-------------------- | :-------------------------- | :------------------------------------------------------------------- |
| `muonPath` | `string` | Ambiente de execução do muon incluído | É o diretório de execução do muon-core que é utilizado durante o início do desenvolvimento. |
| `cefPath` | `string` | Obtenção automática de muon-builder | É o diretório CEF utilizado no início do desenvolvimento, ou seja, a raiz do arquivo CEF. |
| `stagePath` | `string` | `".muon/<public-target>"` | É o diretório onde o runtime muon é instalado, para iniciar o desenvolvimento. |
| `enableDebugger` | `boolean` | `true` | Durante o início do desenvolvimento, as combinações de teclas CDP, `F12` para ativar o muon do DevTools, e `Ctrl+F12` para ativar o recurso de reciclagem de teclas são ativadas. |
| `allowInsecureLocalhost` | `boolean` | `muon.json` e depois `false` | Durante o início do desenvolvimento, essa opção permite ignorar os erros relacionados às certificações HTTPS inválidas de localhost. Ou seja, ela substitui a configuração padrão de ignorar esses erros. |
| `exitWithServer` | `boolean` | `true` | Se o servidor de desenvolvimento Vite também for encerrado ou não conseguir ser iniciado, de acordo com o término ou início do muon-core. |
| `dev` | `object` | `{}` | Essa configuração de sobreposição aplica-se apenas ao processo muon relacionado ao início do desenvolvimento do Vite. |
| `pluginAccess` | `false \| object` | A configuração de `plugin` em `muon.json` | Trata-se do modo de exposição da API dos plugins, bem como das configurações de importação do módulo virtual. |
| `build` | `boolean \| object` | `true` | `vite build` Determina se será criado um diretório para distribuição posterior, ou quais opções devem ser utilizadas durante a criação desse diretório. |

- `muonPath`, `cefPath`, `stagePath`, `open`, `enableDebugger`, `allowInsecureLocalhost`, `exitWithServer` afetam `vite dev`.
  `muon run` leva em consideração `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost` e `build.configPath`. Já `open` e `exitWithServer` são ignorados.
  `vite build` Nesse caso, essas opções de inicialização do desenvolvimento são ignoradas.
- O comando `build: false` resulta em um erro, pois ele omite o elemento `--assets`. Isso acontece quando se utiliza o método de inicialização baseado em Vite, sem incluir o elemento `muon run`.
  Quando é especificado `--assets`, não se utiliza o modo de inicialização baseado em Vite. Portanto, o ativo especificado é iniciado da forma tradicional.
- Quando os caminhos relativos para `muonPath`, `cefPath` e `stagePath` são especificados, eles são resolvidos como caminhos relativos a raiz do projeto Vite.
- Se `muonPath` for omitido, será utilizado o `runtime/<public-target>` que está incluído no pacote muon, que já está instalado no sistema.
- Se `cefPath` for omitido, o muon-builder utilizará as informações de runtime de `muonPath` para baixar e armazenar o artefato CEF que já foi testado.
- Quando se define um serviço Node.js na área de trabalho, o `vite dev` prepara o runtime do Node.js necessário para esse serviço, juntamente com o CEF.
- Se `stagePath` for omitido, o arquivo `.muon/<public-target>` localizado na raiz do projeto Vite será utilizado.
- Ao ativar `enableDebugger`, as configurações de desenvolvimento habilitam o CDP e permitem abrir o muon DevTools com `F12` e reiniciar o muon com `Ctrl+F12`.
  Para ativar o muon DevTools na versão distribuída, configure `cdp` ou `browser.keybind` em `muon.json`, em vez de usar os argumentos do plugin do Vite.
- Quando `allowInsecureLocalhost` é especificado, o valor correspondente será escrito no arquivo de configuração gerado para o desenvolvimento, localizado em `network.localAccess.allowInsecureLocalhost`, após o arquivo `muon.json` do projeto.
  A ordem de prioridade em `vite dev` é, claramente, a seguinte: as opções do plugin Vite,`muon.json`,`false`.
  No `muon run`, a opção `--allow-insecure-localhost` tem prioridade sobre as opções do plugin do Vite.
  O `vite build` ignora as opções do plugin Vite. Na versão distribuída, os valores inseridos no `muon.json` são utilizados como valores de referência.
- Se `exitWithServer` for omitido ou substituído por `true`, o muon-core terminará normalmente. Nesse caso, o servidor de desenvolvimento Vite também será encerrado.
  Na reinicialização do processo de reciclagem do muon, o servidor de desenvolvimento do Vite não é encerrado.
- Se a inicialização do muon-core falhar, ou se ocorrer um fim do processo com um código de erro diferente de 88, ou ainda se ocorrer um fim devido a algum sinal específico, o Vite exibirá o motivo do fim do processo nos logs. Se a execução do arquivo for bem-sucedida, o caminho do arquivo, bem como as saídas padrão de erro, também serão exibidos. A quantidade máxima de informações de diagnóstico que podem ser armazenadas é de 64 KiB.
  Por padrão, o Vite também é encerrado, e o código de conclusão da CLI torna-se 1. Se já houver um código de conclusão diferente de zero, esse valor será mantido.
- No caso de `exitWithServer: false`, também é exibida a mensagem de diagnóstico de término anormal. No entanto, o Vite continua a ser iniciado, e o código de término da CLI não é alterado.
  Se o processo Vite for interrompido, o muon também será interrompido. Isso será considerado como uma interrupção normal.

## Chave dev

O `dev.config` passa o valor da aplicação `config` apenas para o processo muon que é iniciado pelo `vite dev`.
Esses valores são escritos no arquivo de configurações de desenvolvimento, que é lido após o valor `muon.json` do projeto.
Portanto, a mesma chave substitui as configurações do projeto, enquanto outras chaves são adicionadas.

```ts
import { defineConfig } from "vite";
import muon from "muon-ui/vite";

export default defineConfig({
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
      },
    },
  },
  plugins: [
    muon({
      dev: {
        config: {
          apiBaseUrl: "/api",
        },
      },
    }),
  ],
});
```

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com"
  }
}
```

O código da aplicação obtém os valores selecionados em `muon.environments.getConfigValues()`.
O `dev.config` é ignorado pelo `vite build`, `muon run`, pelos materiais de distribuição e pelo pacote após a instalação. Nessas formas de inicialização, geralmente é utilizado o valor do `muon.json`.
Os valores de `dev.config` são todos strings. Como esses valores podem ser acessados através do código do renderer, não é necessário incluir informações confidenciais neles.

## Iniciar apenas o servidor do Vite

Se não se quiser iniciar o muon, e apenas o servidor de desenvolvimento padrão do Vite for iniciado, então deve-se especificar `--no-muon` após `--`, que representa o final dos argumentos do Vite.

```console
vite dev -- --no-muon
```

As opções Vite relacionadas a portas, entre outras, devem ser especificadas antes de `--`. Os argumentos que vêm depois de `--` não são considerados como opções Vite.

```console
vite dev --port 3000 -- --no-muon
```

`--no-muon` desativa apenas a preparação do ambiente de execução para desenvolvimento e a inicialização do muon em `vite dev`. Tem precedência sobre `muon({ open: true })`. Os demais recursos do plugin do muon para Vite continuam ativos, incluindo módulos virtuais, monitoramento e leitura da configuração do muon. As entradas de saída do muon em `.gitignore` também são atualizadas. O comportamento de `vite build` permanece igual.

Quando o script de `package.json` é igual a `"dev": "vite dev"`, o npm passa os argumentos para o Vite. Portanto, a execução será a seguinte

```console
npm run dev -- -- --no-muon
```

Se for necessário executar apenas o servidor Vite, pode-se incluir o nome do script no final dos argumentos.

```json
{
  "scripts": {
    "dev:vite": "vite dev --"
  }
}
```

```console
npm run dev:vite -- --no-muon
```

## Chave pluginAccess

`pluginAccess` tem a mesma estrutura de `plugin` em `muon.json` e permite substituir parte dessas configurações pelo Vite.
Se a opção for omitida, a configuração `plugin` do elemento `muon.json` será utilizada como está. Se a opção `plugin.mode` for omitida, ela será considerada como `"validate"`.
No modo `validate`, o `window.muon` não é exibido publicamente. As funções são chamadas a partir dos módulos virtuais que foram autorizados a serem importados. A verificação dos módulos é realizada durante o processo de compilação. No lado nativo, são verificadas as capacidades dos módulos e as funções de permissão. Não é possível evitar chamadas de funções provenientes de outros códigos que tenham obtido as mesmas capacidades na mesma página.
No Android, também é possível usar o modo validate. Para plugins externos, são necessárias bibliotecas e metadados compatíveis com o ABI específico do Android. As condições da página e as funções correspondentes têm restrições específicas do Android. [Configurações do Android](./android.md#importações-no-modo-validate)

```ts
muon({
  pluginAccess: {
    mode: "validate",
    pages: ["asset://main/**"],
    plugins: [
      {
        name: "internal",
        imports: [
          {
            sources: ["src/native/**"],
            allow: ["muon.executor.spawn"],
          },
          {
            packages: ["@example/trusted-muon-helper"],
            allow: ["muon.executor.spawn"],
          },
        ],
      },
    ],
  },
});
```

| Chave | Tipo | Valor padrão | Resumo |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `mode` | `"validate" \| "simple"` | `plugin.mode` | É o espaço de nomes dos plugins e o modo de exibição das funções. |
| `pages` | `readonly string[]` | `plugin.pages` | É uma lista de URLs que permitem acesso ao espaço de nomes de plugins e às funções disponíveis na página. |
| `plugins` | `readonly object[]` | `plugin.plugins` | É uma lista dos plugins que podem ser ativados, bem como da lista de plugins que têm permissão para serem importados. |
| `plugins[].name` | `string` | Nenhum | É o nome do plugin que será ativado. |
| `plugins[].allow` | `readonly string[]` | Nenhum | É a lista de permissões para as rotas de funções que são publicadas no modo `simple`. |
| `plugins[].imports` | `readonly object[]` | Nenhum | Lista de importações de capacidades permitidas para cada importador no modo `validate`. |
| `plugins[].imports[].sources` | `readonly string[]` | Nenhum | É o caminho relativo para o arquivo de importação, que se encontra na raiz do projeto Vite. |
| `plugins[].imports[].packages` | `readonly string[]` | Nenhum | É uma lista de nomes de pacotes NPM aos quais o importador pertence. |
| `plugins[].imports[].allow` | `readonly string[]` | Nenhum | É o caminho das funções de plugins que o importer permite. |

- Cada item é igual ao `plugin` do `muon.json`. Os valores padrão não definidos são aplicados aos respectivos itens do `muon.json`.

## Chave build

Se for especificado `build` e `false`, será executada apenas a construção normal do Vite. Além disso, a criação do diretório destinado à distribuição do muon será desativada.
Nessa situação, tanto `muon build` quanto `muon pack` também geram erros. Portanto, a construção do build para distribuição não acontece.
Se for especificado um objeto em `build`, então as opções adicionais podem ser passadas para a build do pacote muon que ocorre após `vite build`.
Se `build` for especificado como `true`, ou se for omitido, então será tratado como equivalente a `{}`.

Ao definir um serviço Node.js, os valores `muon build` e `muon pack` contêm o código do serviço e os pacotes de dependências necessários para sua execução. O script de inicialização, ao ser executado, verifica se o Node.js utilizado está na versão correta para cada serviço. [Configurações do serviço](./services.md)

| Chave | Tipo | Valor padrão | Resumo |
| :----------------- | :------------------ | :----------------------------- | :------------------------------------------------------------------------------ |
| `targets` | `readonly string[]` | Todos os dispositivos desktop como alvo | É uma lista dos IDs de destino públicos que são alvo da construção. |
| `allTargets` | `boolean` | `targets` Quando há omissão, o equivalente é `true`. | Trata-se de saber se os pacotes instalados conseguem construir todos os targets de desktop relacionados a eles. |
| `appName` | `string` | `name` de `package.json` | É o nome do arquivo do gerenciador de aplicativos. |
| `appId` | `string` | `name` de `package.json` | É o ID base do identificador do aplicativo em tempo de execução. No Windows Target, o valor `<appId>.<arch>` é inserido automaticamente. |
| `outputRoot` | `string` | `"."` | É um diretório pai que cria diretórios de saída, baseados nos objetos específicos. Exemplo: `dist-muon/linux-amd64/`. |
| `configPath` | `string` | Exploração automática | É o arquivo de configuração muon que é inserido no tempo de execução e no lançador. |
| `iconPath` | `string` | `muon.json` ou a ícone padrão de muon. | É um arquivo PNG que é utilizado como ícone estático. |
| `distributionFiles` | `readonly string[]` | `files` de `package.json` | É uma lista de arquivos que devem ser copiados e adicionados à diretoria onde eles devem ser distribuídos. |
| `windowsResource` | `object` | `windows.resource` | São os metadados de recursos que são inseridos no lançador do Windows, bem como no instalador/desinstalador do NSIS. |
| `windowsCodeSigning` | `object \| false` | `windows.codeSigning` | É um comando de sincronização de código externo para arquivos executáveis do Windows. |
| `linuxDesktop` | `object` | `linux.desktop` | Metadados relacionados à entrada do desktop Linux e aos ícones. |
| `packageDirectory` | `string` | Pacote muon já instalado. | É o diretório do pacote muon, que contém os arquivos `runtime/` e `native/`. |

- Se tanto `targets` quanto `allTargets` forem omitidos, o pacote muon já instalado gerará todos os targets de desktop correspondentes.
  Se `allTargets` for `true`, terá prioridade sobre `targets`.
  Em `targets`, é possível especificar qualquer um dos valores `linux-amd64`, `linux-armhf`, `linux-arm64`, `windows-i686`, `windows-amd64`, `android`.
- Se `appName` for omitido, então o valor será gerado a partir de `name`, que se encontra em `package.json`.
  Se não existir um `name`, então será utilizado o `muon-app`.
  Nos nomes dos pacotes com o atributo “scope”, utiliza-se o nome sem o “scope”. As letras que não podem ser usadas como nomes de lançadores são normalizadas para o valor `-`.
  No Windows Target, o caractere `.exe` é atribuído automaticamente.
- Mesmo quando `appId` é omitido, o ID da base ainda é gerado a partir de `name` localizado em `package.json`.
  `@scope/name` passa a ser `scope.name`, e os demais caracteres não permitidos são substituídos por `-`.
  No target Linux, os valores gerados são inseridos diretamente como `launcher.appId` no arquivo `muon-core`, juntamente com o script de inicialização.
  No Windows Target, `<appId>.amd64` será inserido em `windows-amd64`, e `<appId>.i686` será inserido em `windows-i686`.
- Se os caminhos relativos para `outputRoot` e `configPath` forem especificados, eles serão resolvidos como caminhos relativos a raiz do projeto Vite.
  Se `configPath` for omitido, o projeto Vite será explorado na ordem `muon.json5`, `muon.jsonc`, `muon.json`.
  Se o arquivo de configuração não existir, ele será considerado como sendo igual a `{}`.
- {Os `iconPath` são resolvidos como caminhos relativos a raiz do projeto Vite.}
  `windowsResource.iconPath` e `linuxDesktop.iconPath` são override que se aplicam apenas aos respectivos alvos.
- Se `distributionFiles` for omitido, então `files` encontrado em `package.json` será utilizado como uma lista de candidatos.
  Quando especificado, o valor de `package.json` terá prioridade sobre o valor de `files`. Um array vazio será tratado como um arquivo adicional.
  Os caminhos candidatos aceitam apenas caminhos relativos. Caminhos absolutos não podem ser utilizados.
  Geralmente, apenas os arquivos são copiados. O local de destino da cópia é o diretório de distribuição do destino específico, que está localizado em `basename`.
  Os diretórios, os glob e o npm não são incluídos ou excluídos de forma implícita.
  Os arquivos que estão sob o caminho `asset.sourcePath`, bem como os arquivos `node_modules` e `.git`, além do diretório de distribuição do destino de saída, são excluídos.
  Se houver vários candidatos que serão copiados para o mesmo `basename`, isso causará um erro.
- Quando a versão de desktop é construída usando a extensão Vite, o caractere `build.outDir` é utilizado como fonte dos recursos. Além disso, os recursos contidos no arquivo ZIP recebem o prefixo `main/`.
  Portanto, os ativos criados após o processo de construção podem ser acessados a partir do valor `asset://main/`.
- `windowsResource` aceita as mesmas chaves de `windows.resource` em `muon.json` e tem a mesma prioridade das opções `--windows-*` da CLI.
- `windowsCodeSigning` aceita as mesmas chaves de `windows.codeSigning` em `muon.json`. O valor `false` desativa as configurações de assinatura de `muon.json`.
- `linuxDesktop` aceita as mesmas chaves de `linux.desktop` em `muon.json` e tem a mesma prioridade das opções `--linux-*` da CLI.

> Nota: No caso de `packageDirectory`, trata-se de parâmetros utilizados para testes e validação de pacotes.
> A explicação será omitida.

## Criar uma AppImage

No comando `vite build`, é criado o diretório destinado à distribuição do projeto. Se você deseja criar um arquivo de execução único para Linux, chamado AppImage, execute o seguinte comando na raiz do projeto.

```bash
npx muon pack --type appimage --target linux-amd64
```

O `muon pack` lê as configurações relacionadas ao muon de `vite.config.*`. Em seguida, o processo executa as etapas necessárias para gerar um arquivo em formato AppImage, a partir da versão Vite. Não é necessário realizar o preparo prévio do `vite build`. O formato de distribuição é definido através da opção `--type` do CLI. O plugin Vite não possui opções para definir o formato de distribuição, como `type` ou `pack`.

Se você deseja registrar o script npm, adicione os seguintes elementos em `scripts` dentro de `package.json`.

```json
{
  "scripts": {
    "pack:appimage": "muon pack --type appimage --target linux-amd64"
  }
}
```

É possível executá-lo no arquivo `npm run pack:appimage`. Para definir o local de saída e as especificações necessárias para ARM, consulte o arquivo [Criar e executar uma AppImage](./muon-cli-advanced-topics.md#criar-e-executar-uma-appimage).
