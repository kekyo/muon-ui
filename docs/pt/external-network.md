# Acesso a redes externas

Na versão desktop (Linux e Windows), os destinos de comunicação das páginas da web são limitados por meio da lista branca a seguir.
Na versão para Android, as configurações de segurança do Android e as permissões necessárias para a comunicação com o WebView são aplicadas. [Limitações no Android](./limitation.md#backend-do-android-webview)

Ao adicionar a lista de permissões como indicado abaixo no arquivo `muon.json`, será possível acessar a rede externa.

```json
{
  "network": {
    "allow": [
      "asset://main/**"
    ]
  },
}
```

Ao adicionar uma lista de URLs em `network.allow`, será possível acessar esses URLs.
O valor padrão para a exclusão é `["asset://**", "data:image/**"]`. Esse valor permite o acesso a todos os ativos locais e aos dados de imagens internas.
Se for especificado `network.allow`, isso significa que a entrada será substituída, e não adicionada à lista padrão.

Por exemplo, se for intencionalmente criada uma lista vazia (`network.allow: []`), então todas as acessões à rede que envolvam ativos locais serão desativadas. Assim, nada poderá ser exibido.
No entanto, quando realmente tentamos isso, vemos que, mesmo ao iniciar os servidores Vite e muon com o valor `npm run dev`, o resultado é correto.
Isso acontece porque, quando o número `npm run dev` é atingido, o URL do servidor Vite é adicionado temporariamente à lista `network.allow`.
Se você executar a construção com o lista vazia, será gerado um aplicativo muon inválido. Por isso, tenha cuidado.

- Nota: URLs de dados internos, como o `data:...`, também estão dentro do escopo do `network.allow`.
  Os dados que são permitidos com os valores definidos são apenas aqueles que correspondem aos arquivos de imagem do tipo `data:image/**`. Se, mesmo após definir explicitamente o `network.allow`, ainda for necessário usar imagens internas, então essa configuração deve ser incluída na lista de configurações disponíveis.

Se a página que você está implementando faz referência a servidores externos, por exemplo, se os dados da imagem referenciada pelo tag `<img>` for acessado através do servidor externo `https://img.example.com/images/...`, então

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ]
  },
}
```

Assim, adicionamos um URL válido. Dessa forma, podemos fazer referência apenas aos recursos locais e aos servidores externos.

- Não se trata apenas de imagens; todos os acessos à rede também são considerados, como o acesso aos arquivos CSS, o uso dos tags `iframe` e dos API’s `fetch`, além do uso de tecnologias como WebSocket. Portanto, é necessário incluir todos os URLs necessários nessa lista.
- Neste URL, é possível usar o formato de glob simulado. O caractere `*` não ultrapassa os limites de `:`, `/`, `?`, `#`. No entanto, o caractere `**` corresponde a todos os caracteres subsequentes.

## Acesso à rede local

O Chromium solicita o direito de acesso à rede local ou à rede loopback, para que as solicitações possam ser processadas nessa rede.
Adicione o URL do destino na linha `network.allow`. Além disso, especifique o local de origem da solicitação como `network.localAccess`.

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "http://localhost:5171/**"
    ],
    "localAccess": {
      "loopbackOrigins": [
        { "scheme": "asset", "domain": "main" }
      ],
      "localNetworkOrigins": []
    }
  }
}
```

O `loopbackOrigins` refere-se às endereças localhost e loopback. Já o `localNetworkOrigins` refere-se aos hosts localizados na rede LAN.
Em ambos os casos, é necessário especificar o local original da página de forma exata. Não é possível usar cartões “wildcard”.
As solicitações de permissão que não foram especificadas são rejeitadas de forma explícita.

`network.localAccess.allowInsecureLocalhost` é uma configuração independente dessas permissões e de `network.allow`.
Vamos alterar apenas a maneira como lidamos com as certificações HTTPS inválidas em localhost.
