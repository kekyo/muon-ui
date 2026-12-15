# Limitações da comunicação entre janelas

A seguir, estão as configurações da versão desktop. Na versão para Android, é possível omitir o campo `browser.allowUnsafeJavaScriptParentAccess` ou indicar um array vazio.

`browser.allowUnsafeJavaScriptParentAccess` Isso verifica se é possível acessar os objetos da página pai a partir da página filho, quando uma página é aberta em uma janela separada.
Por padrão, é uma lista vazia. Em todas as páginas, o acesso ao objeto da página principal não é permitido.

Esse filtro é aplicado aos URLs das páginas de descendentes que são abertas.
Por exemplo, as páginas secundárias devem ser posicionadas abaixo de `asset://sub/`, de modo a ficarem separadas de `main`. As páginas secundárias podem ser permitidas da seguinte maneira

```json
{
  "browser": {
    "allowUnsafeJavaScriptParentAccess": [
      "asset://sub/**"  // Permite a referência da página filha à página mãe
    ]
  }
}
```

Página principal (`asset://main/index.html`)

```javascript
// Exemplo de como armazenar as informações referenciadas na página secundária na janela
window.foobarText = "ABC";

// Abra a página (`asset://sub/index.html`)
window.open("asset://sub/index.html", "sub-window");
```

Página filha (`asset://sub/index.html`)

```javascript
// É possível acessar as informações da página mãe a partir da página filho
const parentFoobarText = window.opener.foobarText;
```

Ao utilizar esse método, é possível transferir informações de uma página para outra, mesmo que as origens sejam diferentes.
Essa configuração controla apenas se é permitido o acesso à página principal por meio de um link de tipo `window.opener`. As operações realizadas na janela principal, bem como o ciclo de vida das janelas pai e filho, não são alterados.
Quando o número da página for definido como `noopener` ou `noreferrer`, mesmo que o número correspondente esteja na lista de permissões, o caractere `window.opener` será cortado.

Aliás, essa funcionalidade funciona em formato de “lista branca” justamente devido às suas potenciais riscos.
Existe a possibilidade de que os objetos da página inicial possam ser usados para acessar facilmente as funções do plugin muon.

```javascript
// Se a extensão muon estiver visível na página principal, então…
// É possível chamar a página filha a partir da página mãe (!!)
await window.opener.muon.fs.writeTextFile(
  ".BABEL", "BABELBABELBABEL", "utf8");
```

Portanto, é necessário ter muito cuidado ao utilizá-la. Basicamente, não é recomendado usar essa função.

- No desenvolvimento de aplicações web comuns, recomenda-se que, em vez de se basear em referências de tipo `window.opener`, se utilize [Armazenamento local](https://developer.mozilla.org/en/docs/Web/API/Window/localStorage) ou os mecanismos de [Função de roteamento de páginas](https://reactrouter.com/) disponíveis nos frameworks para a transmissão de informações.
- Além disso, a chamada “gestão de janelas baseada em diálogos” também não é adequada. A liberdade de design durante o processo de desenvolvimento também é menor.
  Além da complexidade no manejo dos dados, a gestão do histórico de URLs e a prevenção de movimentos de página anormais exigem muito esforço. Embora pareçam ser soluções simples, na realidade elas causam vários outros problemas.
- Se for necessário fazer uma transição de tela, por exemplo, utilizando o [Componentes de comunicação](https://mui.com/material-ui/react-modal/) do React MUI, e implementando esse recurso em toda a aplicação, utilizando o [SPA](https://dev.to/seyedahmaddv/how-to-build-a-single-page-application-spa-with-react-285).
