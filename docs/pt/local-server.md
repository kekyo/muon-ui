# Servidores HTTP e WebSocket locais

Na versão do muon com CEF, o aplicativo pode usar `muon.server` para iniciar um servidor HTTP e WebSocket acessível no mesmo computador. O JavaScript do navegador processa as requisições e o código nativo gerencia as conexões e a autenticação. O servidor dispensa o ambiente de execução do Node.js. Esse recurso não está disponível no Android.

O MCP é um protocolo que disponibiliza informações e operações do aplicativo a clientes de modelos de linguagem (LLM). Conecte a esse servidor um SDK do MCP compatível com navegadores para controlar o aplicativo em execução por meio de ferramentas como o Codex. Também é possível usar apenas uma API HTTP convencional ou WebSocket.

## Iniciar um servidor HTTP

Adicione `muon.server.createServer` às permissões dos plugins. No modo validate, importe a função de `muon:server`. No modo simple, use `window.muon.server.createServer`. [permissões dos plugins](./muon-plugins.md)

```ts
import { createServer } from "muon:server";

const server = await createServer({
  name: "automation",
  port: 8765,
  allowedOrigins: ["asset://main"],
});

const binding = await server.attach({
  fetch: async (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/status" && request.method === "GET") {
      return Response.json({ running: true });
    }
    return new Response("Not Found", { status: 404 });
  },
});

const address = await server.listen();
console.log(address.url); // http://127.0.0.1:8765

// Stop handling requests while keeping the listener.
await binding.detach();
// Release the listener and every connection.
await server.close();
```

`8765` e `/status` são exemplos. Escolha a porta e o caminho para o aplicativo. Chame `detach()` e `close()`, mostrados no fim do exemplo, quando quiser encerrar o servidor.

| Opção de criação | Descrição |
| --- | --- |
| `name` | Nomes não vazios, que não se repetem na mesma página. Com o formato UTF-8, o tamanho máximo de um nome é de 128 bytes. |
| `port` | Portos especificados entre 1025 e 65535. Não suporta atribuição dinâmica de portos. |
| `host` | Valor padrão `127.0.0.1`. Só é permitido `127.0.0.1` |
| `bearerToken` | Token compartilhado opcional. Sem ele, a autenticação Bearer fica desativada |
| `allowedOrigins` | Lista dos valores de Origin das páginas permitidas. Vazia por padrão. Até 64 entradas de no máximo 2048 bytes cada |

O Origin identifica a combinação de esquema, host e porta da página, como `asset://main` ou `http://localhost:5173`. A lista de permissões exige correspondência exata. Não aceita caminhos, consultas, curingas nem `null`.

Ao ser criado, o servidor ainda não escuta conexões. Registre os manipuladores com `attach()` antes de chamar `listen()`. Só pode haver um conjunto de manipuladores registrado por servidor de cada vez. Se `listen()` falhar por um conflito de porta, resolva o conflito e tente de novo.

`detach()` As requisições subsequentes serão atendidas pelo servidor 503. Se for necessário repetir o processo `attach()`, será possível utilizar o mesmo servidor novamente. `close()` Os servidores subsequentes não podem ser reutilizados; é necessário criá-los novamente. As operações de desativação e interrupção podem ser realizadas repetidamente.

## Escopo das conexões e autenticação

As conexões permitidas são apenas as de tipo IPv4 Loopback. O Loopback é um endereço utilizado para se conectar ao próprio dispositivo dentro do mesmo ambiente de rede. Para clientes externos, deve-se especificar o valor `http://127.0.0.1:<port>`. Não é suportado para IPv6, LAN público, servidores de autenticação TLS ou OAuth. No caso de WSL ou contêineres, pode haver diferentes endereços Loopback para o mesmo dispositivo.

| Uso | Configuração |
| --- | --- |
| Pode ser utilizado a partir da CLI do mesmo PC. | Normalmente sem Bearer. Aceita requisições sem Origin |
| Usado pelos clientes dentro do CEF. | `allowedOrigins` E também, adicione as configurações relacionadas à rede externa, conforme mencionado posteriormente. |
| Apenas para clientes dentro do CEF é permitido o uso desse recurso. | É necessário definir o “Bearer” mantido pelo aplicativo. O próprio porto TCP também pode ser conectado por outros processos locais. |
| Acesso de dentro e de fora do CEF | Utilizamos o mesmo servidor. Se for necessário definir o bearer, deve-se passar o mesmo valor para os clientes externos também. |

