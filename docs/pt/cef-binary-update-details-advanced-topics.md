# Detalhes da atualização dos binários do CEF

Essas informações contêm detalhes sobre o processo de preparação do CEF e do Node.js. Elas são apresentadas para fins de análise, em caso de ocorrência de problemas.
`muon-launcher.ini` Não se pode esperar que isso seja configurado manualmente. Por isso, atenção!

## Política de versões do CEF

Na seção `versionPolicy` do arquivo `muon-launcher.ini`, com código `[cef]`, são especificados os seguintes valores

| Valor | Comportamento |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `tested` | É utilizado o artefato CEF incorporado, que foi verificado durante o processo de compilação do muon-core. É o valor padrão. |
| `same-major-latest` | Em vez de usar os candidatos ao estado “stable/minimal” do CEF Major, que são os mesmos que o `cefReference.version`, será utilizado o artefato mais recente cujo hash da API CEF corresponde ao valor esperado. Se não for possível encontrá-lo, então o valor é `tested`. |
| `compat-latest` | A partir de todos os candidatos “stable/minimal”, será utilizado o artefato mais recente cujo hash do CEF API corresponde ao solicitado. Se não for encontrado nenhum artefato compatível, será indicado `tested`. |
| `exact` | Será utilizada a versão do CEF especificada em `exactVersion`. É necessário que a versão utilizada seja diferente da versão indicada em `tested`, e que haja compatibilidade entre o hash do API do CEF entre as duas versões. |

Essas políticas e o valor `exactVersion` são exclusivos do CEF. Eles não afetam a escolha da versão do Node.js.

Se for necessário inserir o conteúdo de `muon.json` no arquivo de execução `muon embed-config`, para que `launcher.defaultVersionPolicy` funcione também durante a inicialização do `muon-launcher`, é preciso especificar não apenas `muon-core`, mas também o arquivo de execução `muon-launcher` que será iniciado.

```bash
muon embed-config \
  --runtime-path ./dist/runtime/linux-amd64 \
  --launcher-path ./myapp \
  --config ./muon.json
```

## Catálogo, seleção de versão e cache

O catálogo CEF é armazenado como `cef-catalog.json`. Já o índice oficial do Node.js é armazenado como `node-catalog.json`. Ambos os arquivos são salvos diretamente no diretório do cache do muon.
O `catalogRefreshIntervalSeconds` de `[runtime]` representa o intervalo de atualização automática do catálogo que será aplicado em cada inicialização.
O valor padrão é de 7 dias (`604800`). Se `0` for especificado, a atualização automática não será realizada de acordo com o intervalo definido.
Mesmo que a atualização falhe, se o catálogo existente ainda estiver disponível, ele será utilizado como alternativa.

