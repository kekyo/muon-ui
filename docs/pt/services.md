# Serviços em segundo plano

O serviço muon é uma unidade de execução que permite que os processos necessários continuem a ser realizados, mesmo após a fechamento da tela. No Linux e no Windows, a versão CEF permite escolher entre os métodos de implementação nativa, QuickJS ou Node.js. No Android, é possível utilizar o método nativo ou QuickJS.

| `runtime` | Implementação e recursos disponíveis | Backends compatíveis |
| --- | --- | --- |
| `native` | C/C++ e SDKs de serviços públicos | CEF・Android |
| `quickjs` | JS/TS, e os plugins nativos que são explicitamente permitidos pelo aplicativo. | CEF・Android |
| `node` | APIs integradas ao JS/TS e Node.js; dependência do npm. | CEF |

Os serviços são registrados com nomes correspondentes a `muon.json`. É possível registrar vários serviços no mesmo aplicativo. O nome do serviço é obtido através da interface do usuário, e o método relacionado a esse serviço é chamado a partir desse nome. Um ciclo de execução é considerado como o período entre o início e o fim da execução de um serviço. Os serviços cuja configuração de permanência está ativada (como indicado em `autostart`) continuam a executar-se mesmo depois que a interface do usuário libera o acesso a eles. Não é possível que a interface do usuário seja fechada apenas após o término da execução do serviço.

É possível testar o exemplo de como salvar os textos da tela e reabrir a página para ler novamente, usando o [Criar um serviço de notas com o QuickJS](quickjs-service-tutorial.md).

## Quando usar um Web Worker, um Service Worker ou um serviço do muon

