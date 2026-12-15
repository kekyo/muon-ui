# Desenvolvimento de plugins do muon

Os plugins do muon são implementados em C/C++ e usam uma ABI C comum no Linux e no Windows com CEF e no Android. Para criar um projeto independente, verificar os pré-requisitos, escolher entre Make e CMake e distribuir pelo npm, consulte [Guia do SDK](muon-plugin-sdk.md). A seguir, apresentamos a API nativa e as regras de chamada.

## Resumo

Tomando como exemplo a versão desktop do CEF, vou explicar o processo de inicialização dos plugins e a chamada das funções relacionadas.

### Inicializar e conectar o plugin

Seguindo as instruções contidas em `muon.json`, a biblioteca so/dll que contém o plugin muon é carregada. Além disso, ela é inicializada de forma que possa ser acessada pela aplicação muon.

- As plugins fornecem um ponto de entrada chamado `muon_init_plugin()`. Quando o aplicativo muon chama esse ponto de entrada, isso serve como um motivo para a inicialização. Com base nas informações retornadas, uma série de funções JavaScript é exibida no lado do aplicativo muon.
- Nesse momento, a extensão muon é carregada no processo chamado “Browser Process” do CEF. O CEF também possui processos de renderização diferentes para cada janela do navegador. O “Browser Process”, por sua vez, é um processo de gestão separado desses processos de renderização.
  Portanto, o plugin muon não opera diretamente com cada processo de renderização.
- Com base nos metadados do ponto de entrada da função do plugin, o “wireing” é realizado para que o muon possa estabelecer comunicação IPC com o mundo do JavaScript.
  O muon prepara as chamadas de funções JavaScript como mensagens de comunicação entre processos (IPC) destinadas ao processo do navegador. A comunicação é transparente.
- Por fim, se necessário, insira o código JavaScript personalizado a partir da plataforma de plugins.
  Nas etapas de wiring mencionadas acima, existem restrições quanto à forma de representação dos parâmetros e dos valores de retorno. Por isso, é possível inserir código de conversão do JavaScript, de modo que a definição seja mais fácil de ser utilizada no JavaScript.
  Como se trata de uma opção, se o funcionamento do sistema pudesse ser alcançado apenas com as regras de cabeamento padrão, então não seria necessário inserir código JavaScript no código-fonte do sistema.

### Chamar funções do plugin em um aplicativo muon

Quando o JavaScript de um aplicativo muon chama uma função exposta, o processo de renderização envia a solicitação ao processo do navegador por IPC.
O IPC funciona como uma espécie de RPC (Remote Procedure Call). Portanto, do ponto de vista do JavaScript, parece que estamos simplesmente chamando uma função do plug-in.

As solicitações que são transferidas para o processo do navegador são chamadas pelas funções específicas do plug-in (implementadas em C ou C++). Assim, o seu código nativo tem a oportunidade de ser executado.
No entanto, como as funções dos plugins sempre retornam o valor `Promise`, as funções no código nativo também precisam considerar o processamento assíncrono.

Quando se trata de implementação em C/C++, não existe um procedimento padrão para substituir o caractere `Promise`. Por isso, é necessário definir a sintaxe da função com base nas seguintes regras.
Por exemplo, vamos supor que, do ponto de vista do JavaScript, essa função seja a seguinte (para fins de explicação, vou escrevê-la em TypeScript)

```typescript
// A sintaxe das funções que os plugins disponibilizam
function plugin_add(a: number, b: number) : Promise<number> { ... };
```

O código em C(C++) correspondente é o seguinte

```cpp
#include "muon_plugin_api.h"

// Código C++ do lado dos plugins
extern "C" void plugin_add(muon_completion_func comp, int32_t a, int32_t b) {
  const auto result = a + b
  // Em vez de retornar um valor de retorno, chama-se o valor `comp`
  comp(&result, nullptr);
}
```

`comp` Indica uma função de continuação de execução. Ao chamar essa função, é retornado um valor de retorno.
Essa forma pode parecer estranha à primeira vista. No entanto, a vantagem é que tanto no caso em que o resultado é retornado imediatamente, quanto no caso em que a retorno do resultado é retardado, ambos os casos podem ser resolvidos da mesma maneira.

Quando o processamento da função leva muito tempo, ou seja, quando é necessário tratar o processo de forma assíncrona, é possível armazenar o valor armazenado em `comp`. Depois, ao término do processamento, pode-se chamar o valor armazenado em `comp`, para que seja notificado o término do processo de forma assíncrona.
Pode-se considerar que se trata simplesmente de uma função de callback que serve para notificar sobre o resultado obtido.

### Recursos para operações assíncronas

Dessa forma, todas as funções de plugins são compatíveis com o processamento assíncrono, de forma nativa.
Por outro lado, todas as funções de plugins não devem bloquear o processamento por um longo período de tempo.
Por exemplo, na versão de desktop, a chamada das funções de plugins utiliza os threads do CEF. Portanto, se o processamento for bloqueado aqui, isso afetará o funcionamento do CEF.

O CEF é um motor que serve como base para o Chromium. Ao utilizá-lo, os usuários finais podem esperar uma experiência de navegação semelhante à do Chromium/Chrome.
No entanto, se os threads forem bloqueados dentro das funções de plugin, isso pode afetar diretamente o funcionamento da janela de navegação do CEF.

