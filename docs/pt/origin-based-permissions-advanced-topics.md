# Permissões de acesso por origem

Para permitir o acesso aos serviços em nuvem no ambiente de desktop, pode ser necessário especificar várias URLs em `network.allow`.

Por exemplo, se `https://auth.example.com/**` represente a página de login de um provedor de autenticação, e essa URL for adicionada à lista de URLs permitidos com o atributo `network.allow`, então, se a página de login do provedor de autenticação referir-se a URLs diferentes daquela, o acesso será negado, pois esses URLs não foram incluídos na lista de URLs permitidos. No entanto, não é fácil identificar isso nos conteúdos externos.

Para resolver esse problema, é possível usar uma lista com os valores `network.authorizedOrigin`, que indicam se o servidor de origem especificado é confiável ou não.
Apenas quando o servidor especificado aqui é considerado como o servidor original, é que URLs que não estão entre os especificados em `network.allow` também podem ser acessados.

A seguir, são apresentados alguns exemplos específicos

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ],
    // Neste caso, quando o servidor é o origem, é permitido o acesso a sites externos
    "authorizedOrigin": [
      { "scheme": "https", "domain": "accounts.google.com" },
      { "scheme": "https", "domain": "login.live.com" },
    ]
  }
}
```

- Isso é, na verdade, uma espécie de delegação de autoridade. Vale ressaltar que os servidores que são adicionados a essa lista devem ser confiáveis, sem condições.
  Por exemplo, se o recurso de outro servidor acessado pelo servidor externo especificado em `authorizedOrigin` for comprometido por alguém com intenções maliciosas, isso pode afetar o funcionamento do sistema.
- Também é importante que os filtros definidos por `plugin.pages` e `plugin.mode` sejam especificados corretamente.
  Mesmo que a página original seja permitida aqui, isso significa apenas que o acesso à rede está permitido.
  Se o filtro for aplicado em `plugin.pages`, então não será possível acessar o conector de plugin muon.
  Além disso, como o valor definido como `plugin.mode` é, na verdade, `"validate"`, então, mesmo que a página seja permitida, o plugin não pode chamar as funções relacionadas à importação de capacidades, sem que isso seja autorizado pelo bandler.
  Por definição, o valor `plugin.pages` refere-se apenas aos ativos locais (`asset://main/**`). Portanto, o plug-in muon não fica exposto às páginas fornecidas pelos servidores externos.
