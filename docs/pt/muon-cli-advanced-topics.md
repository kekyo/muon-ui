# muon CLI

Para os versões para Android de `prepare`, `build` e `pack --type apk`, por favor, consulte [Compilar e distribuir aplicativos Android](./android.md). A seguir estão as instruções para a versão desktop. O uso do `--all` também é limitado à versão desktop.

O muon é, basicamente, projetado para ser usado em conjunto com o plugin Vite. No entanto, é possível também desenvolver o programa sem usar o plugin Vite.
Nesse caso, deve-se utilizar o comando CLI `muon`.

## Execução direta com muon run

Se você não quiser usar o servidor de desenvolvimento do Vite, e preferir abrir o diretório de assets gerados localmente, utilizando o muon, então você pode usar o `muon run`.

```bash
npx muon run
```

- O `muon run` não inicia o servidor de desenvolvimento do Vite. Portanto, no `muon run`, o HMR não funciona.
- Se houver pelo menos uma definição para o `server.proxy` do Vite, o proxy só pode ser utilizado através do servidor de desenvolvimento do Vite. Isso significa que o proxy não funciona nas aplicações que são iniciadas. Por isso, o `muon run` exibe uma notificação no stderr.
- Quando o `--assets` é especificado, o localizador do ativo indicado é iniciado diretamente, como de costume.
- Se `--assets` for omitido e `vite.config.*` contiver apenas os plugins muon e Vite, então `muon run` executará `vite build` antes de iniciar o processo.
  Leitura dos valores `build.outDir` e `base` de Vite. Depois, a saída do processo de construção é colocada sob o arquivo `.muon/run/assets/main/`. Em seguida, o valor `.muon/run/assets` é atribuído ao arquivo `asset.sourcePath`, e o programa muon é iniciado.
  Por exemplo, no caso de `base: "/foo/"`, a saída será colocada em `.muon/run/assets/main/foo/`. Se em `muon.json` não houver `browser.startPage`, então `asset://main/foo/index.html` será aberto.
- Se a extensão Vite ou muon não estiver instalada, as soluções são aplicadas na ordem: `--assets`, `muon.json` e `asset.sourcePath`, seguido por `assets/`.
  No caso de `asset://main/index.html`, note que é necessário referenciar a `assets/main/index.html`. A parte do URL que contém o nome do host é tratada como uma subdiretoria.
- Se a instância `vite.config.*` contém apenas uma única plug-in chamada muon e Vite, então a instância `muon run` lerá os valores `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost` e `build.configPath`.
- Se o mesmo item for especificado através das opções do CLI, então as instruções do CLI serão priorizadas. Nesse caso, o valor `open` será ignorado em relação ao valor `muon run`.
  A opção `build: false` causa um erro quando o comando `--assets` é omitido durante a inicialização com o Vite. No entanto, quando o comando `--assets` é especificado, os recursos necessários para a inicialização serão utilizados, como de costume.
- A prioridade de `allowInsecureLocalhost` é, em ordem: `--allow-insecure-localhost`, a opção explícita do plug-in Vite, `muon.json`, e `network.localAccess.allowInsecureLocalhost`, `false`.
  A flag CLI é apenas ativada para que as configurações possam ser aplicadas. Não existe nenhuma forma de formato CLI em sentido negativo.
- Use `--no-debugger` para desativar as configurações padrão de desenvolvimento do muon DevTools, do atalho de reinicialização e do CDP.
- Para ignorar os erros relacionados às certificações HTTPS de desenvolvimento no endereço localhost, é necessário especificar `--allow-insecure-localhost`.
  Se essa flag “raw” for passada diretamente para o muon-launcher, que é o programa responsável pela inicialização do sistema, então o processo de inicialização continuará a ser rejeitado.
  Se esse comportamento for necessário no build utilizado para a distribuição, por favor, configure o `network.localAccess.allowInsecureLocalhost` do `muon.json`.
- O `muon run` prepara o CEF antes do seu início. Se você definir um serviço baseado no Node.js, é necessário preparar o Node.js também. Além disso, será necessário usar o elemento `runtimes/node/bin/node` no ambiente de desenvolvimento (no Windows, utiliza-se o elemento `node.exe`).

