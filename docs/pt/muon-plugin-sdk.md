# Desenvolvimento de plugins externos com o SDK independente e distribuição pelo npm

Ao adicionar `muon-plugin-sdk` como uma dependência de desenvolvimento, é possível criar plugins em C/C++ sem precisar obter o repositório do muon-ui. O CEF para Linux, Windows e Android utiliza o mesmo ABI de C. As permissões de registro e acesso aos dados são definidas no arquivo `muon.json` do aplicativo.

Ao implementar o serviço, é possível gerar um modelo específico em `init --kind service`. Para informações sobre a API TS para o QuickJS, a comunicação com a tela, e as chamadas nativas a partir do serviço, consulte [Serviços em segundo plano](services.md).

## Seu primeiro plugin

O processo é executado no diretório do aplicativo. Os padrões utilizados são C++20 e cardio. Além disso, são utilizados os comandos Make e pkg-config. O SDK deve ser da mesma versão que o muon-ui.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

O `plugin.cpp` gerado será publicado como `muon.counter.increment`. No JavaScript, o `Promise<number>` é retornado. Além disso, são implementados os callbacks de conclusão e de execução assíncrona do cardio. Se escolher o C99, basta adicionar `--language c` ao `init`. Na versão em C, o cardio não é vinculado, e o callback de conclusão é utilizado. Para informações sobre inicialização, metadados de tipo e propriedades dos valores, consulte [Descrição do plugin ABI](muon-plugin-develop.md).

## Verificar e instalar os pré-requisitos

O sistema operacional padrão do host de desenvolvimento é o Linux. Para o Windows, utiliza-se o MinGW; para o Android, utiliza-se o NDK. O `doctor` inclui as ferramentas necessárias para a linguagem e o modo de compilação escolhidos. Além disso, é necessário inserir os links relacionados às diferentes áreas de aplicação dentro do SDK. Também é preciso verificar as bibliotecas relacionadas a sysroot e pkg-config. Os itens que estão em falta são listados em um único lugar. Além disso, são fornecidos instruções sobre como executar os comandos necessários ou como obter informações detalhadas nos documentos oficiais. Quando o processo de construção é iniciado, também é realizada a mesma verificação.

| Coisas necessárias | Exemplo de instalação no Debian e Ubuntu ou instruções de configuração |
| --- | --- |
| Node.js | Utilize a versão compatível indicada no arquivo package.json do SDK. É possível usar o Node.js 24. |
| Make・pkg-config・GCC | `sudo apt install build-essential pkg-config` |
| Biblioteca de desenvolvimento para Linux, em linguagem C++, e com o nome cardio. | `sudo apt install libglib2.0-dev`. É necessário o GIO 2.74 ou posterior. |
| Construção do CMake de forma independente | `sudo apt install cmake`. Use o CMake 3.24 ou posterior. |
| Windows i686・amd64 | `sudo apt install mingw-w64` |
| Cross-compiler para Linux armhf e arm64 | `sudo apt install g++-arm-linux-gnueabihf g++-aarch64-linux-gnu` |
| Android | Execute `sdkmanager "ndk;29.0.14206865"` com o Android command-line tools e configure `ANDROID_HOME`. |

