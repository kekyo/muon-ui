# Download e atualização do CEF

Os arquivos de conjuntos binários do CEF são conhecidos por terem um tamanho muito grande.
Além disso, se forem descobertas vulnerabilidades no CEF, o binário do CEF será atualizado. Se o aplicativo muon for distribuído como está, toda a instalação do aplicativo muon será atualizada, devido à atualização do binário do CEF.

Portanto, a versão de desktop do muon faz com que, ao iniciar o aplicativo muon, o arquivo necessário para o funcionamento do CEF seja baixado. Isso permite reduzir o tamanho dos arquivos de distribuição do aplicativo muon, além de simplificar a atualização dos arquivos binários do CEF.
Se definirmos o [Serviços Node.js](services.md) no aplicativo da área de trabalho, também prepararemos o Node.js runtime que atenda às condições do `engines.node` presentes no `package.json` de cada serviço.
`muon build` e `muon pack` contêm o código do serviço, os pacotes de dependência necessários para sua execução, além das condições de versão do Node.js necessárias. Os arquivos executáveis são preparados pelo lançador.

Quando se executa o comando `npm run dev`, ou quando o `muon-core` é compilado, ou ainda após a compilação, se o arquivo binário do CEF não estiver localizado localmente, ele será baixado automaticamente do site oficial do CEF. Isso acontece para que os usuários finais possam iniciar o aplicativo muon.
Isso leva um pouco de tempo. No entanto, o arquivo CEF.tarball baixado será salvo localmente. Assim, da próxima vez, poderemos usar esse arquivo salvo para a execução do programa.
Quando é necessário o Node.js como runtime, ele é obtido do site oficial da empresa que fornece o Node.js, durante o processo de desenvolvimento ou após a distribuição do aplicativo. Além disso, o mesmo cache muon é reutilizado.
Se forem necessários tanto o CEF quanto o Node.js, eles serão preparados em paralelo. As notificações de progresso são sincronizadas, então, mesmo durante o download simultâneo, é possível atualizar com segurança uma única notificação de progresso.

- O cache local é armazenado no diretório `~/.cache/muon/`, no caso do Linux, e no diretório `$HOME\.cache\muon\`, no caso do Windows.
- Ao especificar a variável de ambiente `MUON_CACHE_DIR`, é possível alterar o diretório de cache.

No diretório de caixa, estão armazenados o catálogo, as informações de verificação e os arquivos baixados.

```text
~/.cache/muon/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── cef_binary_<version>_<target>_minimal.tar.bz2
    └── node
        └── <version>
            └── node-<version>-<target>.<archive-extension>
```

Nas informações de lançamento do Node.js, utiliza-se o caractere `https://nodejs.org/dist/index.json` oficial. As arquivos selecionados são verificados com base no valor SHA-256, conforme indicado no `SHASUMS256.txt` da mesma versão.
Quando se utiliza serviços baseados em Node.js, é necessário escolher aqueles que atendam a todos os requisitos das versões oficiais disponíveis para a plataforma em questão. Isso inclui garantir que os serviços tenham compatibilidade com as versões que atendem aos parâmetros `engines.node` e muon.
Se nenhum dos serviços especificar o valor `engines.node`, será utilizado o último versão LTS que atenda às condições solicitadas. Se não houver nenhuma versão LTS que atenda às condições, a preparação falhará.
Se algum dos serviços especificar o valor `engines.node`, será dada prioridade ao LTS mais recente que atenda às condições. Se não houver nenhum LTS que atenda às condições, será escolhido o último lançamento disponível que atenda às condições.

No caso da saída de `muon build` ou no runtime normal utilizado pelo instalador, o diretório `dist-muon/<target>` distribuído é tratado como um arquivo de dados de leitura exclusiva.
Quando o usuário final inicia o aplicativo, o arquivo `muon-launcher` é copiado para a pasta `runtime/`, localizada na diretório de estado do usuário, antes de ser executado. Nessa pasta, o arquivo binário CEF é implantado, e, se necessário, o runtime do Node.js também é implantado. Depois disso, o arquivo `muon-core` é executado.
O Node.js Runtime está localizado na pasta `runtimes/node/`, que é uma pasta separada da raiz da aplicação. O conteúdo dessa pasta consiste apenas em `LICENSE` e `bin/node` (no Windows, isso corresponde a `bin/node.exe`).
Os arquivos como npm e Corepack, que fazem parte do arquivo de formatação, não são alocados para a área de execução.
O perfil CEF é configurado no mesmo caminho de estado da aplicação, que é `profile/`.

- Linux: `$XDG_STATE_HOME/<appId>/runtime/` e `$XDG_STATE_HOME/<appId>/profile/`, ou `$HOME/.local/state/<appId>/runtime/` e `$HOME/.local/state/<appId>/profile/`
- Windows: `%LOCALAPPDATA%\<appId>.<arch>\runtime\` e `%LOCALAPPDATA%\<appId>.<arch>\profile\`. `<arch>` é `amd64` ou `i686`.

Na preparação durante o arranque, é feito um julgamento da versão do CEF e da atualização do catálogo, de acordo com o diretório de estado do utilizador, que está localizado em `muon-launcher.ini`.
A política de versão CEF deste arquivo é exclusiva para o CEF. Já a versão do Node.js é determinada com base nas exigências de runtime embutidas no arquivo.
Para mais detalhes sobre esses assuntos, por favor, consulte um capítulo separado.

Os arquivos de distribuição portátil `muon pack --type zip` e `muon pack --type tgz`/`tar.gz` são exceções.
Ao iniciar o aplicativo de arrastar e soltar localizado abaixo do `<packageName>/<target>`, o `muon-launcher` prepara o CEF e os arquivos de runtime necessários para o Node.js, tudo isso no mesmo diretório. Além disso, o `muon-core` também inicia com esse diretório como diretório atual.
Nos materiais de distribuição portáteis, durante a construção do arquivo, o caractere `browser.profilePath` é fixado no caractere `profile`. Portanto, o perfil CEF é criado no diretório `profile/`, que fica logo abaixo do local onde o arquivo será distribuído.
A pasta de estado do usuário não é utilizada para fins de tempo de execução e de análise de perfis.
No entanto, o cache dos arquivos CEF e Node.js baixados anteriormente será armazenado no diretório `MUON_CACHE_DIR`, ou no diretório do sistema padrão `~/.cache/muon/`, como de costume.

Os pacotes deb do Linux, como de costume, também utilizam o diretório de estado do usuário “runtime”, o mesmo utilizado pelo instalador normal mencionado acima.
Os pacotes deb gerados no `muon pack --type deb --linux-sandbox=setuid` são uma exceção. O helper privilegiado, pertencente ao usuário root, prepara o CEF e o runtime do Node.js necessários para o funcionamento do sistema.
Para a configuração deste sistema em tempo de execução, é necessário ter permissões de administrador. Porém, em troca disso, o arquivo `cef-sandbox`, que é necessário no Linux CEF, será ativado completamente.

Se você distribuiu um pacote deb com setuid criado com uma versão do Muon entre 0.10.0 e 0.41.0, inclusive, gere o pacote novamente com uma versão do Muon que inclua o `muon-runtime-helper` corrigido e peça aos usuários que atualizem o pacote instalado. As atualizações automáticas do CEF não atualizam o `muon-runtime-helper` incluído no deb. A primeira inicialização após a atualização pode demorar mais do que o normal porque o Muon recria o ambiente de execução do sistema.
