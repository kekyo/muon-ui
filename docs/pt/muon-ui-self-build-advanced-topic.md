# Compilação do muon-ui a partir do código-fonte

Instale os pacotes necessários.

```bash
apt-get update
apt-get install -y \
  build-essential ca-certificates cmake curl dbus file g++-mingw-w64 \
  git libasound2-dev libdrm-dev libgbm-dev libgtk-3-dev \
  libnss3-dev libxss-dev ninja-build wine xvfb
apt-get install -y \
  nodejs npm
```

- O Node.js foi testado com sucesso no versão 24. Também pode ser instalado a partir do [nvm](https://github.com/nvm-sh/nvm).

Para a construção e os testes completos do dispositivo muon, que inclui componentes Android, são necessários o JDK 17 a 25, além do Android SDK. Foi testado com o JDK 25.0.3. Após executar o [Preparação do aplicativo para Android](./android.md#pré-requisitos), adicione o NDK e o CMake, que são necessários para criar os componentes nativos do dispositivo. Para os usuários normais do aplicativo muon, essa funcionalidade adicional não é necessária.

```bash
android --sdk="$ANDROID_HOME" sdk install ndk/29.0.14206865 cmake/4.1.2
```

## Organização do código-fonte

As funções de execução estão localizadas em `core/`. As funções relacionadas à interação com o CLI e com o Vite, bem como as funções de compilação e distribuição dos aplicativos, estão localizadas em `ui/`. Cada um dos `common/` representa processos comuns, enquanto `cef/` e `android/` representam processos específicos do backend. Os testes, por sua vez, estão localizados nos níveis `common-test/`, `cef-test/` e `android-test/`, que são os mesmos níveis da implementação.

No `builder/`, existem as ferramentas de desenvolvimento nativas; no `node/`, há o código utilizado para executar os serviços baseados em Node.js. O código-fonte do pacote npm `muon-ui`, destinado aos usuários, está localizado na pasta `ui/`.

## Compilar e testar

```bash
npm install
npm run build
npm run test
```

O muon é iniciado na página de depuração.

```bash
npm run dev
```

## Testes em dispositivos Android

O teste completo inclui a criação do arquivo APK e a realização de verificações estáticas. As verificações no dispositivo devem ser realizadas após a conexão via ADB. O emulador utiliza as versões API 37, x86_64, com um tamanho de 16 KiB. Já o Pixel 6 utiliza as versões API 37, arm64-v8a, com um tamanho de 4 KiB.

```bash
ANDROID_SERIAL=emulator-5556 npm run test:android --workspace muon-android-tester
ANDROID_SERIAL=your-pixel6-serial npm run test:android:pixel6 --workspace muon-android-tester
```

Os aplicativos independentes que utilizam apenas os materiais distribuídos pelo npm devem ser testados em relação a aspectos como a CLI pública / Vite, assinatura, armazenamento, reinício e manutenção dos dados após atualizações. O aplicativo de teste específico para o dispositivo, chamado `dev.muon.e2e.publicconsumer`, será recriado para fins de verificação.

```bash
npm run build --workspace muon-ui
mkdir -p .run/android-e2e
npm pack --workspace muon-ui --pack-destination .run/android-e2e
ANDROID_SERIAL=your-device-serial node ui/android-test/test-packaged-application.mjs .run/android-e2e/muon-ui-0.0.1.tgz
```

O nome do arquivo TGZ deve ser correspondente à versão real do software. Se for necessário adicionar o caractere `--plugins`, então, primeiro, deve-se gerar a placa de teste com o caractere `npm test --workspace muon-android-tester`. O resultado será armazenado no arquivo `core/android-test/.build/plugins/<abi>/`. Se for utilizado o caractere `--validate`, a verificação de permissões no modo validate também será executada. No ambiente de CI, o mesmo aplicativo independente será testado em um emulador de 16 KiB.

## Testes de ponta a ponta dos binários do Windows

Para o teste e2e do binário do Windows, é necessário utilizar uma máquina com Windows 11 (amd64), que tenha o agente remoto [agent-rover](https://github.com/kekyo/agent-rover/) habilitado. Também é possível utilizar máquinas virtuais. O Node.js também é necessário para a conexão com o agente. O teste foi realizado com o Node.js 24. Após a instalação, é necessário reiniciar o agente “agent-rover” e atualizar o novo caminho de execução do programa.

Para a conexão, utilizamos as configurações padrão do “agent-rover” 0.11.0. Seguindo as instruções de [Configurações de conexão no documento de instruções da fórmula](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#接続設定ファイル), registre o destino de conexão no diretório home do usuário que iniciará o teste, no diretório `~/.agent-rover`. Se o destino já estiver registrado, não é necessário copiar o host e o token para as variáveis de ambiente.

Por favor, prepare também o agente do lado do Windows com a versão 0.11.0. Nas atualizações a partir da versão 0.10.0, é necessário encerrar o agente no Windows, substituir os arquivos distribuídos e reiniciar o sistema. Por favor, consulte o documento [instruções oficiais de atualização](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#windows-エージェントの更新) para mais detalhes.

Este é um exemplo de arquivo de configuração.

```ini
[win11]
test-agent.example.com=<access-token>
```

Com o comando `npm test` normalmente, também são realizados testes de tela no Windows i686・amd64, além de testes no próprio dispositivo onde o instalador será executado. Os comandos que permitem a realização apenas de testes em máquinas reais são os seguintes

```bash
npm run test:windows-e2e --workspace muon-core-tester
npm run test:windows-nsis-e2e --workspace muon-ui
```

Por padrão, será utilizada a seção `win11`. Se você desejar escolher outra seção, especifique isso no comando, utilizando valores como `MUON_E2E_AGENT_SECTION=vm`. A seleção do destino de conexão e a repetição dos tentativas são feitas pelo SDK. O SDK prioriza o arquivo `.agent-rover` localizado na diretório de trabalho durante a execução. Portanto, se você deseja colocar arquivos com o mesmo nome no workspace do npm, preste atenção à ordem de prioridade das configurações.

Quando não houver arquivos de configuração, ou quando o SDK não consegue estabelecer conexão, será exibida uma mensagem de erro e o teste no dispositivo real será cancelado. Erros durante o processo de compilação, transferência ou verificação após a conexão também serão considerados como falhas no teste. Durante o processo de compilação local e ao final de cada suíte, a conexão com o dispositivo real é liberada.

A diretório de trabalho no hardware pode ser alterado em `MUON_E2E_REMOTE_WORK_DIR`. Se o Node.js não estiver na PATH do hardware, os arquivos de execução utilizados nos processos de teste podem ser especificados em `MUON_E2E_REMOTE_NODE_PATH`. Os testes de tela verificam automaticamente as rotas de comunicação IPv4 para CDP e HTTP. Em redes onde é necessário especificar um destino diferente para o servidor HTTP, pode-se usar `MUON_E2E_REMOTE_HTTP_HOST`.

## Geração de pacotes

```bash
# Prerequisities
sudo apt-get install -y podman
sudo podman run --rm --privileged docker.io/multiarch/qemu-user-static --reset -p yes

# Verify QEMU is working:
podman run --rm --platform linux/arm64 docker.io/library/debian:trixie-slim uname -m
# Should output: aarch64
```

Antes de gerar o pacote, é necessário preparar as imagens de contêineres para a construção do aplicativo. Nessa etapa, são realizadas as construções nativas do aplicativo.
Para que as dependências necessárias para a verificação da plataforma possam ser incluídas nos imagens do Podman, para cada destino específico, é necessário realizar a geração de pacotes sempre que necessário.
É possível reduzir o tempo necessário para instalar os pacotes apt dentro de cada contêiner.

```bash
# Build prerequisite images
./prereq.sh
```

Em seguida, os comandos seguintes são utilizados para compilar todos os binários necessários para todas as plataformas, e para gerar os pacotes NPM.

```bash
npm run pack
```

O ponto de entrada para a geração do pacote é `build_package.sh`. Se você deseja passar as opções de geração diretamente, por favor, execute `build_package.sh`.

- Para construir e testar o código nativo para todas as arquiteturas que são suportadas, leva muito tempo – pode levar até 30 minutos ou mais.

### Compilação de referência para Linux e dependências

Os arquivos distribuídos pelo Linux são compilados no container do Debian 12, criado pelo `prereq.sh`. São utilizados o GCC 12 e o `scripts/linux-baseline.Containerfile`, que definem o ambiente necessário para a utilização das bibliotecas compartilhadas. GTK e GLib são vinculados aos pacotes do sistema dentro do container. Durante a execução, as bibliotecas compartilhadas são utilizadas como parte do sistema. Não há necessidade de adicionar bibliotecas relacionadas ao GTK, módulos de entrada, leitores de imagens ou dados de configuração aos arquivos distribuídos.

Se você atualizar o CEF ou o ambiente de referência, seja necessário criar novas imagens e materiais de distribuição. Se você quiser verificar apenas o amd64, basta adicionar o caractere `--arch amd64` a ambos os comandos.

```bash
bash prereq.sh --force
bash build_package.sh --target dist
```

No `core/cef/dist-linux-*/linux-dependencies.json` de cada objeto, são salvos os arquivos que contêm informações sobre o CEF utilizado no build, as requisições das bibliotecas necessárias, as condições de ambiente de referência, bem como as dependências relacionadas ao arquivo .deb. O arquivo `.json.txt` da mesma localização é a versão legível do mesmo conteúdo. Se, durante o processo de construção, não for possível resolver os símbolos de requisição e as bibliotecas necessárias, então o projeto falhará.

Essas informações de dependência são registradas em `ui/dist/runtime/<target>/`. Quando o aplicativo é compactado, não é necessário recuar o CEF, pois essas informações e os componentes nativos do próprio aplicativo são utilizados para gerar as requisições necessárias. Além disso, mesmo que as políticas de seleção do CEF durante a execução sejam alteradas, o CEF utilizado na análise dos dados não mudará.

As verificações realizadas antes da distribuição do NPM, bem como a geração de arquivos no formato AppImage, deb ou tar.gz a partir de aplicativos independentes, podem ser verificadas com os seguintes comandos. Após a construção do build para um único objeto, é necessário especificar `linux-amd64` no final do comando de verificação.

```bash
npm run verify:package-runtime --workspace muon-ui
mkdir -p .run/linux-package-check
npm pack --workspace muon-ui --ignore-scripts --pack-destination .run/linux-package-check
node ui/cef-test/test-packaged-appimage.mts .run/linux-package-check/muon-ui-0.0.1.tgz linux-amd64 linux-armhf linux-arm64
```

O nome do arquivo TGZ deve corresponder à versão real do software. Este teste consiste em instalar os arquivos NPM em um diretório temporário, e gerar os três formatos necessários a partir da CLI pública. É necessário verificar se o arquivo incluído contém as licenças, informações sobre dependências e o CEF. A ferramenta de criação de AppImage verifica e armazena as hashs dos arquivos. No ambiente de CI, o mesmo teste é executado a partir da construção padrão amd64. O `npm test` normal também realiza verificações no build de desenvolvimento. Portanto, antes de criar o NPM, é necessário concluir o processo de preparação do arquivo de distribuição para uso em estágio.
