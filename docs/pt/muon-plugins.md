# Uso de plugins do muon

Se você usar fontes locais ou plugins NPM prontos para uso, consulte o arquivo [Introdução e distribuição de plugins externos](muon-plugin-sdk.md). As configurações de permissões mencionadas abaixo também se aplicam aos plugins externos.

Até agora, descrevemos o ciclo de desenvolvimento do aplicativo muon. No entanto, para que o aplicativo funcione como uma aplicação nativa, ainda faltam algumas funcionalidades.

Por exemplo, as operações de controle detalhado do próprio painel muon, a leitura e escrita de arquivos locais, a consulta às informações de ambiente dos processos, bem como a inicialização dos processos, não são suportadas pelo ambiente JavaScript padrão dos navegadores.
O muon possui uma estrutura de plugins extensíveis, que permite o acesso a essas funções nativas do sistema. Isso é o que chamamos de “plugin muon”.

> Nota: muon não se refere à plug-in Vite.

As funções básicas do plugin muon são fornecidas pela própria plug-in embutida no muon.
Além disso, ao implementar a API do plugin muon e carregá-la no muon, é possível expandir as funcionalidades, da mesma forma que acontece com os plugins internas.

No Android, é possível utilizar tanto o modo simple quanto o modo validate. As plugins podem ser chamadas apenas a partir do mainframe, que é a parte principal do sistema. Os plugins externos são incluídos no APK como bibliotecas específicas para cada ABI. Os exemplos de inicialização de subprocessos e configuração dos plugins são destinados ao uso em desktops. [Configurações do Android e APIs compatíveis](./android.md#configuração-e-api-do-muon)

Nos exemplos a seguir, utiliza-se o plugin incorporada em muon para iniciar o subprocesso.

```ts
// Referencia ao processo de spawn no espaço de nomes muon.executor
import { spawn } from "muon:executor";

// Use a função “spawn”
const child = await spawn({
  command: "ps",
  args: ["xw"],
});
const result = await child.wait();
```

“É verdade que isso é simples. Vamos tentar logo!” Mas, na verdade, isso não funciona da maneira esperada.
A razão é que todas os plugins de tipo muon são controladas por meio de um filtro de lista branca.

## Permissões de acesso às funções dos plugins do muon

Primeiramente, no campo `"plugin"` de `muon.json`, é possível especificar qual função do plug-in pode ser importada, e a partir de qual JavaScript essa função pode ser utilizada.
O plugin do muon para Vite lê essa configuração e permite o acesso aos plugins do muon.

```json
{
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["muon.executor.spawn"]
          }
        ],
        "config": {
          "foobar.settings": "John Doe"
        }
      }
    ]
  }
}
```

- `mode` determina o método de acesso aos plugins. Pode ser omitido; o valor padrão é `"validate"`.
- A versão de desktop do `pages` é um padrão de URL que permite o acesso à plataforma muon.
  Por padrão, apenas a página `asset://main/**` é permitida para acesso. De qualquer outra página, não é possível acessar a função do plug-in muon.
- `name` é o nome do plugin. Apenas os plugins internos podem usar esse `"internal"` especial.
  Os outros plugins carregam os arquivos de plugins localizados na diretório `plugins/` (`*.so` ou `*.dll`). No entanto, a parte do nome do arquivo, excluindo o extensão, deve ser especificada em `name`.
  `spawn()` é uma função que está localizada no espaço de nomes `muon.executor`. É uma função fornecida pelo plug-in muon.
  Para tornar isso possível de ser chamado, basta especificar `"internal"` para `name` e `"muon.executor.spawn"` para `imports[].allow`.
- `config` é a string key-value que é passada para a plataforma durante o processo de inicialização.
  Tanto “key” quanto “value” devem ser strings. Não é possível especificar “object”, “array”, “number”, “boolean” ou “null” como valores.
  Quando não é especificado, o valor é considerado como “vazio”. O significado do valor varia de acordo com cada plugin.
- No `imports`, as arquivos de origem que correspondem aos caminhos especificados em `sources` são permitidos para serem importados. Isso significa que apenas esses arquivos podem utilizar as funções do plug-in muon, conforme especificado em `allow`. Isso é feito por meio do método `import` do TypeScript/JavaScript.
  Em `allow`, não é possível especificar apenas caminhos de função completos, como `muon.executor.spawn`. Também é possível especificar globais, como `muon.executor.*` e `muon.**`.

Em seguida, permite que as definições de tipos sejam acessadas pelo compilador do TypeScript.
No arquivo `tsconfig.json`, para a propriedade `compilerOptions.types`, por favor, adicione explicitamente as definições de tipos relacionadas ao tipo muon.

```json
{
  "compilerOptions": {
    "types": [
      "vite/client",   // Definição do tipo Vite
      "muon-ui"        // Definição do tipo dos plugins incluídos no muon (para serem adicionados)
    ]
  }
}
```

Com isso, será possível implementar o código utilizando os plugins incluídas no muon.

A referência à plug-in muon usando os métodos mencionados acima é chamada de modo `validate`.
Existe também o modo `simple`.

```json
{
  "plugin": {
    "mode": "simple",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "allow": ["muon.executor.spawn"]
      }
    ]
  }
}
```

No modo `simple`, é possível acessar o conjunto de funções do plugin muon, através da navegação pelo objeto `window` no espaço de nomes.

```javascript
// Iniciar o subprocesso no modo simple
var child = await window.muon.executor.spawn({
  command: "ps",
  args: ["xw"],
});
var result = await child.wait();
```

Com esse método, não é necessário aplicar o processo de compilação realizado pela plug-in muon Vite.
O “muon DevTools” pode ser aberto e testado diretamente na consola.

![muon API](../../images/muon-api.png)

| Modo | Plugin do Vite | Filtro de páginas | Filtro de código de origem | Detalhes |
|:----|:----|:----|:----|:----|
| `validate` | Necessário | Sim | Sim | É definido como padrão. Quando a especificação é omitida, esse modo é utilizado. Nesse modo, é possível filtrar o código que permite a importação das funções do plug-in muon, em arquivos de origem especificados ou em pacotes do NPM. |
| `simple` | Desnecessário | Sim | Não | Nesse modo, os objetos e funções do espaço de nomes do plugin muon são inseridos diretamente sob o objeto `window`. É um método simples. No entanto, não é possível realizar filtros com base no código de referência, como acontece no modo `validate`. |

> Nota: Recomenda-se fortemente que o modo `validate` seja utilizado no muon.
> A razão é que, no modo `validate`, é possível restringir o acesso à função plug-in muon por meio de um filtro de lista branca.
> Por exemplo, é possível limitar o acesso às funções da plataforma muon apenas aos arquivos `myfoobar.ts` que você escreveu e aos pacotes NPM `foobar`. Dessa forma, torna-se mais difícil que outros códigos JavaScript possam chamar as funções da plataforma muon.
> Isso permite que o NPM aumente sua resistência aos ataques na cadeia de suprimentos.

## Ler a configuração de muon.json

As plugins podem acessar os valores de `muon_plugin_init_context` de `muon_init_plugin()` até `plugins[].config` de `muon.json`.
`plugin_name` e `config_entries` são válidos apenas durante a chamada de `muon_init_plugin()`. Os valores que devem ser utilizados após a inicialização devem ser copiados pelo plugin.
A tabela de auxílio pode ser referenciada, como de costume, a partir do valor `context->helpers`. Essa tabela também pode ser armazenada no lado da plataforma de plugins.

```cpp
extern "C" const muon_plugin_metadata* muon_init_plugin(
    const muon_plugin_init_context* context) {
  const char* mode = muon_plugin_get_config_value(context, "foobar.mode");
  if (mode != NULL && strcmp(mode, "strict") == 0) {
    /* enable strict behavior */
  }
  return &metadata;
}
```

O muon simplesmente passa o valor `config` como um array de strings. O conteúdo desses valores não é interpretado de forma alguma.
Se forem necessárias formas como divisão por região, caracteres globais, expressões regulares, ou divisão por vírgulas, essas características devem ser definidas e implementadas como especificações de cada plugin.

## Assinaturas das funções dos plugins do muon

Note que todas as funções disponibilizadas pela plug-in muon são definidas como funções que retornam o valor `Promise`.
Em geral, para obter o resultado de uma função assíncrona que retorna o valor `Promise`, basta fazer o procedimento `await`.

As APIs fornecidas pelas plugins internas do muon possuem definições de tipos em TypeScript, conforme indicado em `muon.d.ts`.
Isso significa que, desde o momento da instalação do plugin muon, essas funcionalidades ficam disponíveis. Portanto, quando se utiliza TypeScript para escrever o código, é possível aproveitar os benefícios oferecidos por ferramentas como a importação de módulos virtuais, como `muon:executor`, ou por meio do controle de tipos na hierarquia de `window.muon`.

![intellisense](../../images/intellisense.png)

> Nota: Todas as funções de plugins só podem ser utilizadas aquelas que estão listadas na lista branca do trecho anterior.
> No entanto, a definição do tipo `muon.d.ts` é feita com base na suposição de que essas APIs realmente existem. Portanto, é necessário ter cuidado para evitar erros durante a execução, caso haja alguma informação que não esteja incluída na lista de permissões.

### Liberar os proxies das funções do plugin

Quando a função nativa do plugin retorna um objeto de função, no lado do JavaScript, isso significa que…
Será aceito como `MuonPluginFunctionProxy<TArgs, TResult>`.
Assim como acontece com as funções de plugins normais, a chamada do proxy também sempre retorna o valor `Promise`.

Depois de usar o proxy, por favor, chame o `release()`.

```typescript
// A função nativa do plugin retornou um objeto de função
const proxy = ...;

try {
  const result = await proxy("value");
  console.log(result);
} finally {
  // Liberar objetos de funções desnecessários
  proxy.release();
}
```

O proxy implementa o `Releaseable`. Além disso, `release()` e `[Symbol.dispose]()` realizam o mesmo processo de liberação.

Se o proxy for chamado após a chamada para o `release()`, o resultado será “rejected” `Promise`.
Além disso, se for passado um proxy que já foi liberado como um argumento de outra função plug-in, isso causará um erro de validação no argumento.
O GC também ajuda a liberar os finalizadores e as tarefas de processamento após o fim do contexto de execução do JavaScript na página. No entanto, tudo isso é apenas um mecanismo de fallback. Por favor, não confie nesses mecanismos como solução definitiva para a liberação dos recursos.

Os proxies obtidos a partir de valores de retorno nativos diferentes não garantem que sejam os mesmos objetos JavaScript, mesmo que representem a mesma função nativa.

Por outro lado, quando se passa, a partir do renderer, uma chamada de função JavaScript normal para o plugin, os parâmetros `release()` e `[Symbol.dispose]()` não são adicionados àquela chamada de função.
A função que `MuonAdhocLibrary.getFunction()` retorna também é diferente daquele proxy. A própria biblioteca é liberada por meio de `MuonAdhocLibrary.release()`.