Existem detalhes relacionados a [Introdução ao Node.js](https://nodejs.org/en/download), [Condições de compilação do GLib](https://docs.gtk.org/glib/building.html), [CMake](https://cmake.org/download/), [MinGW-w64](https://www.mingw-w64.org/getting-started/) e [Introdução ao NDK](https://developer.android.com/studio/projects/install-ndk). Os comandos de diagnóstico não permitem a instalação ou o consentimento com relação às licenças necessárias.

```bash
npx muon-plugin doctor --target windows-amd64 --language c
npx muon-plugin doctor --target android-arm64-v8a --android-sdk-path "$ANDROID_HOME"
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64 --json
```

Em Crossville, as bibliotecas do GLib, que são destinadas aos hosts, não são consideradas como bibliotecas de destino. Em vez disso, são criadas bibliotecas de desenvolvimento específicas para essas CPUs. O local onde essas bibliotecas serão instaladas pode ser especificado por meio de `--sysroot` ou `--pkg-config-directories`. Se necessário, os parâmetros do compilador podem ser especificados por meio de `--cc` e `--cxx`. Os parâmetros do compilador não estão incluídos nessas opções.

```bash
npx muon-plugin doctor --target linux-arm64 --sysroot /opt/sysroots/arm64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-arm64 --sysroot /opt/sysroots/arm64
```

Se as bibliotecas externas também forem incluídas no diagnóstico, então as instruções sobre como utilizá-las devem ser especificadas no parâmetro `packages` das configurações de build. Por favor, peça ao desenvolvedor da biblioteca que especifique um método de introdução adequado para o ambiente em questão. Trata-se de uma configuração para verificar a existência do arquivo em questão. As configurações reais relacionadas aos links são definidas separadamente, por meio de ferramentas como Make ou CMake.

```json
{
  "packages": [
    {
      "name": "libexample >= 1.0",
      "install": "Install libexample-dev for the selected target architecture.",
      "documentation": "https://example.org/libexample/install"
    }
  ]
}
```

Para aplicações que utilizam apenas os plugins NPM prontos para uso, não são necessários o SDK, o compilador e o NDK relacionados aos plugins. Para criar um APK para Android, é necessário o uso do JDK especificado pelo muon-ui, além do [Ambiente para uso do aplicativo](android.md), que inclui os recursos do Android SDK.

## Escolher a plataforma de destino

| Item | Nomes dos alvos do SDK |
| --- | --- |
| CEF / Linux | `linux-amd64`, `linux-armhf`, `linux-arm64` |
| CEF / Windows | `windows-i686`, `windows-amd64` |
| Android | `android-arm64-v8a`, `android-x86_64` |

Na seção `targets` do plugin, deve-se descrever os objetos que serão fornecidos. Se os objetos solicitados durante a construção do aplicativo não resultarem em produtos, ocorrerá um erro. Se for definido `build` para cada objeto, dentro do mesmo diretório de saída, os produtos podem ser agrupados no mesmo `muon-plugin.json`. Se for necessário mudar para nomes ou catálogos de funções diferentes, use os novos destinos de saída.

Em C++, utiliza-se o mesmo header, definições e bibliotecas compartilhadas que o cardio. O cardio incluído no SDK é apenas para fins de linkagem; nos aplicativos, utiliza-se o muon como motor de execução. Não se deve incluir diferentes versões do cardio ou motores de execução C++ como plugins. O SDK faz a correspondência entre o ABI e os identificadores de header do cardio. No entanto, não é garantida a compatibilidade binária entre compiladores diferentes ou com futuros SDKs.

O nível mínimo padrão do Android é o API 24. As plugins e serviços nativos que utilizam os novos APIs do NDK devem especificar o nível de API necessário na configuração de compilação `androidApi`. Por exemplo, se o valor for 33, o SDK irá compilar o aplicativo para o API 33 e registrar esse valor no manifesto de distribuição. Os aplicativos que serão incorporados devem especificar um valor igual ou superior a `android.minSdk`. O ambiente de execução C++ utiliza o valor `c++_shared`. Além disso, as bibliotecas compartilhadas de que dependem também são suportadas em páginas de 16 KiB. [Configurações da plataforma Android no NDK](https://developer.android.com/ndk/guides/cmake#android_platform) [Linguagem de programação C++ no Android](https://developer.android.com/ndk/guides/cpp-support) [Suporte para tamanhos de página diferentes](https://developer.android.com/guide/practices/page-sizes)

Quando se inclui uma biblioteca compartilhada que já está pronta para ser usada no Android, é necessário especificar o nome do arquivo no arquivo `dependencies`, que deve ser o mesmo nome registrado no arquivo ELF. Se as bibliotecas fornecidas de fora não tiverem o nome SONAME, então o nome do arquivo deve ser especificado nas configurações de build, na opção `androidDependenciesWithoutSoname`, para cada ABI. Por exemplo, pode-se especificar `{ "android-arm64-v8a": ["libvendor.so"] }`. Essa especificação pode ser utilizada em bibliotecas de dependência normais. O SDK registra o hash SHA-256 do arquivo binário original no manifesto de distribuição. O gerador de APK, por sua vez, interrompe a construção do aplicativo se encontrar bibliotecas com o mesmo nome, mas com conteúdo diferente, dentro do mesmo ABI. [O tratamento do SONAME pelo Android Linker](https://github.com/aosp-mirror/platform_bionic/blob/main/android-changes-for-ndk-developers.md#missing-soname-enforced-for-api-level--23)

## Usar o plugin apenas no aplicativo

Não é necessário transformar os plugins em pacotes do NPM. Na pasta `muon.json` do aplicativo, deve-se especificar os caminhos relativos para as configurações de origem. O CLI e o Vite carregam o catálogo de funções após a compilação da fonte. O produto gerado será colocado no diretório `.muon/plugins/` do aplicativo.

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [
      {
        "name": "counter",
        "native": { "source": "native/counter/muon-plugin.build.json" },
        "imports": [{ "sources": ["src/**"], "allow": ["muon.counter.*"] }]
      }
    ]
  }
}
```

```typescript
import { increment } from 'muon:counter';
const value = await increment(41);
```

Em `native.source`, deve-se especificar as configurações de construção. Em `native.manifest`, deve-se indicar o pacote `muon-plugin.json` já existente. Em `native.package`, deve-se especificar o nome do pacote NPM. É necessário escolher um desses três valores. `name` deve corresponder ao nome de registro do produto final. O nome de registro, o nome do pacote NPM e o nome do arquivo da biblioteca são valores diferentes.

Quando se constrói a fonte a partir do aplicativo, é possível também especificar os valores de `native.sysroot` e `native.androidSdkPath`. Quando as condições de compilação cruzada são complexas, dependendo da fonte utilizada, o desenvolvedor pode executar o comando `build` para que o aplicativo possa se referir ao arquivo `native.manifest`. `signature` e `salt` são valores que devem ser definidos para cada alvo, a partir do resultado final do processo de criação do produto. Portanto, esses valores não são especificados nos campos que permitem a escolha do valor `native`.

## Compilar com Make, CMake ou um sistema próprio

No Make, o arquivo `sources` é compilado a partir do arquivo `muon-plugin.build.json`. No arquivo `build.args`, é possível passar valores como `CPPFLAGS` e `LDLIBS`. A compilação mínima do SDK requer que cada chamada à função de compilação seja realizada novamente. Portanto, qualquer alteração nas cabeçalhos ou flags também será refletida na compilação. Se for necessário realizar compilações incrementais por objeto, então é preciso criar seus próprios arquivos Makefile ou CMake. Nos caminhos padrão do Make, podem ser usados caracteres alfanuméricos e `_ . / + -`. Para caminhos que contêm espaços, é necessário usar o CMake ou um método de compilação próprio.

O modelo do CMake é criado da seguinte maneira: utiliza-se os valores `find_package(MuonPlugin CONFIG REQUIRED COMPONENTS Cardio)` e `Muon::Cardio`. Na versão C, os valores utilizados são `find_package(MuonPlugin CONFIG REQUIRED)` e `Muon::Plugin`.

```bash
npx muon-plugin init native/counter --name counter --build-system cmake
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

Se você deseja conectar o SDK apenas aos projetos existentes, basta obter as configurações necessárias para então realizar a compilação. O `env --shell` é destinado ao uso com shells POSIX. Também é possível utilizar o `env` para retornar dados em formato JSON. Se você deseja executar diretamente o Makefile gerado, também é necessário configurar essa ambiente.

```bash
eval "$(npx muon-plugin env --target linux-amd64 --shell)"
pkg-config --cflags --libs muon-plugin-cardio
make -C native/counter
cmake -S native/counter -B .build/counter -DMuonPlugin_DIR="$MUON_SDK/cmake" -DMUON_PLUGIN_TARGET=linux-amd64 -DMUON_PLUGIN_OUTPUT_DIRECTORY="$PWD/.build/plugin" -DMUON_PLUGIN_OUTPUT_NAME=counter
```

Qualquer build pode ser especificado por meio dos parâmetros `build.system: "custom"` e `commands`. Cada comando é executado sem a necessidade de usar o shell. Para os caminhos dos argumentos e dos arquivos de dependência, podem ser utilizados os valores `{{source}}`, `{{build}}`, `{{output}}`, `{{sdk}}` e `{{target}}` da função. O valor `build.directory` representa o caminho relativo a partir da configuração de origem. O produto é colocado em `{{build}}`, e o plug-in concluído é enviado para `{{output}}`. As ferramentas adicionais podem ser adicionadas ao objeto a ser diagnosticado em `build.tools`.

```json
{
  "build": {
    "system": "custom",
    "tools": ["ninja"],
    "commands": [
      { "command": "cmake", "args": ["-S", "{{source}}", "-B", "{{build}}", "-G", "Ninja", "-DMuonPlugin_DIR={{sdk}}/cmake", "-DMUON_PLUGIN_TARGET={{target}}"] },
      { "command": "cmake", "args": ["--build", "{{build}}"] }
    ]
  }
}
```

Neste exemplo, assume-se que o CMakeLists.txt próprio utiliza as variáveis de ambiente `MUON_OUTPUT` para determinar o local de output final. Os caminhos relativos como `./compile` para `commands[].command` e `tools` são determinados com base em `build.directory`. Mesmo no build próprio, o SDK utiliza as definições de compilação e as cabeçalhos públicos do SDK. No final, o mesmo processo de verificação do resultado é aplicado.

## Código externo e bibliotecas compartilhadas convencionais

As fontes dos desenvolvedores e dos submódulos podem utilizar o método de compilação do próprio projeto. Os códigos de conexão e as configurações de compilação relacionadas ao muon devem ser armazenados na área de controle pessoal. Os produtos gerados não devem ser escritos para as fontes externas ou para o diretório “node_modules”. No [exemplos independentes](../../sdk/examples/README_pt.md), a biblioteca C de um diretório diferente é adicionada ao projeto através do comando `add_subdirectory` do CMake. Essa biblioteca C é posteriormente chamada a partir dos plugins C.

Quando se deseja especificar as configurações de compilação diretamente pela CLI, utilizando fontes externas ou o diretório node_modules, basta usar o parâmetro `--out` para definir o local de output desejado. Quando há omissões, os dados são enviados para o diretório `.muon-plugin/`, que fica ao lado do arquivo de configuração. No arquivo `native.source` do aplicativo, é a própria aplicação que define o local de envio dos dados.

Se for necessário manter as bibliotecas compartilhadas, então deve-se especificar os caminhos para cada biblioteca em `dependencies`. Para as bibliotecas dependentes, o `muon_init_plugin` não é necessário. Arquivos que são necessários apenas durante o desenvolvimento, como as bibliotecas de importação do Windows, devem ser colocados em `linkLibraries`.

```json
{
  "dependencies": {
    "linux-amd64": ["{{build}}/libexample.so"],
    "windows-amd64": ["{{build}}/example.dll"],
    "android-arm64-v8a": ["{{build}}/libexample.so"]
  },
  "linkLibraries": { "windows-amd64": ["{{build}}/libexample.dll.a"] }
}
```

Na verificação dos resultados, lemos os valores de DT_NEEDED do ELF e as informações relacionadas ao importação do PE. Verificamos se todos os dependências necessárias estão presentes. Rejeitamos a criação de bibliotecas com o mesmo nome, mas com conteúdo diferente, bem como a substituição do tempo de execução reservado. No Linux, para as bibliotecas que dependem de outras bibliotecas, é necessário especificar o caminho RPATH ou RUNPATH do arquivo `$ORIGIN`. Os modelos de construção do SDK, tanto para o Make quanto para o CMake, já estão configurados. É uma disposição baseada em [Especificações do linker dinâmico](https://man7.org/linux/man-pages/man8/ld.so.8.html) e [Busca de DLLs no Windows](https://learn.microsoft.com/en-us/windows/win32/api/libloaderapi/nf-libloaderapi-loadlibraryexw).

## Distribuir o plugin como pacote npm

Quando os valores `headers`, `types` e `licenses` são especificados nas configurações de compilação da fonte, eles serão incluídos nos arquivos resultantes `include/`, `types/` e `licenses/`. Cada arquivo da lista será copiado para a pasta correspondente, mantendo o nome do arquivo original. É necessário evitar nomes de arquivos duplicados. Além disso, os headers de publicação também devem ser configurados de acordo com essa estrutura. A declaração dos tipos e o catálogo de funções são gerenciados pelo autor.

```bash
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64 --out packages/counter
npx muon-plugin build native/counter/muon-plugin.build.json --target windows-amd64 --out packages/counter
npx muon-plugin verify packages/counter/muon-plugin.json --target linux-amd64
```

Coloque o arquivo package.json no diretório concluído. Em seguida, use o comando `npm pack` para verificar o resultado. Abaixo de `native`, devem estar incluídos os arquivos .so/.dll prontos para uso, além dos arquivos de dependência necessários. A compilação durante o processo `postinstall` não é necessária.

```json
{
  "name": "my-muon-counter",
  "version": "1.0.0",
  "types": "./types/index.d.ts",
  "exports": {
    ".": { "types": "./types/index.d.ts" },
    "./muon-plugin.json": "./muon-plugin.json"
  },
  "files": ["muon-plugin.json", "native", "include", "types", "licenses"]
}
```

```bash
cd packages/counter
npm pack
```

Se o seu próprio build já gerar os arquivos .so/.dll, você pode passá-los para as APIs do Node.js, como `packagePlugin` ou `muon-plugin package <config.json>`. As configurações são as mesmas que as do tipo `PackagePluginOptions`. Você pode especificar `outputDirectory`, `name`, `functions`, `targets` e qualquer outro arquivo público. A eliminação de bits binários e a assinatura devem ser concluídas antes do processo de embalagem. Como o SHA-256 é gerado durante o processo de embalagem, qualquer processamento posterior resultará em falhas de verificação.

## Usar um pacote npm

```bash
npm install my-muon-counter
```

Vamos alterar o valor de `native` na configuração do aplicativo para `{ "package": "my-muon-counter" }`. O aplicativo seleciona o resultado a ser construído, e a partir do catálogo de funções, gera o módulo virtual do Vite. Não é necessário executar arquivos DLL do Windows no PC durante a construção do aplicativo. Durante a execução, o resultado da inserção dos dados é comparado com o catálogo de funções.

A declaração de tipo é fornecida pelo autor, que pode criar uma declaração para os módulos virtuais. No aplicativo, essa declaração é conectada da seguinte maneira. O modelo do SDK gera a interface `counterPlugin`.

```typescript
// src/plugins.d.ts
// Keep this file free of top-level imports so this declares an ambient module.
declare module 'muon:counter' {
  export const increment: import('my-muon-counter').counterPlugin['increment'];
}
```

Mesmo ao se referenciar aos arquivos distribuídos usando o método `native`, as permissões de acesso do JavaScript não aumentam. Os valores `mode`, `imports`, `allow`, bem como a `config` uração específica do plugin, são definidos pelo próprio aplicativo. Por favor, consulte o [Como usar os plugins](muon-plugins.md).
