# Primeiros passos com o muon

Estas instruções se aplicam ao Linux e ao Windows. Para configurar o Android e gerar o APK, consulte [Compilar e distribuir aplicativos Android](./android.md).

Vamos criar nosso primeiro aplicativo com o muon.
É fácil criar um aplicativo muon do zero ou converter um aplicativo web existente em um aplicativo muon.

Para ver como funciona, comece com um projeto web comum.
Crie o projeto “my-muon-app” como de costume, a partir de um [modelo do Vite](https://vite.dev/guide/).

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

Aqui escolhemos React com TypeScript. Você pode escolher outra opção.
Recomendamos o uso de TypeScript. Veremos o motivo adiante.

Execute os comandos a seguir para instalar os pacotes necessários e iniciar o aplicativo.

```bash
cd my-muon-app
npm install
npm run dev
```

Quando o servidor do Vite iniciar, clique no link exibido para abrir a página no navegador.
Até aqui temos um projeto Vite padrão, sem o muon.

Adicione o muon ao projeto em duas etapas.

1. Instalar o pacote do muon
2. Configurar o plugin do muon para Vite

É só isso. As duas etapas são simples.

## Instalar o pacote do muon

O pacote muon (nome oficial: `muon-ui`) será instalado em `devDependencies`.

```bash
npm install -D muon-ui
```

O pacote muon contém os seguintes elementos

- muon CLI
- muon Vite plugin
- Definições de tipos em TypeScript para os plugins incluídos no muon
- Conjunto de binários de muon, por plataforma

O CEF é obtido a partir dos servidores CDN oficiais, quando necessário. Quando um serviço Node.js é definido no aplicativo da área de trabalho, o muon também obtém o runtime Node.js do site de distribuição oficial.

## Configurar o plugin do muon para Vite

Basta instalar o pacote muon, e praticamente todas as preparações estarão concluídas. No entanto, é necessário ativar a extensão Vite do muon, para que seja possível utilizar o HMR (Hot Module Replacement) e construir o aplicativo com o muon.

Para quem não conhece o HMR, é fácil explicar que, durante o processo de desenvolvimento, o Vite funciona como um servidor simulado. Isso permite que as páginas sejam exibidas no navegador. Além disso, quando as páginas são editadas, as alterações são atualizadas quase em tempo real.
Em outras palavras, é uma funcionalidade muito útil, que permite visualizar automaticamente o resultado da edição.

O plugin Vite do muon é compatível com o HMR. Ela permite que o muon seja iniciado em vez do navegador, permitindo que o HMR funcione dentro do aplicativo muon.
Para tornar isso eficaz, é necessário adicionar o seguinte código ao `vite.config.ts`

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // Plugin do React
    muon(),   // Adicione o plugin do muon
  ],
})
```

Por favor, adicione a função `muon()` à matriz `plugins` como argumento da função `defineConfig()`. Com isso, os plugins muon e Vite serão ativados. Com isso, a preparação está concluída.

Finalmente, vamos iniciar o funcionamento do muon.

```bash
npm run dev
```

Assim, a janela do muon e sua página deverão ser exibidas!

![Get started](../../images/get-started.png)

Por favor, altere o código-fonte da página. Verifique se o HMR funciona normalmente, ou seja, se a página é exibida da mesma maneira no navegador.
Por exemplo, se a linha contendo `<h1>Get started</h1>` dentro de `src/App.tsx` for substituída por `<h1>Get started with muon!</h1>` e salva, então, sem necessidade de reiniciar o programa, a exibição na janela muon também será alterada instantaneamente.

Clique no botão “Count is 0” no centro da página e confira se a contagem aumenta.
Com isso, podemos confirmar que o React do template Vite está funcionando corretamente.

Se você clicar em um botão como “Explore Vite”, verá uma nova janela com uma página um tanto decepcionante.

![Forbidden](../../images/forbidden.png)

Isso confirma que a lista de permissões do muon está filtrando o acesso à rede.
Esse botão tenta exibir o site oficial do Vite (`https://vite.dev/`). No entanto, por padrão, no muon, o acesso é permitido apenas aos recursos locais. Portanto, o acesso aos outros conteúdos do site é bloqueado.
A maneira de definir essa lista branca será explicada em um capítulo separado.

Pressione `F12` para abrir o muon DevTools.

![muon DevTools](../../images/devtools.png)