Sem o campo “Bearer”, a mesma sessão local no mesmo PC é considerada confiável. Não há distinção entre conexões provenientes de outros usuários de sistemas operacionais diferentes. O host aceita apenas os campos `127.0.0.1:<port>` ou `localhost:<port>`. As solicitações que contêm o campo “Origin” são verificadas através de uma lista de permissões. No entanto, como os programas locais podem enviar qualquer tipo de cabeçalho, essa verificação não serve para autenticar o processo.

Para tornar o “Bearer” válido, é necessário gerar e armazenar um token que seja difícil de ser deduzido pelo aplicativo. Esse token deve ser passado para o `bearerToken`. Os caracteres permitidos são do formato b64token, conforme definido no RFC 6750; ou seja, caracteres ASCII entre 1 e 4096. Por exemplo, o token pode ser gerado em `crypto.randomUUID()`. O cliente HTTP envia o `Authorization: Bearer <token>`. Pedidos inválidos ou não solicitados serão respondidos com o código 401 e a mensagem `WWW-Authenticate: Bearer`. Não inclua o token em URLs ou logs.

Não é possível considerar todas as solicitações que não têm origem definida como sendo provenientes do CLI. Também pode acontecer que, no caso de a obtenção de imagens ou na navegação pelo navegador, não seja aplicado o mecanismo de autenticação “Origin”. Para alterar o estado da solicitação para “GET” ou “HEAD”, use o parâmetro “Bearer” ou outros meios de autenticação, dependendo do propósito da aplicação. [Regras para adicionar Origin no padrão Fetch](https://fetch.spec.whatwg.org/#append-a-request-origin-header)

### Conexão a partir do CEF

Além do `allowedOrigins` do lado recebedor, também é permitida a comunicação externa para o `muon.json`. A seguir, estão as configurações para conectar-se ao servidor especificado pelo `asset://main`.

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "http://127.0.0.1:8765/**",
      "ws://127.0.0.1:8765/**"
    ],
    "localAccess": {
      "loopbackOrigins": [{ "scheme": "asset", "domain": "main" }]
    }
  }
}
```

`loopbackOrigins` refere-se à página de conexão. Se for permitida a utilização do Origin para desenvolvimento, é necessário distinguir essa configuração das configurações da aplicação de produto. [Configurações da rede externa](./external-network.md)

A solicitação de confirmação prévia do CORS, ou seja, a solicitação OPTIONS, é verificada e respondida pelo lado nativo do sistema. Nesse caso, o manipulador de solicitações da aplicação não é chamado. Na confirmação prévia, não é necessário solicitar o campo “Bearer”. No pedido principal, a autenticação é aplicada, como de costume. Não é possível sobrepor a permissão de CORS à resposta do aplicativo. O uso de cookies não é suportado pelo recurso CORS, que utiliza a opção `credentials: "include"`.

## Respostas HTTP e eventos enviados pelo servidor (SSE)

O método `fetch` recebe o objeto Request padrão como parâmetro e retorna o objeto Response padrão. Além de JSON e binários, é possível utilizar respostas sequenciais, que são representadas como `ReadableStream<Uint8Array>`. O SSE é um método de envio de eventos em formato de texto, com a resposta `Content-Type: text/event-stream`. O exemplo seguinte é utilizado em vez do método `attach()` da classe de inicialização.

```ts
const encoder = new TextEncoder();
const binding = await server.attach({
  fetch: () => {
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(encoder.encode('data: {"ready":true}\n\n'));
        controller.close();
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
    });
  },
});
```

Durante transmissões de longa duração, os dados são adicionados de acordo com os eventos do aplicativo. Quando a transmissão é interrompida, a assinatura também é cancelada. O muon lê os dados de acordo com o progresso da transmissão. Os dados não são armazenados de forma ilimitada no lado nativo do aplicativo. O próprio aplicativo deve controlar o fluxo de dados usando os caracteres `pull()` e `desiredSize`.

Para as exceções do handler antes do início da resposta, é retornado o valor 500. Em caso de erros no fluxo de dados após o início da resposta, a comunicação é interrompida. Quando ocorrem problemas de comunicação, as solicitações são abortadas, e o fluxo de resposta é cancelado. O processamento assíncrono próprio do aplicativo deve ser interrompido de acordo com o sinal recebido. A recepção do sinal EOF do TCP não é suficiente para distinguir o cliente que está esperando pela resposta; isso pode causar atrasos na detecção de interrupções no fluxo de dados.

O HTTP processa uma única solicitação por conexão. O recurso “keep-alive” e o “pipelining” não são oferecidos. Além disso, não existe compatibilidade direta entre o `http.Server` do Node.js e o Express.

## WebSocket

O handler será registrado para o mesmo `attach()`, no mesmo `websocket`. O `fetch` também é obrigatório. A seguir, apresentamos um exemplo de como permitir a conexão apenas com o `/echo`, em vez do `attach()`.

```ts
await server.attach({
  fetch: () => new Response("Not Found", { status: 404 }),
  websocket: {
    accept: (request) => new URL(request.url).pathname === "/echo" ? {} : false,
    message: async (socket, data) => {
      await socket.send(data);
    },
  },
});
```

| Manipulador | Comportamento |
| --- | --- |
| `accept(request)` | Retorne `false` para recusar com 403, `{}` para aceitar ou `{ protocol: "chat" }` para escolher um protocolo oferecido pelo cliente. |
| `open(socket)` | Após a conexão ser estabelecida, o sistema chama para a primeira mensagem que será enviada. Isso pode ser feito a qualquer momento. |
| `message(socket, data)` | O texto é recebido como um string, enquanto o binário é recebido como um array de tipo Uint8Array. É possível escolher qualquer valor para esses tipos de dados. |
| `close(socket, event)` | É chamado uma vez no final do processo. O evento é `{ code, reason, wasClean }`. Pode ser qualquer valor. |

Os manipuladores de conexão possuem os valores `id`, `request`, `protocol`, `send(data)` e `close(code?, reason?)`. O valor `request` é o mesmo que o objeto `accept`. É possível acessar o caminho de conexão e a origem da conexão. O signal é interrompido quando a conexão é detectada. As informações de autorização e as informações de identidade específicas do bearer são excluídas dessa solicitação.

Os Promise `open` e `message` aguardam em ordem, por conexão. Outras conexões podem ser processadas em paralelo. `send()` espera pela resposta do envio anterior antes de realizar o próximo envio. O sucesso do envio é indicado pelo sistema operacional. Não há garantia de que a recepção e processamento do conteúdo serão realizados. Em caso de exceções, a conexão é encerrada com o número 1011.

Durante a execução do handler, o sistema continua a receber dados. Se não houver dados recebidos, o TCP é encerrado ou um erro é detectado, e o processo é interrompido. Se houver dados já recebidos, o processamento desses dados é adiado até que o handler seja concluído. Isso pode causar atrasos na detecção de encerramentos subsequentes. Os prazos de processamento necessários devem ser definidos pelo aplicativo.

O valor padrão de `close()` é 1000. O motivo é “vazio”. O Promise é concluído após o envio da chamada close, sem esperar pela resposta do outro lado. Se o processo não for concluído em 5 segundos, a comunicação será interrompida. Os valores válidos para o “code” são aqueles entre 1000 e 1011, excluindo os valores 1004, 1005 e 1006. Também são válidos os valores entre 3000 e 4999. O motivo pode conter até 123 bytes, em formato UTF-8. Os valores 1012 e 1014 não são válidos. [Validação do código de fechamento na versão usada do Wslay](https://github.com/tatsuhiro-t/wslay/blob/release-1.1.1/lib/wslay_event.c#L554-L558)

O sistema suporta o protocolo “ping-to-pong”, divisão de quadros, além da verificação do texto em formato UTF-8. Não são fornecidas opções de compressão ou expansão de dados. As notificações de desconexão que não ocorreram após a conclusão normal do processo de comunicação são representadas pelo código 1006, com motivo vazio e o valor `wasClean: false`. O código 1005 indica que não houve nenhum código associado à conclusão do processo de comunicação. Ambos os códigos não podem ser utilizados para fins de envio de mensagens.

### Autenticação WebSocket pelo navegador

Se não houver um “Bearer”, pode-se usar o padrão `new WebSocket(url)`. Se houver um “Bearer”, são fornecidos dois protocolos especiais para os navegadores que não permitem a especificação de qualquer cabeçalho de autorização. [Interface padrão do WebSocket](https://websockets.spec.whatwg.org/#the-websocket-interface)

```ts
const credential = "muon.bearer." + btoa(token)
  .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const socket = new WebSocket("ws://127.0.0.1:8765/echo", [
  "muon.auth",
  credential,
]);
```

`token` é o campo de caracteres ASCII definido no servidor. Após a verificação no lado nativo, os candidatos à autenticação são excluídos da cabeça de resposta. Também não é retornado como protocolo de resposta. Se o aplicativo não escolher nenhum protocolo, deve-se usar `muon.auth`. Se o aplicativo escolher outro protocolo, esses candidatos também devem ser incluídos na lista de opções. Clientes externos podem usar o protocolo padrão de autenticação, mas a combinação desses dois métodos de autenticação é recusada.

## Expor ferramentas MCP

O processamento das solicitações específicas para o MCP é feito no lado do aplicativo. A seguir, apresentamos um exemplo que utiliza o TypeScript SDK 2.3.1 e o Zod 4.6.7, que foram testados. [Servidor do SDK compatível com os padrões da web](https://ts.sdk.modelcontextprotocol.io/v2/serving/web-standard.html)

```sh
npm install @modelcontextprotocol/server@2.3.1 zod@4.6.7
```

```ts
import { createServer } from "muon:server";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