Quando ocorrem atrasos devido às operações de entrada/saída, é necessário utilizar operações de entrada/saída assíncronas.
Se o processo de cálculo que depende da CPU durar por muito tempo, será necessário desativar o processador de trabalho. Quando o processo de cálculo for concluído, será chamado o valor `comp`.

É possível implementar tudo isso em linguagem C. No entanto, como o muon utiliza o caractere [`cardio`](https://github.com/kekyo/cardio/) internamente, você pode simplificar bastante a implementação no seu projeto de plugin, utilizando o caractere `cardio`.
No `cardio`, é possível utilizar os recursos `co_await` e `co_return`, que estão disponíveis a partir da versão C++20. Isso permite que se crie código mais legível, sem a necessidade de utilizar chamadas de função.
Claro, também é possível usar outras bibliotecas que suportam processamento assíncrono.

O exemplo de implementação do plugin muon está localizado na diretório [`core/common-test/plugins/`](../../core/common-test/plugins). Você pode usá-lo como referência.
Essas são implementações destinadas aos testes do `muon-core`. Como se trata de implementações em pequena escala, adaptadas aos casos de teste, acredita-se que a implementação seja bastante simples e fácil de entender.

### Metadados da assinatura

A configuração de fios das funções de plugin é realizada utilizando o valor [`tra-ffic`](https://github.com/kekyo/tra-ffic/).
Atualmente, o `tra-ffic` só consegue lidar com definições de tipos limitadas. Ou seja, ele só consegue lidar com tipos primitivos, tipos de strings, tipos de funções, bem como tipos que envolvem funções.
Essas informações não são fornecidas como “informações de tempo de execução”, nem no código nativo do JavaScript, nem no código nativo do C/C++.
Portanto, para que o wiring seja realizado com sucesso e o IPC possa ser implementado, é necessário que os desenvolvedores forneçam essas informações de metadados através dos plugins.

Vamos mostrar um exemplo da definição de metadados para o valor `plugin_add()` da seção anterior

```cpp
// Definição do tipo i32_t (int32_t)
static const muon_type_descriptor type_i32 = {
  MUON_TYPE_I32,
  nullptr,
};

// Definição do grupo de parâmetros
static const muon_type_descriptor plugin_add_args[] = {
  type_i32,   // O tipo do parâmetro “a”
  type_i32,   // O tipo do parâmetro b
};

// Definição de um grupo de funções públicas
static const muon_plugin_function_metadata plugin_function = {
  "plugin_add",  // Nome da função
  reinterpret_cast<muon_native_function>(&plugin_add),  // Pontos de entrada da função
  {2, plugin_add_args, &type_i32},  // Definição da sigla da função (número de parâmetros, definição dos parâmetros, tipo de valor retornado)
  nullptr
};
```

Dessa forma, é necessário definir, no código C/C++, quais são os parâmetros e os tipos de valores que a função de plugin pode receber ou retornar.
Essas definições são, ainda, representadas como uma lista de todas as funções presentes no espaço de nomes. No final, o resultado será um valor entre `muon_init_plugin()`.

Apresentamos a implementação final do valor `muon_init_plugin()`

```cpp
// Lista de funções dentro do espaço de nomes de plugins
static const muon_plugin_function_metadata* const plugin_functions_pointers[] = {
  &plugin_function,
  nullptr
};

// Definição do espaço de nomes de plugins
static const muon_plugin_namespace plugin_namespace = {
  "foobar.baz",               // Nome do espaço de nomes
  nullptr,
  plugin_functions_pointers   // O conjunto de funções dentro deste espaço de nomes de plugins
};

// Lista de espaços de nomes (um plug-in pode suportar vários espaços de nomes)
static const muon_plugin_namespace* const plugin_namespaces_pointers[] = {
  &plugin_namespaces,
  nullptr,
};

// Definição de metadados de plug-in
static const muon_plugin_metadata plugin_metadata = {
  plugin_namespaces_pointers,
};

// Funções de inicialização
extern "C" const muon_plugin_metadata* muon_init_plugin(
  const muon_plugin_init_context* context) {

  // É possível acessar os valores da chave “config” a partir do arquivo muon.json
  const auto* value = muon_plugin_get_config_value(context, "foobar.startAt");

  // Retorno dos metadados
  return &plugin_metadata;
}
```

### Interromper o monitoramento ao fechar a página

Quando várias páginas monitoram eventos com o mesmo plugin, para desativar o monitoramento apenas das páginas fechadas, é necessário um identificador que associe a inscrição com a desinscrição. Se o número de parâmetros da função a ser exibida no espaço de nomes for definido como `MUON_RENDERER_SCOPED_ARGS(n)`, então muon passará o identificador do chamador da função.

Por exemplo, quando se quer publicar um valor sem parâmetros, como `watch()`, a sigla para isso é `{MUON_RENDERER_SCOPED_ARGS(0), nullptr, &type_void}`. Aqui, `type_void` é o descriptor de tipo de `MUON_TYPE_VOID`. Na implementação em C++, isso é declarado como `void watch(muon_completion_func complete, const char* owner_token)`. Em JavaScript, é chamado de `await watch()`.

Ao fazer o registro, copie a string `owner_token` e salve-a, juntamente com as notificações. As chamadas feitas da mesma página utilizam o mesmo identificador. Nas páginas recarregadas, serão utilizados novos identificadores. Use a função registrada em `muon_plugin_metadata`, no campo `renderer_context_released`, para desativar as notificações relacionadas aos identificadores indicados.