O CDP (Chrome DevTools Protocol) também está habilitado. Você pode controlar o aplicativo com o Playwright ou depurá-lo no VS Code. Veja mais detalhes no capítulo sobre o DevTools.

O comando `Ctrl+F12` permite que o muon seja reiniciado através do processo de reciclagem. A reinicialização do processo de reciclagem pode ser utilizada quando são realizadas alterações no arquivo `muon.json`, ou outras atualizações que não podem ser refletidas pelo HMR.

## Compilação para distribuição

Quando a implementação do aplicativo muon estiver praticamente concluída, surge a questão de como distribuir esse aplicativo entre os usuários.
Se você usar o muon, será fácil criar os arquivos necessários para a distribuição do aplicativo. No entanto, antes disso, é preciso adicionar o nome do aplicativo, as informações de crédito, etc.

Esses elementos são, seguindo as convenções dos pacotes NPM. Se forem especificados como `package.json`, isso será refletido no resultado final.
Por exemplo

```json
{
  "name": "my-muon-app",
  "version": "0.1.0",
  "description": "First time muon app.",
  "files": [
    "README.md",
    "LICENSE",
    "dist"
  ],
  // :
  // :
}
```

Ao descrever o aplicativo como mencionado acima, é possível refletir o nome, a versão e a descrição do aplicativo muon.

Se for especificado um arquivo normal para `files`, os arquivos que atendem às condições serão copiados para a pasta de distribuição.
No exemplo acima, estão incluídos os valores `README.md` e `LICENSE`.
Os caminhos que foram resolvidos como sendo ativos, como mostrado em `dist`, são excluídos da lista de objetos a serem copiados.

Quando tudo estiver pronto, basta executar o comando `npm run build`. Assim, após a construção normal do Vite, será criado também o diretório destinado à distribuição do muon.

```bash
npm run build
```

> Nota: Este é um outro nome para o `vite build`, que está definido no `scripts` do `package.json`.

Os arquivos gerados no `build.outDir` do Vite são agrupados em `assets.zip`.
Quando um serviço Node.js é definido, o código do serviço e os pacotes de dependências são enviados para a diretório de distribuição. Na primeira inicialização no local de distribuição, o launcher muon prepara o Node.js necessário para que cada serviço funcione corretamente, de acordo com as condições de versão exigidas.
Por padrão, todos os destinos da área de trabalho são compilados e gerados no diretório `dist-muon/`.

```text
dist-muon/
├── linux-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-arm64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-armhf/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── windows-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project.exe
└── windows-i686/
    ├── assets.zip
    ├── :
    └── vite-project.exe
```