No CEF, os artefatos são selecionados a partir do catálogo oficial do CEF, de acordo com as políticas estabelecidas.
Quando se utiliza serviços baseados em Node.js, é necessário escolher aqueles que atendam a todos os requisitos das versões oficiais disponíveis para a plataforma em questão. Isso inclui garantir que os serviços tenham compatibilidade com as versões que atendem aos parâmetros `engines.node` e muon. [Lista completa de versões oficiais do Node.js](https://nodejs.org/dist/index.json)
Se nenhum dos serviços especificar o valor `engines.node`, será utilizado o último versão LTS que atenda às condições solicitadas. Se não houver nenhuma versão LTS que atenda às condições, a preparação falhará.
Se algum dos serviços especificar o valor `engines.node`, será dada prioridade ao LTS mais recente que atenda às condições. Se não houver nenhum LTS que atenda às condições, será escolhido o último lançamento disponível que atenda às condições.

A distribuição do dinheiro dentro do caixa é a seguinte

```text
<cache>/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── <CEF archive>
    └── node
        └── <version>
            └── <Node.js archive>
```

O CEF Archive verifica os valores SHA1 e o tamanho dos arquivos, com base nos catálogos externos de CEF.
O arquivo do Node.js é verificado, a cada versão lançada, através do valor correspondente ao nome do arquivo, selecionado a partir do arquivo oficial `SHASUMS256.txt`. A verificação é realizada utilizando o algoritmo SHA-256.
O SHA-256 também é utilizado para verificar a integridade dos arquivos de assets gerados pelo plugin muon, bem como para verificar se o launcher está em estado de preparação adequado.

Quando são necessários tanto o CEF quanto o Node.js, a preparação dos catálogos e arquivos correspondentes para cada um deles é realizada de forma paralela.
Os pontos em que a chamada de função de exibição do processo de execução é chamada, durante o processamento paralelo, são serializados.
Quando não é possível utilizar a sequencialização, não se realiza nenhum processamento paralelo; as operações são realizadas em ordem.

Nos testes e operações de mirror, é possível substituir o URL do arquivo de catálogo através da variável de ambiente `MUON_CEF_CATALOG_URL`. O URL do artefato é determinado com base no mesmo diretório que o URL do catálogo.
No Node.js, o atributo `MUON_NODE_DIST_URL` pode ser utilizado para substituir o valor padrão, que é `https://nodejs.org/dist`. O arquivo `index.json`, bem como os arquivos `SHASUMS256.txt` de cada versão, serão localizados com base neste URL.

## Estado do inicializador e solicitações de atualização

`muon-launcher.ini` está dividido em quatro seções

```ini
[runtime]
catalogRefreshIntervalSeconds=604800

[cef]
versionPolicy=tested
lastCatalogUpdateUnix=0

[node]
lastCatalogUpdateUnix=0

[update]
requested=false
requestedAtUnix=0
```

Os valores `lastCatalogUpdateUnix` de `[cef]` e `[node]` são atualizados apenas quando os respectivos catálogos são realmente substituídos.
Quando o plugin “launcher” chama o comando `triggerUpdate()`, o conteúdo `requested=true` é salvo na pasta `[update]`. Em seguida, na próxima inicialização do “launcher”, o catálogo relacionado ao comando `muon-launcher` será atualizado.
Em aplicações que não necessitam do Node.js runtime, o catálogo do Node.js não é aplicável.
A exigência de atualização será retornada para o valor `requested=false` apenas quando todos os catálogos afetados puderem ser atualizados durante a inicialização.
A retrocesso para o catálogo existente não pode ser considerado um sucesso na atualização. Nesse caso, as requisições permanecem.

## Transação de publicação do ambiente de execução

Na preparação durante a execução, é necessário colocar o distribuidor “dist” e o CEF no diretório “runtime”. Se o Node.js for necessário, basta colocar apenas os arquivos `runtimes/node/LICENSE` e `runtimes/node/bin/node` (no Windows, também `node.exe`).
Não serão instalados os arquivos do npm, do Corepack e de outros arquivos presentes no arquivo de instalação do Node.js.
Durante a construção do arquivo `muon-core`, utiliza-se o mesmo CEF preparer para expandir a árvore CEF necessária para a construção do arquivo `core/cef/.cef/`.

O runtime preparado contém o valor `.muon-runtime-ready.json`. Ele também armazena as impressões digitais SHA-256 correspondentes aos arquivos distribuídos por muon, CEF e Node.js.
Nos casos em que o Node.js não é necessário, elementos que não são aplicados, como o “Node.js fingerprint”, utilizam um identificador de 64 dígitos, composto por `0`. Na preparação dos arquivos de distribuição portáteis, o mesmo identificador é utilizado para o muon.
Os momentos em que as impressões digitais coincidem são reutilizados.

No estágio normal de desenvolvimento, quando se deseja atualizar o conteúdo do runtime, é necessário copiar todos os arquivos relacionados ao muon, ao CEF, ao Node.js, ao `muon-launcher.ini` e ao marcador de prontidão para o diretório temporário. Após a conclusão do processo de desenvolvimento, esses arquivos são publicados como parte do diretório do runtime. Se o fingerprint for compatível com o runtime existente, ele é reutilizado. A única coisa que precisa ser alterada é o estado do launcher.
Na preparação dos materiais portáteis para serem distribuídos, é necessário desativar os marcadores de preparação existentes antes das alterações. Somente após o sucesso da configuração do CEF e do Node.js, bem como da salvamento do estado do launcher, é que os novos marcadores podem ser utilizados.
Portanto, o runtime que está em fase de preparação, ou que ainda não está pronto, não será considerado como um runtime “pronto”.