Diferentemente do uso do plugin Vite, é possível dividir a gestão das páginas de forma natural, com base no nome do recurso em questão.
Por exemplo, `asset://main/index.html` e `asset://sub/index.html` são tratados como origens com CEF diferentes.
Se for necessário realizar uma separação de segurança de alto nível, ou se quiser aplicar essa técnica à filtragem de dados com base na lista de permissões do muon, também é possível utilizar essa abordagem.
Para mais detalhes, consulte o capítulo sobre as permissões dos ativos locais.

> Mesmo quando o plugin Vite é utilizado, a separação dos nomes dos assets ainda funciona. No entanto, os arquivos de conteúdo gerados pelo Vite são, por padrão, armazenados sob o diretório `main/`. Portanto, se for necessário usar nomes de assets diferentes, é preciso configurar o processo de compilação do Vite ou realizar a configuração manualmente.

## Compilação para distribuição

A geração da versão para distribuição pode ser realizada também a partir do `muon` CLI.

```bash
npx muon build
```

Se a `vite.config.*` contiver os plugins muon e Vite, então a `muon build` lerá os parâmetros da `muon({ ... })`. Além disso, será utilizada a mesma configuração de build que a `vite build`.
No entanto, se as opções do CLI forem especificadas, esses parâmetros serão sobrepostos.

Quando o plugin muon Vite não está configurada, o comando `muon build` não executa automaticamente o script npm relacionado à construção do conteúdo, nem o comando `vite build`. Em vez disso, os recursos já existentes são agrupados em um diretório destinado à distribuição.
Neste caso, os ativos correspondentes são resolvidos na seguinte ordem: `asset.sourcePath` de `--assets`, `assets/` de `muon.json` (assim como no caso de `muon run`).

`asset.sourcePath` é considerado como um caminho relativo a partir do diretório onde o arquivo de configuração está localizado, ou como um caminho absoluto.
Se a origem do ativo for um diretório, ele será empacotado como `assets.zip`. Se for um arquivo ZIP, ele será copiado para o destino especificado como `assets.zip` e assinado de acordo com as regras estabelecidas.
Além disso, se for especificado um arquivo comum como `README.md` ou `LICENSE` para o campo `files` do elemento `package.json`, os arquivos que atendem às condições serão copiados para a pasta de destino.
Se você definir `build.distributionFiles` no plugin do muon para Vite, essa lista terá precedência sobre `files` de `package.json`.

Quando se define um serviço Node.js no ambiente de trabalho, os valores `muon build` e `muon pack` contêm o código do serviço e os pacotes de dependências necessários para sua execução. O script de inicialização, por sua vez, garante que, ao iniciar o serviço, o Node.js esteja atualizado para a versão adequada. As atualizações são refletidas na próxima inicialização do serviço.

Quando se deseja especificar um alvo, utiliza-se o valor `--target linux-amd64`. Se quiser gerar todos os alvos relacionados, deve-se utilizar o valor `--all`.
Quando o plugin muon Vite não está instalada, o destino não especificado em `muon build` será o destino do host em execução.

A seguir, são apresentados exemplos de opções que podem ser especificadas no arquivo binário do aplicativo muon, gerado durante o processo de construção do aplicativo: nome do arquivo, ícone, etc.

```bash
npx muon build --icon icons/app.png --windows-version 1.2.3
npx muon build --icon icons/app.png --linux-name "My App"
```

- `--icon` refere-se à definição da imagem estática do aplicativo muon. Essa imagem será utilizada como fonte comum para as imagens de título na barra de tarefas, tanto no Windows PE/NSIS quanto no Linux de desktop.
- No Windows Target, é possível substituir os metadados de recursos do Windows para o launcher e o instalador NSIS, nos campos `--windows-icon`, `--windows-product-name`, `--windows-file-description`, `--windows-company-name`, `--windows-version` e `--windows-copyright`.
  `--windows-icon` é um override de ícone exclusivo para o Windows Target.
  O mesmo valor também pode ser especificado como `windows.resource` dentro de `muon.json`.
