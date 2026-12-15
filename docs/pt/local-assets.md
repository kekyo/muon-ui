# Configuração de recursos locais

Uma das funções características do muon é a possibilidade de lidar com ativos locais.
A versão desktop faz referência aos recursos locais em `asset://`. A versão para Android, por sua vez, carrega os recursos incluídos no APK a partir de `https://main.asset.muon.invalid/`. [Configurações de ativos no Android](./android.md#configuração-e-api-do-muon)

Se você estiver utilizando o plugin muon para a ferramenta Vite, não é necessário se preocupar muito com isso. No entanto, é bom saber como o aplicativo muon exibe as páginas.
Na versão de desktop, o local onde os recursos podem ser acessados varia, dependendo da maneira como o programa é iniciado.

1. Quando o comando `npm run dev` é executado, o muon carrega o endereço `http://localhost:5173/index.html` do servidor de desenvolvimento do Vite.
2. Quando o aplicativo muon é executado em `npx muon run`, o muon consegue acessar diretamente o conteúdo de `dist/` como `asset://main/`. Como resultado, `asset://main/index.html` é referenciado.
3. Se o aplicativo muon gerado em `npm run build` for executado (como no caso de `dist-muon/linux-amd64/`), então os arquivos de recursos podem ser acessados diretamente como `asset://main/`. Como resultado, `asset://main/index.html` será referenciado. Nesse caso, os arquivos de recursos não são acessados a partir de `dist/`, mas sim a partir de `assets.zip`, que contém esses arquivos em um pacote.

O primeiro caso facilita a depuração com o HMR do Vite. O servidor do Vite (`http://localhost:5173/`) só é a origem da URL ao iniciar pelo Vite em desenvolvimento. Os casos 2 e 3 se aproximam do aplicativo distribuído e usam a origem `asset://main/`.

Dessa forma, como a origem do URL muda, é necessário ter cuidado ao implementar o aplicativo muon.
Por exemplo, se for escrito código que determine o URL atual de forma fixa, como `http://localhost:5173/`, o aplicativo muon irá funcionar de maneira incorreta assim que for compilado.
Para desenvolvedores que costumam usar o Vite, é comum que o URL original mude após a implantação do aplicativo. Portanto, não deve haver muita diferença nesse aspecto.