Se você deseja especificar detalhadamente os alvos e os destinos de saída do processo de construção, isso pode ser feito através do parâmetro `build` do plugin Vite.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({
      build: {  // Especificação das opções de construção
        targets: ['linux-amd64', 'windows-amd64'],
        iconPath: 'icons/app.png',
        distributionFiles: ['README.md', 'LICENSE'],
        linuxDesktop: {
          name: 'My App (linux)',
        },
        windowsResource: {
          productName: 'My App (windows)',
        }
      },
    }),
  ],
});
```

Os destinos da área de trabalho que podem ser especificados em `build.targets` são os seguintes

- Target em Linux: `linux-amd64`, `linux-armhf`, `linux-arm64`
- Windows Target: `windows-i686`, `windows-amd64`

Por padrão, o nome do arquivo de execução da aplicação é gerado a partir do `name` dentro do `package.json`. No caso de o nome do pacote ser um nome com escopo, utiliza-se o nome sem o escopo.
Além disso, se for colocado um arquivo PNG como ícone em `build.iconPath`, esse arquivo funcionará como ícone do aplicativo muon.
Se for especificado `build.distributionFiles`, então ele será priorizado em relação ao `files` de `package.json`. Se for especificado um array vazio, então não será realizada nenhuma cópia adicional.
Como no exemplo acima, é possível adicionar especificações específicas para os targets Linux ou Windows.

## Geração de pacotes

O muon também permite a criação de pacotes de distribuição, como instalações e arquivos de armazenamento.

Se a preparação da versão para distribuição do trecho anterior estiver concluída, basta executar o comando `muon pack`.

```bash
npx muon pack
```

> Se for difícil se lembrar disso, então pode-se adicionar um item com o valor `pack` ao elemento `scripts` que está dentro do elemento `package.json`. Eu faço isso assim :)

O `muon pack` utiliza a mesma sequência de construção que o `muon build` para gerar o diretório de distribuição. Depois, os pacotes são compactados de acordo com o formato especificado.

- Se o plugin do muon para Vite estiver presente, o comando executa `vite build` para gerar o aplicativo muon.
- Quando o plugin muon Vite não está disponível, o valor `vite build` não é executado. Em vez disso, os ativos já existentes são utilizados.

Em seguida, os arquivos são enviados para o arquivo `artifacts/`, de acordo com o formato especificado.
Os arquivos de trabalho gerados durante a criação do pacote, como a árvore de pacotes de `deb` e o script `.nsi` de `nsis`, são criados sob a pasta `.muon/pack/`.

Quando se executa o `muon pack` na configuração padrão, o pacote é gerado para todos os destinos de área de trabalho.
A seguir, são apresentados exemplos de especificações de opções

```bash
npx muon pack --target windows
npx muon pack --target amd64
npx muon pack --type tgz
npx muon pack --type nsis
npx muon pack --type appimage --target linux-amd64
npx muon pack --target linux-amd64 --type tgz,deb
npx muon pack --target windows-amd64 --type nsis
```

- O alvo pode ser especificado como `--target` ou `--all`. Se não for especificado, será utilizada a configuração `build` do plugin Vite.
  Se o plugin do muon para Vite não estiver presente ou se nenhum destino tiver sido especificado, todas as plataformas de desktop serão consideradas para o empacotamento.
  Além do nome completo do target, também é possível especificar os nomes das plataformas `linux`, `windows`, bem como os nomes da arquitetura `amd64`, `arm64`, `armhf`, `i686`.
- `--type` pode ser especificado como `zip`, `tgz`, `tar.gz`, `deb`, `appimage`, `nsis`, ou pode ser indicado como vários elementos separados por vírgulas.
  Quando há omissão, todos os valores `zip`, `tgz`, `deb`, `appimage`, `nsis` são considerados.
- O `zip` pode ser usado apenas em sistemas Windows. Trata-se de um arquivo ZIP portátil que contém todos os diretórios `<packageName>/<target>`.
- `tgz` ou `tar.gz` podem ser utilizados apenas no target Linux. Trata-se de um arquivo tar compactado em formato gzip, que contém todos os diretórios `<packageName>/<target>`.
  `tgz` é outro nome para `tar.gz`. O nome do arquivo de saída é sempre `*.tar.gz`.
  Os dispositivos portáteis não incluem o CEF Binary e o próprio runtime do Node.js. Na primeira inicialização, o CEF é instalado diretamente no diretório `<packageName>/<target>`, e, se necessário, o runtime do Node.js é instalado no diretório `runtimes/node/`.
  O perfil também utiliza o arquivo `profile/`, que se encontra no mesmo diretório.
- `appimage` é um arquivo de execução único, destinado ao ambiente Linux. Ele é enviado para `artifacts/<packageName>-<version>-<target>.AppImage`.
  O CEF é obtido na primeira inicialização do programa. Para saber mais sobre o ambiente de desenvolvimento e como iniciar o programa, consulte o conteúdo em [Criar e executar uma AppImage](./muon-cli-advanced-topics.md#criar-e-executar-uma-appimage).
- O `deb` pode ser usado apenas em sistemas baseados em Linux. É necessário que o `dpkg-deb` esteja na PATH do ambiente de execução.
  No Debian/Ubuntu, a instalação pode ser feita através do arquivo `sudo apt install dpkg-deb`.
- `nsis` pode ser usado apenas em sistemas Windows. É necessário que `makensis` esteja na PATH do ambiente de execução.
  No Debian/Ubuntu, a instalação pode ser feita através do arquivo `sudo apt install nsis`.
  No ambiente Windows, é possível baixar o arquivo a partir de [Nullsoft Scriptable Install System](https://nsis.sourceforge.io/Main_Page).
- As combinações que não correspondem à forma especificada e ao alvo são ignoradas. Apenas as combinações válidas são geradas.
  Por exemplo, o valor `muon pack --type nsis` gerará apenas o NSIS para o target Windows. Já o target Linux não será gerado.
- As opções CLI podem ser especificadas da mesma forma que os valores `--icon`, `--windows-icon`, `--linux-desktop-id`, etc., que são indicados por `muon build`.
  `packageName`, `version`, `description`, `author` podem ser utilizados como valores padrão para `package.json`. Esses valores também podem ser alterados por meio das opções da CLI.
- No `muon pack`, o valor especificado em `--package-version` também é utilizado como um fallback para o valor `package.json.version`, relacionado à versão do recurso no Windows.
  Por exemplo, quando se deseja aplicar uma versão derivada do Git a partir da versão [screw-up](https://github.com/kekyo/screw-up/), isso pode ser especificado como `npx muon pack --package-version "$(screw-up format -e '{version}')"`.

---

## Mais detalhes sobre a arquitetura do muon

Até agora, creio que a essência da implementação do aplicativo muon tenha sido explicada de maneira clara.
Os leitores que estão lendo este texto provavelmente já tiveram contato com o Electron. Por isso, vou explicar brevemente as diferenças na estrutura interna dos dois.

A diferença decisiva está no ponto de partida do código da aplicação, descrito pelos desenvolvedores, e na camada responsável por gerenciar o ciclo de vida da interface do usuário.

- O Electron herda de [O modelo de múltiplos processos do Chromium](https://www.electronjs.org/docs/latest/tutorial/process-model).
  Os pontos de entrada preparados pelos desenvolvedores são executados no processo principal do ambiente Node.js. Nesse processo, é criado o arquivo `BrowserWindow`, que carrega a página para o processo renderer do Chromium.
  O JavaScript dentro da página é, normalmente, relacionado ao IPC API, que é exibido por meio do preload script. Esse IPC API se conecta ao main process.
- Na versão de desktop do muon, o processo muon-core é responsável por inicializar o CEF.
  O processo de renderização do navegador CEF gerencia o ciclo de vida da aplicação, as janelas e o código que faz parte da plataforma muon. O principal ponto de partida para o desenvolvimento da aplicação é a página que é carregada pelo processo de renderização do CEF.
  As funções do plugin muon são disponibilizadas como APIs assíncronas, que utilizam o CEF IPC para se comunicar com o sistema.
- Na área de trabalho, o [Serviços Node.js](./services.md) pode ser executado em um processo separado. A partir da página, é possível chamar os métodos fornecidos pelo serviço.

Electron:

```mermaid
flowchart LR
  Main["Main process<br/>Node.js + Electron APIs"]
  Renderer["Chromium renderer process(es)<br/>Page JavaScript"]
  Main -->|"Create BrowserWindow<br/>and load pages"| Renderer
  Main <-->|"IPC, usually exposed through preload"| Renderer