- Ao realizar o Windows Code Snipping, é necessário especificar `--windows-sign-command`, além de `--windows-sign-arg` e `--windows-sign-target`, que podem ser especificados várias vezes.
  No `--windows-sign-arg`, é necessário que haja um arquivo `{path}` que seja substituído pelo arquivo de destino. Além disso, também podem ser utilizados os arquivos `{target}` e `{kind}`.
  Se for especificado `--no-windows-code-signing`, então o `windows.codeSigning` de `muon.json` será desativado.
- No Linux Target, os metadados da entrada de desktop podem ser sobrepostos por meio dos valores `--linux-desktop-id`, `--linux-name`, `--linux-comment`, `--linux-icon`, `--linux-categories`, `--linux-startup-notify`.
  `--linux-icon` é um override de ícone exclusivo para o target Linux.
  O mesmo valor também pode ser especificado como `linux.desktop` dentro de `muon.json`.

> Se a plataforma Vite não for utilizada, e os assets gerados forem inseridos diretamente no CLI muon, o próprio CLI não realizará a resolução dos módulos virtuais (referenciação da plataforma muon por meio do parâmetro `import`).
## Criar e executar uma AppImage

O AppImage é um arquivo único, desenvolvido para Linux, que pode ser iniciado sem a necessidade de um instalador. Ele pode ser criado para cada CPU, utilizando as seguintes instruções.

```bash
npx muon pack --type appimage --target linux-amd64
npx muon pack --type appimage --target linux-armhf
npx muon pack --type appimage --target linux-arm64
```

O ponto de partida é `artifacts/<packageName>-<version>-<target>.AppImage`. Mesmo se `--type` for omitido, o formato de geração do arquivo continuará a ser AppImage, conforme indicado pelo Linux. Para Windows e Android, não é possível escolher esse formato.