Um [Web Worker](https://developer.mozilla.org/pt-BR/docs/Web/API/Web_Workers_API) executa cálculos em uma thread separada para manter a interface responsiva. Aqui, Web Worker se refere a um worker dedicado criado por uma página.
Um [Service Worker](https://developer.mozilla.org/pt-BR/docs/Web/API/Service_Worker_API) registrado no navegador pode atender às solicitações das páginas.
Um serviço do muon é executado em um processo separado da interface.

| Opção | Exemplo de uso | Como é iniciado | Quando a última página é fechada |
| --- | --- | --- | --- |
| Web Worker | Agregar um grande volume de dados | A página chama `new Worker(...)` | Para quando a página que o criou é fechada. |
| Service Worker | Responder a solicitações offline usando o cache | Ocorre um evento como `fetch` | O registro permanece. Se o worker parar, [o próximo evento o reinicia](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope). |
| Serviço do muon | Comunicar-se com um dispositivo conectado | A página chama `acquire(id)` ou o serviço inicia automaticamente | Normalmente para. Continua em execução se `autostart` estiver ativado. |

> No Android, aplicam-se os [requisitos dos serviços em primeiro plano](#requisitos-de-execução-no-android).

Imagine, por exemplo, um aplicativo que permite criar notas e enviá-las em lotes a um servidor. Veja como o aplicativo pode continuar enviando as notas pendentes uma por vez e recebendo novas notas de outros aplicativos no mesmo computador após o fechamento da janela.

### Continuar enviando notas depois de fechar a janela

Se um Web Worker enviar uma nota por vez e você fechar a página durante o envio da primeira, ele não conseguirá iniciar o envio da segunda.

Para deixar o envio a cargo de um serviço QuickJS, autorize o destino em [`io.http.origins`](#arquivos-http-e-servidor-local-nos-serviços) e passe todas as notas de uma vez ao serviço.
O serviço deve chamar [`context.retainWork()`](#referências-e-inicialização-automática) antes de confirmar à página que aceitou a tarefa. Você pode então fechar a janela e o serviço continuará enviando as notas restantes, mesmo com `autostart` desativado.
Ao concluir a tarefa, chame a função retornada por `context.retainWork()`, mesmo se o envio falhar.

### Receber notas de outro aplicativo no mesmo computador

O [evento `fetch`](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/fetch_event) de um Service Worker permite tratar as solicitações feitas pelo navegador. Uma solicitação HTTP enviada diretamente por outro aplicativo não dispara esse evento.

Ative `autostart` e conceda a permissão `io.server.listen` ao serviço do muon. Ao iniciar o serviço, abra uma porta em `127.0.0.1` com [`context.server.listen()`](#arquivos-http-e-servidor-local-nos-serviços). Assim, o serviço pode continuar aceitando conexões depois que a janela for fechada.
Por exemplo, ele pode usar o corpo de uma solicitação `POST` como texto de uma nova nota.

## Seu primeiro serviço em TypeScript

Vamos adicionar o SDK ao aplicativo muon existente. Para a construção dos serviços baseados no QuickJS e no Node.js, é necessário o uso do Vite 8 ou superior.

```bash
npm install -D muon-plugin-sdk
```

É criado o método `services/echo.ts`. O método `interface` define os métodos que podem ser chamados, bem como os tipos dos parâmetros e valores de retorno. Além disso, ele define os eventos de notificação. O método `start` é chamado a cada inicialização do serviço, e retorna a implementação do método e as procedimentos de encerramento.

```ts
import { defineService, defineServiceInterface } from 'muon-plugin-sdk/services';

export default defineService({
  interface: defineServiceInterface({
    schemaVersion: 1,
    methods: {
      echo: { parameters: ['string'], returns: 'string', errors: [] },
    },
    events: {},
  }),
  start: () => ({
    methods: { echo: (_call, text) => text },
    stop: async () => {},
  }),
});
```

É adicionado ao `muon.json`. Se o `autostart` for omitido, o processo será executado apenas enquanto o dados são obtidos da tela.

```json
{
  "services": {
    "echo": { "runtime": "quickjs", "entry": "services/echo.ts" }
  },
  "plugin": {
    "mode": "simple",
    "plugins": [{ "name": "internal", "allow": ["muon.services.*"] }]
  }
}
```

Crie o aplicativo, que inclui os serviços necessários. Em seguida, execute o gerenciador de instalação para realizar a instalação do aplicativo no dispositivo.

```bash
npx muon build --target linux-amd64
```

Para Windows, deve-se especificar `windows-amd64` ou `windows-i686`. Para Android, deve-se especificar `android`. No caso de Android, o arquivo APK gerado será instalado. Durante o desenvolvimento do CEF, é possível executar o mesmo definição de serviço a partir de `npx muon run` ou `npx vite`. No Vite, as alterações nos serviços também são refletidas. Para mais detalhes, consulte [Inicialização e atualização durante o desenvolvimento](#inicialização-e-atualização-durante-o-desenvolvimento).

Na tela, a referência é obtida e, em seguida, é chamada. Após o uso, a referência é liberada.

```ts
const services = window.muon.services;
if (!services) throw new Error('Service access is not enabled');
const handle = await services.acquire('echo');
try {
  const reply = await handle.call('echo', ['Hello']);
  console.log(reply);
} finally {
  await handle.release();
}
```

No modo `validate`, conceda ao chamador a permissão `muon.services.*` nas configurações habituais de plugins e importe funções como `acquire` de `muon:services`. A definição do serviço e as permissões da interface são configuradas separadamente.

## Transformar um serviço QuickJS em um projeto npm

Para gerenciar as dependências de cada serviço separadamente, especifique `project` e `entry` no `muon.json` do aplicativo. O caminho de `project` é relativo ao diretório que contém `muon.json`, e o de `entry` é relativo ao projeto do serviço. Se o serviço especificar apenas `entry`, o caminho é relativo ao diretório de `muon.json`.

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "project": "./services/worker",
      "entry": "src/service.ts"
    }
  }
}
```

Os exemplos incluídos no SDK contêm informações sobre dependências, arquivos de bloqueio, verificação de tipos e configurações do Vitest. É possível copiar esses exemplos do SDK instalado no aplicativo e testá-los na diretório de serviços. Ao retornar à raiz do aplicativo, é possível usar as mesmas definições em `npx muon run`, `npx vite dev` e `npx muon build --target linux-amd64`.

```sh
mkdir -p services
cp -R node_modules/muon-plugin-sdk/examples/services/quickjs-project services/worker
cd services/worker
npm install
npm run typecheck
npm test
```

No `tsconfig.json`, no `compilerOptions`, são especificados os valores `"strict": true`, `"lib": ["ES2022"]` e `"types": ["muon-plugin-sdk/service-globals"]`. O tipo do serviço pode ser importado a partir de `muon-plugin-sdk/services`. O criador do projeto resolve as dependências do npm utilizadas pelo serviço e as integra no código JS. No QuickJS, é recomendado escolher dependências que funcionem apenas em JS. Se você incluir dependências que exigem módulos integrados ao Node.js ou extensões nativas, isso causará problemas durante o processo de compilação.

## Obter os motivos de início e encerramento

A função `start(context)` é chamada a cada nova execução do serviço. `context.startReason` indica o motivo do início dessa execução. Se a interface se reconectar durante a execução, a mesma instância responderá às chamadas.

| Motivo do início | Evento |
| --- | --- |
| `acquire` | Obtenção de referências a partir da tela |
| `app-start` | Início do processo de execução do aplicativo, devido às configurações padrão ativadas ao iniciar o aplicativo. No Android, isso também inclui o caso em que o aplicativo é iniciado com as mesmas configurações, mesmo após o dispositivo ser reiniciado. |
| `login-autostart` | Iniciado a partir da registração de login no PC. |
| `autostart-enabled` | Ação de ativar a configuração de permanência durante o uso. |
| `development-update` | Atualização do serviço em desenvolvimento |

Quando a interrupção começa, o `context.signal` e o `signal` da chamada em execução são cancelados. O método `stop(info)`, quando o processo de inicialização é bem-sucedido, é chamado apenas uma vez. A razão pela qual o processo foi aceito pela primeira vez é armazenada em `info.reason`. Ao salvar o arquivo após o processo de conclusão, por favor, forneça o valor de `info.signal`. Se for possível obter um prazo, é possível verificar o número de milissegundos restantes em `info.remainingMs`.

| Motivo da parada | Evento |
| --- | --- |
| `reference-released` | A última referência foi liberada. |
| `app-exit` | Foi solicitado o fechamento de todo o aplicativo. |
| `session-ending` | A sessão de usuário do PC foi concluída, ou recebi uma notificação de encerramento do dispositivo no Android. |
| `development-update`, `development-exit` | Atualização do serviço em desenvolvimento, ou término das comandos de desenvolvimento. |
| `execution-timeout` | O sistema de gestão notificou o período de validade do serviço. |
| `host-stop` | O host recebeu uma solicitação de encerramento comum. |

Por exemplo, é possível registrar separadamente o momento em que o serviço é iniciado durante o login no PC, e o momento em que a notificação de término da sessão é recebida. Neste exemplo, no campo `io.fs.data`, deve-se especificar `read-write`. Para testar o início do serviço durante o login, é necessário ativar a configuração de permanência do serviço.

```ts
import { defineService, defineServiceInterface } from 'muon-plugin-sdk/services';

export default defineService({
  interface: defineServiceInterface({ schemaVersion: 1, methods: {}, events: {} }),
  start: async (context) => {
    if (context.startReason === 'login-autostart') {
      await context.fs.writeText('login-start.txt', new Date().toISOString(), {
        signal: context.signal,
      });
    }
    return {
      methods: {},
      stop: async (info) => {
        if (info.reason === 'session-ending') {
          await context.fs.writeText('session-end.txt', new Date().toISOString(), {
            signal: info.signal,
          });
        }
      },
    };
  },
});
```

No Windows e no Linux, quando o pedido de encerramento da sessão é cancelado, o serviço continua a funcionar. No Linux, é necessário que haja um portal de desktop que funcione como um meio de notificação das sessões. No Android, o host do serviço recebe as notificações relacionadas ao seu funcionamento. Caso o host não consiga notificar o encerramento da sessão, devido a falhas ou desligamentos, o comando `stop` não será chamado. [Notificação de encerramento do Windows](https://learn.microsoft.com/en-us/windows/win32/shutdown/wm-endsession) [Notificações de sessões no Linux](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Inhibit.html) [Notificação de encerramento do Android](https://developer.android.com/reference/android/content/Intent#ACTION_SHUTDOWN)

## Arquivos, HTTP e servidor local nos serviços

Para cada serviço, as operações a serem realizadas são permitidas nos campos `io` da tabela `muon.json`. As permissões exibidas na tela não são herdadas. O exemplo a seguir indica que é permitido ler e escrever no espaço reservado, obter os valores iniciais dentro do projeto, realizar comunicações HTTP com um único origem, e aguardar em um loop de retorno. A origem é uma combinação de esquema, nome do host e porta.

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "project": "./services/worker",
      "entry": "src/service.ts",
      "io": {
        "fs": { "data": "read-write", "assets": { "initial": "assets/initial.bin" } },
        "http": { "origins": ["https://api.example.org"] },
        "server": { "listen": true }
      }
    }
  }
}
```

- Em `context.fs`, `readBytes` e `writeBytes` trabalham com `Uint8Array`, e `readText` e `writeText` com texto UTF-8. Os nomes de arquivo são caminhos relativos à área de armazenamento. A área padrão `data` é exclusiva do serviço. A gravação substitui o arquivo de forma atômica. Se falhar antes da substituição, o conteúdo original é preservado. Também é possível usar `mkdir`, `list` e `rename`. O tamanho máximo de um arquivo é de 1 MiB.
- Lê os valores iniciais que foram combinados em `context.fs.readBytes('initial', { area: 'assets' })`. A chave de `assets` representa o nome lógico, e o valor é o arquivo dentro do projeto. As áreas adicionais são designadas em `fs.directories`, separadamente, como mostrado em `{"path":"/absolute/path","access":"read"}`. `read-write` também permite a escrita de dados nessa área. A API comum rejeita caminhos ou links que vão para fora das áreas designadas.

  No exemplo do método “Restaurar para o valor inicial”, o ativo incluído é lido, e os arquivos exclusivos para o serviço são substituídos. `context` é o argumento de `start`, e `call` é o primeiro argumento do método público.

  ```ts
  const initial = await context.fs.readBytes('initial', {
    area: 'assets',
    signal: call.signal,
  });
  await context.fs.writeBytes('state.bin', initial, { signal: call.signal });
  ```

- O `context.http.request({ url, method, headers, body, responseType, signal })` retorna os valores de `status`, bem como os nomes em letras minúsculas dos parâmetros `headers` e `body`. O texto, por padrão, é convertido em formato binário. Além disso, com `responseType: 'text'`, o texto é convertido para o formato UTF-8. 4xx e 5xx também podem ser lidos como respostas HTTP. A redirecionamento é permitido até 5 vezes. Além disso, a destinação da conexão também deve ser feita apenas para origens permitidas. No HTTPS, as certificações e os nomes de host são verificados com base nas configurações de confiança do sistema operacional. O texto da solicitação e da resposta tem um tamanho de 1 MiB cada. A quantidade de solicitações simultâneas é limitada a 8 solicitações por geração. `timeoutMs` refere-se a um período de tempo que inclui o redirecionamento. O valor padrão é 30000, e o intervalo de valores permitidos é de 1 a 120000.

  Esse método utiliza o método GET para obter o status do pedido. Se o status for 200, o conteúdo do pedido é retornado como uma string. Se na declaração do método for especificado `errors: ['http-status']`, então os outros status serão tratados como erros no lado do usuário. Ao testar, basta substituir `url` pelo URL real da API, e especificar `io.http.origins` como o endereço de origem. Quando a tela cancela a chamada, também serão cancelados todos os pedidos HTTP que utilizam o mesmo `signal`.

  ```ts
  const reply = await context.http.request({
    url: 'https://api.example.org/status',
    responseType: 'text',
    timeoutMs: 5000,
    signal: call.signal,
  });
  if (reply.status !== 200) {
    throw Object.assign(new Error('HTTP ' + reply.status), { code: 'http-status' });
  }
  return reply.body;
  ```

- `context.server.listen({ name, port, fetch, websocket, allowedOrigins, bearerToken })` espera no porto 1025, de `127.0.0.1`, com valores entre 65535. `fetch` recebe as solicitações de `method`, `url`, `headers` e `body`. Em seguida, retorna o status da solicitação, a cabeça da mensagem, o texto ou o conteúdo binário da mensagem. Quando se utiliza WebSocket, a conexão é aceita através do `websocket.accept`, e strings ou valores binários são recebidos através do `message`. O host verifica se “Host” e “Origin” estão corretos. Se o `bearerToken` for especificado, a autenticação também é realizada. O valor de retorno `close()` é utilizado para fechar a conexão. Para serviços de espera contínuo, a espera continua mesmo após a tela ser fechada; a conexão é encerrada quando a sessão é interrompida.

  Em seguida, vem o conteúdo do `start`. O texto da solicitação HTTP ou a mensagem enviada via WebSocket é retornado tal como foi recebido. Se o serviço for obtido e o `curl --data hello http://127.0.0.1:43123/` for executado, a resposta será o `hello`. No caso de conexão através do navegador, por favor, especifique o endereço original da página de conexão como `allowedOrigins`.

  ```ts
  const listener = await context.server.listen({
    name: 'echo',
    port: 43123,
    allowedOrigins: ['https://app.example.org'],
    fetch: (request) => ({ body: request.body }),
    websocket: {
      accept: () => ({}),
      message: async (socket, data) => await socket.send(data),
    },
  });
  return { methods: {}, stop: async () => await listener.close() };
  ```

Ao se conectar a um dispositivo que tenha a configuração “Bearer”, via HTTP, é necessário especificar `Bearer <token>` na cabeça de autorização. No caso dos clientes WebSocket do navegador, é preciso especificar `muon.auth` como sub-protocolo, e também a string que contém o token, convertido para formato Base64URL, seguida por `muon.bearer.`. [Exemplos de autenticação com WebSocket](local-server.md#autenticação-websocket-pelo-navegador)

Os erros relacionados às APIs comuns podem ser identificados em `isServiceIoError(error)`. Se `error.code` não for permitido, ocorre `permission-denied`; se a verificação da certificação falhar, ocorre `tls-error`; se o texto for muito longo, ocorre `size-limit`; se houver um limite de tempo, ocorre `timeout`; e se a operação for cancelada, ocorre `cancelled`. Nas operações que envolvem a chamada direta às bibliotecas padrão do Node.js ou ao código nativo, as permissões do sistema operacional são aplicadas ao processo. O Android Builder atribui a permissão `INTERNET` aos hosts que utilizam serviços que enviam mensagens sem criptografia. Esses hosts são refletidos nas configurações de segurança da rede. [permissões de comunicação do Android](https://developer.android.com/develop/connectivity/network-ops/connecting) [Configurações de segurança de rede do Android](https://developer.android.com/privacy-and-security/security-config)

No C ABI v3, a mesma operação é iniciada no ponto `muon_service_context.io->request`. Por exemplo, no ponto `fs.write`, os dados relacionados à região e ao caminho são passados em formato JSON, e o conteúdo é enviado para o buffer binário. O chamador de função de conclusão é chamado uma vez, durante o serviço. O buffer que contém os resultados é válido apenas durante o período em que a função está sendo executada. No C++20, o ponto `muon::request_service_io` dentro do ponto `muon_service_io_cpp.h` retorna os resultados que são propriedade desse ponto. Já o ponto `cardio` permite que os resultados sejam esperados dentro do ciclo de execução da função. No SDK de `examples/services`, existem exemplos que implementam o salvamento dos dados no final do processo, a comunicação via HTTP para outros dispositivos, e a conexão com o servidor local, cada um desses recursos sendo implementado em C e TS.

## Referências e inicialização automática

O serviço continua a funcionar enquanto a tela possui referências. Se a inicialização automática for ativada, o host também terá uma referência permanente para cada serviço.

O serviço QuickJS pode chamar a função `const release = context.retainWork!()` assim que recebe uma tarefa que continua a ser executada mesmo após a tela ser fechada. Ligue o método `release()` quando o processamento for concluído ou quando ocorrer algum tipo de falha. Quando várias tarefas são aceitas, o mesmo serviço continua a funcionar até que cada uma delas seja liberada. Essa especificação é válida apenas para a geração de execução atual. Se a resposta for “sim” ou “não”, isso pode ser verificado através do `context.retainWork`.

| Operação | Efeito no serviço |
| --- | --- |
| `acquire(id)` | É obtida a referência exclusiva para esse chamado. Se necessário, aguarda-se a conclusão do processo de inicialização. |
| `handle.release()` | Apenas aqueles referências são liberadas. Mesmo se repetirmos esse processo, não haverá redução no número de outras referências. |
| Apagamento da página / Interrupção da conexão com a interface do usuário | Recuperar a referência àquela página e o estado de espera para sua inicialização. |
| `setAutostart(id, true)` | Salve o ON, e mantenha uma referência permanente para ele. |
| `setAutostart(id, false)` | Salve o OFF, e liberte apenas as referências de acesso permanente. |
| A liberação da última referência | Começamos o processo de encerramento do serviço. |

Os valores do `muon.json` e do `autostart: true` são os valores iniciais. Os valores alterados pelo usuário serão priorizados, e continuarão a ser mantidos na próxima inicialização. Mesmo se os mesmos valores forem definidos repetidamente, o número de referências não aumenta ou diminui. Mesmo quando a opção está desativada, se houver outras páginas que tenham referências para essa página, ela continuará a funcionar. Além disso, é possível obter esses valores de forma explícita posteriormente.

A conclusão de `setAutostart()` indica que as configurações foram salvas e as referências permanentes foram alteradas. Não é necessário esperar pela conclusão do processo de inicialização ou parada. `release()` também aguarda até que as referências sejam liberadas. As opções de tela e o estado de execução podem ser exibidos separadamente.

```ts
const watcher = await services.watchState('echo', state => {
  checkbox.checked = state.autostart;
  status.textContent = `${state.state}: ${state.error}`;
});
await services.setAutostart('echo', checkbox.checked);
// When this panel is no longer used:
await watcher.close();
```

`getState(id)` e `watchState(id, listener)` não aumentam o número de referências. As condições possíveis são: `state`, `autostart`, `resident`, `clientReferences`, `generation`, `revision`, `error`. `state` pode ser qualquer um dos valores `stopped`, `starting`, `running`, `stopping`, `failed`. `generation` é o identificador para cada execução do programa; `revision` é o número de atualização das configurações armazenadas. Ambos são tratados como sequências de caracteres. Se a supervisão for atrasada, será notificado sobre o estado mais recente. Portanto, não há um histórico completo das todas as transições realizadas.

Quando o serviço termina, o “handle” daquela geração fica inativo. Para reutilizá-lo, é necessário obter um novo “handle” através de `acquire()`. A tentativa de inicialização automática não será repetida após o fracasso. Verifique as razões do estado antes de tentar obter novamente o “handle”. Mesmo quando o “handle” é atribuído a uma variável do JS, não há aumento no número de referências; o GC é usado apenas como motivo para liberar o “handle”.

## Métodos, callbacks e eventos

Quando a definição do tipo de serviço é compartilhada com a interface do usuário, a declaração de `defineServiceInterface()` é inserida em um arquivo TS, que está independente da implementação do serviço. Na interface do usuário, o uso de `bindServiceClient(interfaceDefinition, handle)` permite a correspondência de tipos durante a execução, além de permitir a definição de tipos estáticos para parâmetros, valores de retorno e eventos. A liberação do gerenciamento original do serviço continua a ser responsabilidade do chamador do serviço.

Para os tipos `int64` e `uint64`, utilizamos `bigint`; para `bytes`, utilizamos `Uint8Array`. É possível lidar com sequências de caracteres, valores verdadeiros ou falsos, números inteiros de 32 bits, além de arrays de esses tipos de dados. Valores que não correspondem à definição do tipo são rejeitados. Os códigos de erro próprios ao método são listados em `errors`. Na implementação do JS/TS, os erros são exibidos com informações sobre o `code` e a `message`.

Os métodos podem ser cancelados através do parâmetro `call(method, args, { signal })`. Nos métodos do JS/TS, as informações de chamada são passadas como primeiro parâmetro. É possível cancelar o método através do parâmetro `signal`. Implemente o processo de I/O correspondente ao cancelamento. Quando o método for interrompido, as recursos alocados devem ser liberados.

No método público `returns`, deve-se escrever o tipo de valor que será retornado quando `Promise` for resolvido. O primeiro `echo` do serviço `start` deve ser alterado da seguinte maneira: especifique `read-write` para `io.fs.data`. A implementação deve retornar `Promise<string>`; portanto, no interface, declare `returns: 'string'`.

```ts
start: (context) => ({
  methods: {
    echo: async (call, text): Promise<string> => {
      await context.fs.writeText('last-echo.txt', text, { signal: call.signal });
      return text;
    },
  },
  stop: () => {},
}),
```

A tela mostra que `await handle.call('echo', ['Hello'])` retorna `'Hello'` somente após a conclusão da escrita. Se a escrita falhar, você poderá receber uma mensagem de erro na tela, nos campos `try` / `catch`.

A função dos parâmetros é uma função de callback, que é chamada até que a função principal seja concluída. Não é possível manter ou usar esses valores após a conclusão do método pai, ou após a sua cancelamento. Para notificações contínuas, utilizamos eventos. A parte do serviço envia as notificações para o `start`, através do `context.emit(name, value)`. Já a parte da tela faz a assinatura dos serviços, através do `handle.subscribe(name, listener)`.

```ts
const subscription = await handle.subscribe('progress', async value => {
  console.log(value);
});
// When the listener is no longer needed:
await subscription.close();
```

Os eventos são distribuídos em ordem, dentro do mesmo assinatura. A assinatura não possui referências adicionais de sobrevivência. A assinatura termina devido à liberação do handle, à interrupção da conexão ou a notificações recebidas. O motivo do término da assinatura é indicado por `subscription.closed`, ou pode ser resolvido por `undefined`.

## Implementação em C/C++

É possível criar modelos básicos para os serviços, a partir do SDK público.

```bash
npx muon-plugin init native/echo --kind service --name echo --language c
npx muon-plugin build native/echo/muon-plugin.build.json --target linux-amd64 --out artifacts/echo
```

Os valores gerados por `service.c` ou `service.cpp` utilizam a cabeça de publicação `muon_service_api.h`. A partir de `muon_get_service_factory()`, é possível publicar informações sobre o fabricante e a interface de usuário. Também é possível implementar processos de inicialização, chamada de métodos, cancelamento e parada. Nos comentários da ABI, estão indicados os parâmetros e os responsáveis pela chamada de funções. Não libere as recursos relacionados às instâncias ou aos chamados de funções antes que o processamento assíncrono seja concluído.

O mesmo código-fonte é compilado para os objetivos desejados, e o resultado final é registrado como `muon-plugin.json`. Os resultados gerados para o serviço são distinguidos dos resultados gerados pelos plugins relacionados às páginas.

```json
{
  "services": {
    "echo": {
      "runtime": "native",
      "artifact": "artifacts/echo/muon-plugin.json",
      "autostart": true,
      "config": { "label": "Background echo" }
    }
  }
}
```

Os processos específicos do OS precisam ser implementados em cada destino. Os próprios APIs de serviço não dependem do CEF ou do JNI; é possível utilizar o mesmo código fonte do C99 e C++20. O `examples/services/native-echo.c` dentro do SDK é um exemplo de como os métodos são disponibilizados. Para a construção de aplicações que utilizam produtos nativos prontos para uso, não é necessário o uso de um compilador nativo.

Se o aplicativo for construído a partir da fonte, então, em vez de usar `artifact`, deve-se especificar as configurações de construção do SDK em `source`.

```json
{
  "services": {
    "echo": {
      "runtime": "native",
      "source": "native/echo/muon-plugin.build.json"
    }
  }
}
```

`source` e `artifact` não podem ser especificados ao mesmo tempo. Se for utilizado o `source`, é possível especificar também o `sysroot` para criação de arquivos cruzados, conforme necessário. Esses caminhos são determinados com base na diretório `muon.json`. Por favor, prepare o SDK e o ambiente de desenvolvimento do dispositivo alvo. Para informações sobre o método de compilação e as bibliotecas dependentes, consulte o [Guia do SDK](muon-plugin-sdk.md#compilar-com-make-cmake-ou-um-sistema-próprio).

## Implementação em Node.js

Os serviços Node.js usam o mesmo `defineService()` e a mesma API de interface que os serviços QuickJS. Cada serviço tem um processo filho do Node.js e pode continuar em execução depois que a interface é fechada, conforme as regras de referências.

No projeto que utiliza o serviço, deve-se colocar o pacote `package.json`. Além disso, é necessário instalar os pacotes do npm necessários para a utilização do serviço. Por exemplo, o pacote `services/worker/package.json` pode ser criado da seguinte maneira

```json
{
  "name": "worker",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22.12" }
}
```

```bash
npm install --prefix services/worker muon-plugin-sdk
```

Copie os arquivos `examples/services/node-files.ts` e `node-greeting.txt` do SDK para este projeto. Adicione as seguintes configurações ao arquivo `muon.json`. Este exemplo lê os recursos usando a API de arquivos do Node.js, e o método `greet` é utilizado para acessar esses recursos.

```json
{
  "services": {
    "worker": {
      "runtime": "node",
      "project": "services/worker",
      "entry": "node-files.ts",
      "autostart": true
    }
  }
}
```

O caminho de `project` é relativo ao diretório de `muon.json`, e o de `entry` é relativo a esse projeto. Mantenha o ponto de entrada e os arquivos-fonte locais dentro do projeto. `autostart` e as strings de `config` são comuns às outras implementações. Para Node.js, omita `artifact`, `source` e `plugins`. Se for especificado o valor `runtime: "node"` em uma versão do Android, o processo de compilação falhará, pois o serviço correspondente não será encontrado.

O TS é convertido em um módulo ES. Ele é distribuído, mantendo a estrutura de diretórios relativos e os ativos originais. É possível utilizar a leitura de arquivos com base em `import.meta.url`. As dependências diretas e indiretas do npm também são configuradas. Portanto, é necessário instalar os componentes necessários no sistema operacional em questão com antecedência. Se os pacotes necessários não estiverem disponíveis, o processo de preparação falhará. Não é possível executar scripts relacionados a `npm install` ou aos pacotes a partir do processo de compilação do muon.

O muon prepara o Node.js para que atenda a todas as condições estabelecidas no campo `engines.node` de cada serviço, incluindo o campo `package.json`. Se as condições não forem satisfeitas, o projeto e a versão envolvidos serão indicados como erros.

Na parada normal, o sistema aguarda a liberação dos recursos dos métodos e callbacks em andamento e a conclusão de `stop()` assíncrono do serviço. O exemplo salva o último nome em `context.dataDirectory`, passado para `start`. Esse diretório armazena os dados persistentes privados do serviço. O início e a parada têm limites de 10 segundos cada. O sistema informa uma falha se o tempo se esgotar, se o processo filho terminar de forma anormal ou se a comunicação for interrompida.

## Chamar código nativo no QuickJS

Em `plugins` do serviço QuickJS, conceda explicitamente as permissões para os plugins e as funções a serem usados. São plugins comuns de C/C++ criados com [SDK público](muon-plugin-sdk.md).

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "entry": "services/worker.ts",
      "plugins": {
        "counter": {
          "native": { "manifest": "artifacts/counter/muon-plugin.json" },
          "allow": ["muon.counter.increment"]
        }
      }
    }
  }
}
```

Neste serviço, é possível utilizar o `import { increment } from 'muon:counter'` e chamá-lo através do `await increment(41)`. No `native`, é possível especificar qualquer um dos valores `source`, `manifest` ou `package`, da mesma forma que em plugins normais. A declaração de módulos do TS é fornecida pelo desenvolvedor do plugin. Os exemplos de uso de `examples/services/quickjs-native.ts` e `counter.d.ts` estão no SDK.

As permissões relacionadas aos plugins utilizados na interface gráfica não são herdadas. Se o mesmo plugin for utilizado em vários serviços, os resultados e as configurações devem ser compartilhados entre os serviços. As permissões relacionadas às funções podem ser definidas de forma específica para cada serviço. O tipo de ponteiro “raw” não pode ser utilizado. As cadeias de texto enviadas pelos serviços podem conter NULs, mas as cadeias de texto no ABI do plugin não podem conter NULs. Os chamadores de longo prazo e os proxies de funções do lado nativo precisam ser liberados ao serem interrompidos.

## Ambiente de execução do QuickJS

Cada serviço possui um ambiente de execução do JS independente. Além das funções padrão do JS, é possível utilizar `setTimeout`, `clearTimeout` e `console`. Se for necessário declarar o tipo de dados, basta adicionar `import type {} from 'muon-plugin-sdk/service-globals'`.

DOM, `window.muon`, os módulos integrados do Node.js, `fetch` e `setInterval` não são fornecidos. Para comunicação com os arquivos, pode-se utilizar as APIs comuns permitidas para cada serviço. O criador agrupa os serviços e os módulos dependentes em um único arquivo JS, e distribui os recursos declarados junto com os serviços.

O exemplo `quickjs-project` do SDK usa o pacote npm `base64-js` para converter dados binários em strings Base64. Para usá-lo em seu serviço, execute `npm install base64-js` no projeto do serviço. [API do base64-js](https://github.com/beatgammit/base64-js#methods)

```ts
import { fromByteArray } from 'base64-js';

const bytes = Uint8Array.of(0, 128, 255);
console.log(fromByteArray(bytes)); // AID/
```

Exemplos de como ler arquivos, enviar solicitações HTTP, e responder com HTTP e WebSocket estão listados em [Arquivos, HTTP e servidor local nos serviços](#arquivos-http-e-servidor-local-nos-serviços).

Os limites atuais são de 8 MiB para o bundle JS, 64 MiB para o heap JS e 1 MiB para a pilha. Cada execução de JS pode levar até 2 segundos. A inicialização e a parada têm até 10 segundos cada. O tempo de espera por E/S assíncrona é contabilizado separadamente do tempo de CPU usado pelo JS. Exceder um limite ou encontrar um erro de execução gera uma falha do serviço. Se o código nativo não puder ser interrompido ou se o processo terminar de forma anormal, os outros serviços no mesmo processo também serão afetados.

## Inicialização e atualização durante o desenvolvimento

No CEF, use `npx muon run` para iniciar a interface local e os serviços com a mesma configuração de `services` da versão distribuída. Em projetos com o plugin do muon para Vite, use `npx vite` para iniciar ambos. Se a preparação dos serviços falhar, uma mensagem de erro será exibida e a interface também não será iniciada.

O Vite monitora alterações no código-fonte dos serviços, nos recursos, na configuração, nas dependências npm e nas entradas e saídas das compilações nativas. Quando a nova configuração fica pronta, o Vite reinicia todos os serviços e recarrega a página. Obtenha novamente os serviços na inicialização da página. Mesmo os serviços que não mudaram são reiniciados e os identificadores antigos deixam de ser válidos. O comando `muon run` não monitora essas alterações.

O HMR do Vite atualiza os módulos alterados sem recarregar a página inteira. Quando só a interface muda, o HMR não reinicia o processo que hospeda os serviços. Se a destruição da página remover a última referência de um serviço não residente, ele será interrompido como de costume. Se houver um serviço residente, o comando de desenvolvimento continuará aguardando após o fechamento da interface. Chamar `muon.browser.shutdown()`, encerrar o Vite ou interromper o comando de desenvolvimento encerra todo o ambiente, inclusive os serviços.

Durante o processo de construção falhando, o serviço antigo continua a funcionar. A próxima edição do processo será realizada novamente. Se ocorrer algum erro na inicialização ou parada do serviço, um relatório de diagnóstico será exibido. Nesse caso, é possível realizar a edição novamente após corrigir os problemas. Nesse caso, não é possível reutilizar o antigo controle. As edições consecutivas são processadas em sequência, e os processos e disposições que não são mais necessários são descartados.

Os dados relacionados aos perfis de desenvolvimento e aos serviços são separados da aplicação de distribuição. Ao reiniciar os serviços ou a interface do usuário, as configurações são mantidas. No entanto, ao terminar as comandas de desenvolvimento, as configurações e os dados dessa sessão são excluídos. Durante o desenvolvimento, não é necessário registrar o início do processo de login no sistema operacional. No Android, é possível utilizar as build nativas ou o QuickJS. No entanto, não é possível realizar o início do desenvolvimento no dispositivo ou realizar a pré-visualização do aplicativo com o Vite.

## Interface de desktop e inicialização no login

No PC, os serviços são executados em um processo separado do interface de usuário. Mesmo quando todas as telas são fechadas, se ainda houver referências ao serviço, ele continuará a funcionar. É possível reabrir o aplicativo e se conectar à mesma geração de execução. `muon.browser.close()` fecha as telas, enquanto `muon.browser.shutdown()` encerra todo o aplicativo, incluindo o serviço. A conclusão explícita não desativa as configurações de inicialização automática; essas configurações serão aplicadas na próxima inicialização normal do aplicativo.

`muon.environments.getAutostart()` e `setAutostart()` lidam com a exibição automática da interface de usuário durante o login. No lado do serviço, isso é configurado separadamente em `muon.services.setAutostart()`. Mesmo quando a exibição automática da interface de usuário está desativada, se algum dos serviços estiver ativado, então as configurações de login serão mantidas. Não se trata de demoníos do sistema operacional ou serviços do Windows que continuam a funcionar após o término da sessão de usuário.

## Requisitos de execução no Android

No Android, os serviços são executados em processos separados da interface de usuário. Cada serviço define os tipos de processos que devem ser executados, bem como as notificações que devem ser exibidas durante esse processo. Por exemplo, um serviço que se encarrega de se comunicar com dispositivos conectados é configurado da seguinte maneira

```json
{
  "android": {
    "foregroundServiceType": "connectedDevice",
    "notification": {
      "channelId": "device-work",
      "title": "Device connection",
      "text": "Communicating with your device"
    }
  }
}
```

Adicionamos este `android` ao `services.<id>`. É necessário escolher um tipo que corresponda às funcionalidades reais do sistema. Além disso, é preciso que esse tipo atenda às permissões e condições de execução exigidas. No `specialUse`, também é necessário incluir um `specialUseSubtype` que indique o propósito do tipo. Para saber quais tipos e condições podem ser declarados, consulte o [Lista de tipos de serviços do Android](https://developer.android.com/develop/background-work/services/fgs/service-types).

Até mesmo nos serviços em execução, as limitações de tempo do Android são aplicadas, dependendo do tipo de serviço. [Término do tempo do serviço de fora do local de trabalho](https://developer.android.com/develop/background-work/services/fgs/timeout)

Por padrão, todos os tipos de notificações declarados durante a inicialização do serviço são ativados, e as notificações são exibidas. Se for necessário alternar entre os diferentes estados de processamento, basta especificar `"on-demand"` em `services.<id>.android.foregroundMode`. Com essa configuração, é possível se conectar ao serviço através da tela e verificar seu estado. As notificações são exibidas quando o serviço solicita que ele seja executado em modo de prioridade.

No serviço QuickJS, após o usuário conceder permissões na tela, antes de abrir a entrada de dados, é chamado o método `await context.android.setForegroundServiceTypes(['connectedDevice'])`. Se for utilizada a câmera traseira, deve-se adicionar o parâmetro `camera` à declaração, e atualizar o tipo de execução para `['connectedDevice', 'camera']`. Quando o uso de dispositivos USB for concluído, deve-se passar o valor `['camera']`. Quando todas as entradas forem fechadas, deve-se passar o valor `[]`. Se for passado um array vazio, a notificação será cancelada. Se o Android não atender às permissões ou condições de inicialização necessárias, a chamada falhará com o valor `permission-denied`. [Condições para o início dos serviços de foreground no Android](https://developer.android.com/develop/background-work/services/fgs/launch)

A operação de fechar a tela é diferente da operação de interrupção do aplicativo pelo próprio sistema operacional. Quando um aplicativo é interrompido a partir da lista de aplicativos ativos no Android, todo o aplicativo é encerrado, e não há garantia de que os eventos de encerramento do aplicativo sejam executados corretamente. O muon não evita a interrupção do sistema operacional apenas por causa do número de referências ao aplicativo. [Especificações para o cancelamento por parte do usuário](https://developer.android.com/develop/background-work/services/fgs/handle-user-stopping)

A partir da API 30 do Android, o processo que hospeda os serviços lê o histórico de encerramentos do sistema ao iniciar. `getState()` e `watchState()` retornam os dados em `lastHostExit`, incluindo o motivo `reason`, o código do sistema `reasonCode` e o horário do encerramento `timestampMs`. O horário é uma string decimal que representa os milissegundos desde a época Unix. O valor é `null` quando o sistema não fornece o registro, na API 29 e anteriores e no PC. [Especificações de ApplicationExitInfo](https://developer.android.com/reference/android/app/ApplicationExitInfo)

Essas informações indicam o número de vezes que o host de serviço completou sua função no passado. Os serviços que são executados no mesmo host retornam os mesmos dados. Não é necessário que cada serviço esteja ativo naquele momento. Para saber mais sobre o estado atual dos serviços e as razões dos erros, por favor, consulte `state` e `error`.

```ts
const state = await window.muon.services!.getState('echo');
if (state.lastHostExit) {
  console.log(state.lastHostExit.reason, state.lastHostExit.timestampMs);
}
```

### Inicialização automática após reiniciar o dispositivo

Abra o aplicativo uma vez após a instalação para permitir que os serviços sejam iniciados automaticamente no primeiro desbloqueio após a reinicialização do dispositivo. O muon usa `services.<id>.autostart` como valor inicial (OFF se omitido) e dá prioridade ao valor ON ou OFF salvo com `muon.services.setAutostart(id, enabled)`. Se todos estiverem em OFF, nenhum serviço será iniciado. Os serviços em ON começam a funcionar antes da abertura da interface se as condições de inicialização do Android forem atendidas. Depois disso, mesmo que a tela seja aberta novamente ou que as notificações de inicialização sejam recebidas novamente, os serviços que já foram iniciados continuarão a funcionar na mesma versão do software. [Especificações relativas às notificações de inicialização](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [Primeira inicialização após a instalação](https://developer.android.com/develop/background-work/services/alarms)

No APK criado pelo muon, a inicialização dos serviços que contenham pelo menos um dos seguintes tipos de serviços é adiada até que a tela do aplicativo seja exibida. [Restrições de inicialização, de acordo com o tipo de Android](https://developer.android.com/about/versions/15/changes/foreground-service-types)

| Sistema operacional do dispositivo | Tipos que não podem ser iniciados a partir de notificações de inicialização |
| --- | --- |
| Desde a versão Android 14 em diante | `microphone` |
| Adicionado a partir do Android 15 em diante. | `camera`, `dataSync`, `mediaPlayback`, `mediaProjection`, `phoneCall` |

Em outros tipos de serviços também, pode ocorrer que as permissões necessárias para a utilização das informações de localização não estejam disponíveis, e o Android rejeite o início do serviço. O muon mantém a configuração desse serviço ativada, e registra as razões do rejeito no campo `error` do campo `getState(id)`. Os outros serviços são iniciados de acordo com as respectivas condições. Os serviços em espera podem ser reiniciados quando a tela é aberta ou fechada. Portanto, se o usuário permitir as permissões necessárias, o serviço pode ser iniciado. [Condições de inicialização a partir do fundo de tela](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) [Permissões adicionadas na compilação e solicitadas em tempo de execução](android.md#permissões-adicionadas-na-compilação-e-solicitadas-em-tempo-de-execução)

Se o usuário desativar a execução do aplicativo, será necessário abrir o aplicativo novamente. No Android 13 e versões posteriores, quando o usuário configura a utilização da bateria do aplicativo em modo de background como “limitada”, o Android retarda a exibição de notificações até que o aplicativo seja iniciado por outro motivo. [A transmissão será retomada quando a suspensão for cancelada](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [Restrições ao uso de baterias](https://developer.android.com/about/versions/13/behavior-changes-13#battery-resource-utilization)