```

muon（Linux・Windows）

```mermaid
flowchart LR
  subgraph Browser["CEF browser process"]
    Core["muon core<br/>C++ / CEF"]
    Runtime["muon plugin runtime"]
    Core --- Runtime
  end
  subgraph Renderers["CEF renderer process(es)"]
    Page["Application page<br/>JavaScript"]
  end
  Core -->|"Create window and load page"| Page
  Page <-->|"CEF IPC / asynchronous facades"| Runtime
```

Do ponto de vista dos desenvolvedores, o principal ponto de partida para o aplicativo muon é a página que é carregada. Portanto, é possível utilizar os mesmos métodos de desenvolvimento utilizados em aplicações web comuns baseadas em Vite ou React.
Internamente, as configurações, a lista de permissões e o processo de inicialização dos plugins são realizados antes da criação das janelas. No entanto, os desenvolvedores não precisam implementar esses processos como parte do JavaScript utilizado no processo principal do aplicativo.
Com o modelo central desta página, quem já tem conhecimento sobre desenvolvimento de aplicativos web poderá começar a desenvolver aplicativos baseados no framework muon.

Isso não significa que todas as operações precisam ser implementadas no JavaScript dentro da página.
Por exemplo, a obtenção e armazenamento de dados pode ser feito por meio de APIs da Web remota, [Serviços](./services.md), ou por meio de programas externos, [plugins do muon](./muon-plugin-develop.md).

- Considere se a implementação deve ser feita como serviços em nuvem ou como APIs da Web, em máquinas virtuais hospedadas.
- Nos serviços Node.js no desktop, é possível utilizar os módulos padrão do Node.js e os pacotes fornecidos pelo npm.
- Ao usar [`muon.executor` Plugins](./muon-built-in-plugin-reference.md), é possível chamar programas externos para que eles realizem as operações necessárias.
- Além disso, se você deseja combinar as funcionalidades nativas do sistema operacional de maneira mais eficiente, também é possível implementar o plugin muon.