Para criar esse ambiente, são necessários o Linux, o Node.js, os pacotes `binutils`, como o `readelf` e o `file`. Além disso, são necessários também um shell comum e os pacotes do grupo coreutils. No Debian e Ubuntu, é possível instalar as ferramentas necessárias com o comando `apt-get install binutils file`. É possível gerar arquivos compatíveis com ARM a partir de hosts com sistema operacional AMD64. A versão fixa do appimagetool e o programa de inicialização para a CPU em questão são obtidos na primeira vez que o aplicativo é executado. Além disso, é realizada a verificação do código com o algoritmo SHA-256. A partir de agora, será utilizado o diretório `$XDG_CACHE_HOME/muon/appimage`. Se não for especificado, será utilizado o diretório `~/.cache/muon/appimage`. Em `MUON_APPIMAGE_TOOLS_DIR`, é possível especificar outro local para o armazenamento do arquivo. [appimagetool](https://github.com/AppImage/appimagetool/tree/1.9.1) [Programa de inicialização](https://github.com/AppImage/type2-runtime/tree/20251108)

Distribua os arquivos adequados para a CPU que irá executá-los. Além disso, conceda permissões necessárias para que o processo possa ser iniciado.

```bash
chmod +x ./my-app-1.0.0-linux-amd64.AppImage
./my-app-1.0.0-linux-amd64.AppImage
```

O CEF não é incluído no pacote. Na primeira inicialização, o launcher existente obtém o CEF. Nos aplicativos que utilizam o serviço Node.js, o Node.js necessário também é obtido. As políticas de seleção do CEF são as mesmas das do deb. Além de `tested`, outras opções também podem ser utilizadas. As versões prontas para uso e os dados de cache válidos são reutilizados. No entanto, quando se escolhe uma versão não obtida ou quando não há dados de catálogo necessários, é necessário realizar uma comunicação para obter as informações necessárias. Não é um formato que garante que o aplicativo possa ser iniciado offline desde o primeiro momento.

O cache de compartilhamento dos arquivos obtidos será salvo em `$XDG_CACHE_HOME/muon/`. Se não for especificado um local de armazenamento, os arquivos serão salvos em `~/.cache/muon/`. É possível especificar outro local de armazenamento em `MUON_CACHE_DIR`.

O conteúdo do AppImage é de acesso exclusivo para leitura. Para o CEF, o Node.js e o modo de inicialização, deve-se preparar o arquivo correspondente ao valor `$XDG_STATE_HOME/<appId>/runtime/`. Se esse arquivo não for especificado, deve-se usar o arquivo `~/.local/state/<appId>/runtime/`. O perfil do aplicativo segue as configurações do seu `browser.profilePath`. Após movê-lo para o novo local, basta iniciá-lo diretamente a partir daquele local. Isso permitirá que os menus e os locais de inicialização automática sejam atualizados. Não é necessário ativar novamente a inicialização automática. [Local de armazenamento e exclusão da inscrição](./package-install-location-advanced-topics.md)

Para o arranque normal, é necessário o uso da função FUSE do kernel, além de permissões adequadas para o seu uso. O programa de arranque utilizado pelo muon contém, de forma estática, as bibliotecas do FUSE. Portanto, não é necessário instalar algo adicional como `libfuse2`. Em ambientes onde o FUSE não está disponível, utilize o método de execução compilada. [Configuração do type2-runtime](https://github.com/AppImage/type2-runtime/blob/20251108/README.md) [Executar a ação/operação](https://docs.appimage.org/user-guide/troubleshooting/fuse.html)

```bash
./my-app-1.0.0-linux-amd64.AppImage --appimage-extract-and-run
```

No menu e no modo de inicialização automática, é necessário registrar o caminho do arquivo AppImage original. Este parâmetro não será salvo. Se você deseja iniciar o programa a partir de uma sessão que não pode usar o FUSE, defina a variável de ambiente da sessão `APPIMAGE_EXTRACT_AND_RUN=1`. O método setuid do CEF sandbox é exclusivo para o deb. Se o arquivo AppImage for definido com o parâmetro `--linux-sandbox=setuid`, ocorrerá um erro durante o processo de compactação do arquivo. [Restrições do sandbox](./limitation.md#restrições-para-ativar-a-sandbox-do-cef-no-linux)

### Ambiente de execução no Linux

Os requisitos de construção para os binários distribuídos são os da versão Debian 12. Para que o programa funcione, são necessários o GTK 3, o GLib 2.74 ou superior, além de métodos de entrada, leitores de imagens e dados de configuração correspondentes. Esses componentes devem ser instalados como pacotes no sistema operacional. O limite mínimo para o GLib é determinado pelo [API de criação assíncrona de links simbólicos](https://docs.gtk.org/gio/method.File.make_symbolic_link_async.html) utilizado pelo muon.

O GTK・GLib e seus módulos relacionados utilizam recursos do sistema operacional. Os métodos de entrada e os temas também seguem as configurações do local de execução. Para as versões binárias distribuídas para amd64, arm64 e armhf, é necessário que o glibc esteja em versão 2.34 ou superior. É necessário também o runtime C++, NSS, ALSA, X11・Wayland, drivers de GPU, GBM, certificados CA, e o `curl`. Por exemplo, no caso de um container com a configuração mínima, se for colocado apenas o AppImage, não estarão presentes todas as bibliotecas necessárias para o funcionamento do container.

Os requisitos mínimos são determinados com base no CEF utilizado durante a construção do muon, bem como nos componentes nativos que foram criados. Mais detalhes podem ser encontrados no arquivo NPM, na localização `linux-dependencies.json`, que corresponde à mesma localização do arquivo `dist/runtime/<target>/linux-dependencies.json.txt`. No arquivo .deb, são definidas as informações necessárias, além das condições de dependência dos componentes nativos do aplicativo. Mesmo que as versões do GTK e do GLib sejam atendidas, isso não garante que o aplicativo funcione em qualquer distribuição.

Mesmo quando o CEF futuro é escolhido durante a execução, os requisitos calculados com base no CEF utilizado durante o processo de compilação serão aplicados. Os requisitos adicionais específicos para esse CEF não são reavaliados. Se a placa nativa exigir bibliotecas ainda mais recentes, a placa também deve ser compilada de acordo com as condições do ambiente em questão. [Ambiente de execução Linux do CEF](https://chromiumembedded.github.io/cef/branches_and_building.html)