let value = "initial";
const handler = createMcpHandler(() => {
  const mcp = new McpServer({ name: "muon-app", version: "1.0.0" });
  mcp.registerTool("read_state", {
    description: "Read the current application value.",
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true },
  }, async () => ({ content: [{ type: "text", text: value }] }));
  mcp.registerTool("write_state", {
    description: "Set the application value.",
    inputSchema: z.object({ value: z.string().max(4096) }),
  }, async (input) => {
    value = input.value;
    return { content: [{ type: "text", text: value }] };
  });
  return mcp;
}, { responseMode: "sse" });

const server = await createServer({
  name: "mcp", port: 8765, allowedOrigins: ["asset://main"],
});
await server.attach({
  fetch: async (request) => new URL(request.url).pathname === "/mcp"
    ? await handler.fetch(request)
    : new Response("Not Found", { status: 404 }),
});
await server.listen();
```

Este SDK cria um servidor MCP para cada solicitação recebida. Portanto, o estado do aplicativo é mantido fora do “factory”. No final, os métodos `await server.close()` e `await handler.close()` são chamados. O método de comunicação do MCP é o Streamable HTTP; não se trata de uma conexão padrão com o WebSocket.

Os exemplos de configuração do Codex são os seguintes. Se a opção “Bearer” estiver ativada, deve-se adicionar o caractere `bearer_token_env_var = "MUON_MCP_TOKEN"` ao mesmo item, e o token deve ser configurado para a mesma variável de ambiente. A execução da ferramenta também leva em consideração as configurações de autorização do lado do cliente. [Configurações de MCP do Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

```toml
[mcp_servers.muon_app]
url = "http://127.0.0.1:8765/mcp"
```

Exemplos de registros sem autenticação no Claude Code são os seguintes. Quando se utiliza o “Bearer”, é possível especificar o campo “Authorization” no endereço HTTP `headers`. [Configurações de MCP no Claude Code](https://code.claude.com/docs/en/mcp)

```sh
claude mcp add --transport http muon-app http://127.0.0.1:8765/mcp
```

No SDK do CEF e no Codex CLI 0.163.0, foi verificado como é possível obter e atualizar informações sobre o estado “Bearer” e “NãoBearer”. Os clientes dentro do CEF utilizam o dia 2026-07-28 como data de referência. Também foi verificado como é possível negociar com clientes externos de acordo com métodos antigos. A verificação da conexão real com o Claude Code foi omitida. Isso não significa que todas as funcionalidades do SDK e as versões futuras serão compatíveis com este produto.

## Ciclo de vida e limites

O servidor pertence à página de onde foi criado. A execução do MPA é interrompida devido às mudanças de tela, ao recarregamento, à eliminação de quadros, ou ao encerramento da aplicação em si. A configuração que utiliza o SPA para manter as páginas pode continuar a ser utilizada. No entanto, não há nenhuma indicação de como se pode estender a vida útil do aplicativo como um todo.

Ao cancelar a registração, é enviado um erro 503 para as solicitações que ainda não foram respondidas. Além disso, as conexões HTTP e SSE em uso, bem como as conexões WebSocket, são encerradas. As solicitações antigas não são reenviadas para novas registrações. É possível que a comunicação seja interrompida logo após a atualização do aplicativo. Portanto, é necessário que o aplicativo tome medidas para evitar operações duplicadas.

| Item | Limite |
| --- | --- |
| Servidores | 32 por aplicativo |
| Conexões e solicitações pendentes | 32 por servidor |
| Corpo da solicitação HTTP | 1 MiB |
| Cabeçalhos da solicitação HTTP | 32 KiB na transmissão, até 128 cabeçalhos. O destino da solicitação pode ter até 8 KiB |
| Solicitação HTTP completa | 1 MiB + 64 KiB, incluindo o corpo e os metadados |
| Corpo da resposta HTTP | Transmissão em fluxo sem limite de tamanho total |
| Mensagem WebSocket | 1 MiB em cada direção |
| Fila de envio do WebSocket | 1 MiB, até 128 mensagens |
| Mensagens WebSocket retidas por operação de recebimento | 1 MiB, até 32 mensagens |

Não há prazos fixos para as requisições HTTP ou para o processamento dos aplicativos. Os prazos necessários e as envios periódicos devem ser definidos no próprio aplicativo. Se o limite for excedido, a requisição será rejeitada ou a conexão será interrompida.
