# Referência dos plugins integrados do muon

Neste capítulo, para facilitar a compreensão do espaço de nomes dos plugins e dos caminhos das funções, os API são representados na forma de `window.muon.*`.
Isso também é a hierarquia de objetos que será realmente publicada em `plugin.mode: "simple"`.
No modo `validate` estabelecido, as funções são importadas e utilizadas a partir do módulo virtual correspondente.

O backend do WebView no Android exibe apenas uma parte das APIs de desktop mencionadas neste capítulo. As funções disponíveis no Android e os comportamentos específicos da plataforma podem ser encontrados em [Limitações do backend Android WebView](./limitation.md#backend-do-android-webview) e [Guia do Android](./android.md#configuração-e-api-do-muon). As funções que não são exibidas não serão substituídas por no-op.

Por exemplo, `window.muon.executor.spawn` permite que `muon.executor.spawn` seja importado, juntamente com `plugin.plugins[].imports` ou Vite `pluginAccess.plugins[].imports`. Além disso, `muon:executor` é importado de `spawn`.

```ts
import { spawn } from "muon:executor";
```

## Servidores HTTP e WebSocket no CEF

`window.muon.server.createServer(options)` cria um servidor de loopback vinculado à página que o criou. No modo validate, importe a função de `muon:server` e conceda a permissão `muon.server.createServer`. O HTTP usa o formato do Fetch, e o WebSocket usa identificadores de conexão. É possível ativar a autenticação Bearer e disponibilizar o MCP. Esse recurso não está disponível no Android. [Arranque, autenticação, vida útil, integração com o MCP](./local-server.md)

## Notificações e recursos específicos do Android

As notificações locais para Android, Windows e Linux são controladas por meio de `muon.notifications`. A barra de sistema do Android, as permissões de notificação e os canais de notificação, bem como as configurações do sistema operacional, estão localizados em `muon.android`. A versão CEF não oferece o recurso `muon.android`.

| O espaço de nomes no modo simple | Origem do import em modo validate | Uso |
| --- | --- | --- |
| `window.muon.notifications` | `muon:notifications` | Publicação de notificações, cancelamento de notificações, eventos de operação |
| `window.muon.android.systemBars` | `muon:android.systemBars` | Barras do sistema e área segura |
| `window.muon.android.notifications` | `muon:android.notifications` | Permissões e canais de notificação do Android |
| `window.muon.android.settings` | `muon:android.settings` | Tela de configurações do sistema operacional relacionadas ao aplicativo |

A API de notificações só está incluída nos aplicativos compilados com `notifications.enabled: true`. Também é preciso permitir as funções. No modo validate, por exemplo, defina `muon.notifications.post` em `imports[].allow`. Ao desativar as notificações na compilação, remova também as importações e as permissões dessas funções. [Configurações de construção do anúncio](./muon-json-reference.md#chave-notifications)

### API comum de notificações

| Função | Valor de retorno | Comportamento |
| --- | --- | --- |
| `post(options)` | `Promise<void>` | É necessário especificar o `id` dentro do mesmo aplicativo para realizar a publicação ou atualização. |
| `cancel(id)` | `Promise<void>` | Anula-se a notificação especificada. IDs inexistentes também serão considerados bem-sucedidos. |
| `getCapabilities()` | `Promise<MuonNotificationCapabilities>` | O ambiente deve obter as funções correspondentes e as razões para elas. |
| `getStatus(category?)` | `Promise<MuonNotificationStatus>` | Obter informações sobre se a publicação atual está permitida ou não. |
| `watchEvents(listener)` | `Promise<MuonNotificationWatcher>` | Nesta página, você pode assinar as novas operações que receber. |
| `getPendingEvents()` | `Promise<readonly MuonNotificationEvent[]>` | Obtenção dos eventos que ainda não foram recebidos, em ordem decrescente. Apenas a obtenção dos eventos não leva à sua eliminação. |
| `acknowledgeEvent(eventId)` | `Promise<void>` | Verificou-se a recepção dos eventos processados. Os eventos não recebidos foram removidos da lista de eventos não recebidos. |

Os campos obrigatórios de `post()` são os caracteres `id`, `title` e `body`. `category` é um identificador que indica o propósito do canal. Quando esse campo é omitido, utiliza-se `notifications.defaultCategory`. No Android, esse campo é usado para associar os canais com os dados registrados. No CEF, é possível especificar qualquer categoria de uso. Portanto, não é necessário definir configurações específicas para o Android.

```ts
import { getCapabilities, post } from "muon:notifications";

const capabilities = await getCapabilities();
await post({
  id: "order-42",
  title: "Order ready",
  body: "Your order is ready to collect.",
  category: "orders",
  data: { orderId: 42 },
  ...(capabilities.actions.state === "supported"
    ? { actions: [{ id: "view", title: "View order" }] }
    : {}),
});
```

`id` e `category` podem conter até 128 caracteres cada; `title` pode conter até 1024 caracteres; `body` pode conter até 4096 unidades de código UTF-16. `body` pode ser um espaço vazio. `data` pode conter valores que possam ser representados em formato JSON. O limite é de 16 KiB em formato UTF-8, com profundidade de 64. Os dados de eventos, quando omitidos, são representados por `null`. Funções e referências circulares não podem ser salvos. `actions` pode conter até 3 itens. Cada `id` e `title` representa uma string de no máximo 128 caracteres, sendo que essas strings não podem conter caracteres vazios. O ID da operação não pode ser repetido na notificação.

`post()` não solicita autorização de forma implícita. Se a anulação for detectada, ou se uma categoria não registrada for especificada no Android, ou se um botão de adição não compatível for selecionado, o Promise será rejeitado. O sucesso indica que a solicitação ao OS foi concluída, mas isso não garante a exibição de banners ou o acesso dos usuários. As políticas de notificação e armazenamento do OS também são aplicadas. [permissões de notificação no Android](https://developer.android.com/develop/ui/views/notifications/notification-permission) [Especificação das notificações do Linux](https://specifications.freedesktop.org/notification/latest/)

Cada item de `getCapabilities()` corresponde a `{ state, reason }`. `state` pode ser `supported`, `unsupported` ou `unknown`. Já `reason`, que não precisa de nenhuma explicação, corresponde a `null`.

| Item | Função de confirmação |
| --- | --- |
| `interaction` | Envio de notificações para os aplicativos que estão em execução. |
| `launch` | Início e operação dos aplicativos que já terminaram de ser utilizados. |
| `persistence` | Notificação mantida após o término do processo normal. |
| `actions` | Botão de adição com nome |
| `appStatus` | Obtenção da permissão para publicar no aplicativo como um todo |
| `categoryStatus` | Obtenção das configurações do sistema operacional, classificadas por tipo de uso |

A compatibilidade com as funções e a possibilidade de publicação atual são coisas diferentes. `getStatus()` retorna `app` e `category`. Já o valor de `state`, que indica se a publicação é possível ou não, é `enabled`, `disabled` e `unknown`. Quando os parâmetros são omitidos, o valor `category` é equivalente a `null`. A classificação padrão não é verificada implicitamente. Se a classificação for especificada, então o valor `id` também será retornado. No Linux, não é possível obter informações sobre o estado geral ou por categoria. No Windows, não é possível obter informações por categoria. Nesses casos, o valor `unknown` será retornado. Não interprete `unknown` como algo permitido.

### Eventos de notificação e confirmação de recebimento

O evento é `{ eventId, id, type, actionId, data }`. Os cliques normais para notificações são `type: "activate"` e `actionId: null`. O botão “Adicionar” retorna os IDs das ações correspondentes, que são `type: "action"`. O ID de ação `"default"` também serve para distinguir os cliques normais. `data` representa o valor do post no momento em que a ação foi realizada.

Após iniciar a assinatura, leia a lista de itens que ainda não foram recebidos. Use o campo `eventId` para eliminar as duplicações. Mesmo que o callback seja concluído com sucesso, a confirmação da recepção dos itens não será feita automaticamente. Após o processamento do aplicativo, chame o campo `acknowledgeEvent(eventId)`. Se o processamento do aplicativo e a confirmação da recepção dos itens forem concluídos ao mesmo tempo, os itens serão enviados novamente. Portanto, para processos que não permitem a execução de operações duplicadas, como a confirmação de pedidos, é necessário utilizar o arquivo armazenado no campo `eventId` para evitar duplicações no aplicativo.

A função `watchEvents()` não redireciona os eventos existentes, mas sim notifica apenas as novas ações que ocorrerem. Os ouvintes são chamados, em ordem, a cada vez que se efetua a assinatura do serviço. O valor de retorno pode ser desativado através da função `close()`. Além disso, a página também pode ser desativada por meio de uma eliminação direta. Mesmo após a remoção, as notificações e os eventos que ainda não foram recebidos permanecerão presentes. É possível que o mesmo evento seja enviado em várias páginas. A confirmação de recebimento é válida para todo o aplicativo. As funções de callback que já foram iniciadas não serão canceladas.

Existe um limite para o armazenamento. As publicações não editadas e os eventos não recebidos totalizam 256 espaços disponíveis. Quando esse limite for atingido, novas publicações serão rejeitadas. As publicações não editadas expiram após 30 dias desde sua criação, e os eventos não recebidos expiram após 30 dias desde sua recepção. Se o sistema operacional ou o usuário apagar as notificações, os espaços não serão liberados. Portanto, é necessário cancelar as IDs desnecessárias através do comando `cancel()`. A atualização da mesma ID irá invalidar as publicações não editadas, mas manterá os eventos recebidos. Não é possível criar novos eventos a partir de ações realizadas em posts antigos, com atraso no processo de execução.

No Linux, pode acontecer que, durante a atualização, notificações antigas e novas apareçam temporariamente na tela. Publicar as notificações no sistema operacional e salvar os dados localmente não é uma operação única. Na atualização de APK no Android, o sistema operacional pode excluir as notificações existentes. Não há republicação automática dessas notificações. Nas atualizações que mantêm o mesmo ID do aplicativo e os mesmos dados, é possível recuperar os eventos que ainda não foram recebidos. A desinstalação ou a eliminação de dados não é considerada parte dessa operação. [Alteração no pacote do Android e eliminação das notificações](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

As condições de inicialização do CEF, bem como as etapas de atualização e exclusão, podem ser encontradas em [Registro de notificações na distribuição](./package-install-location-advanced-topics.md#registro-de-notificações-na-distribuição).

### Barras do sistema e área segura do Android

| Função | Valor de retorno | Comportamento |
| --- | --- | --- |
| `configure(options)` | `Promise<void>` | É necessário definir a exibição das barras superior e inferior, a cor dos ícones, bem como a disposição dos conteúdos. |
| `getState()` | `Promise<MuonAndroidSystemBarsState>` | É necessário obter os valores solicitados `requested` e os valores reportados pelo sistema operacional `actual`. |
| `getInsets()` | `Promise<MuonAndroidSystemBarsInsets>` | Esperamos por as informações da primeira tela, e então obtemos o espaço disponível atual. |
| `watchInsets(listener)` | `Promise<MuonAndroidInsetsWatcher>` | Eu quero receber notificações sobre as mudanças no espaço em branco, tanto no primeiro momento quanto nos momentos subsequentes. Posso cancelar essa assinatura em `close()`. |

`configure()` é uma atualização parcial. Para `statusBar` e `navigationBar`, são necessários os valores `visible` e `icons: "light" | "dark"`. Os valores omitidos serão mantidos. `contentLayout` pode ser `safe-area` ou `edge-to-edge`. Itens que não correspondem aos valores esperados ou que tenham valores incorretos serão rejeitados. A aplicação da regra será parcial apenas para a totalidade do conjunto de itens. No API 24·25, não é possível definir ícones de cor escura no menu de navegação.

`requested` é o valor solicitado pelo aplicativo. Este valor não muda durante a exibição temporária, causada pelo usuário ao realizar movimentos com o dedo. `actual` é o valor reportado pela API pública do Android. Antes da inicialização, os valores `visible` e `icons` de cada barra ficam igual a `null`. Este valor não representa a medição da área de desenho na tela. Às vezes, pode ser relatado que a exibição temporária está “desativada”. Antes da versão 29 da API, também incluía-se uma estimativa baseada nas informações deInsets do AndroidX. [WindowInsets.isVisible](https://developer.android.com/reference/android/view/WindowInsets#isVisible(int)) [InsetsController do Android](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/InsetsController.java)

{Os valores `browser.enterFullscreen()` fazem com que as partes superior e inferior do elemento sejam ocultas. Os valores `exitFullscreen()`, por sua vez, fazem com que essas partes sejam exibidas. Essas operações não alteram a cor ou a disposição das ícones.} `configure()` significa que a solicitação foi aplicada, mas isso não significa o fim das animações do sistema operacional.}

“Insets” representa a distância do lado da tela. Os valores `top`, `right`, `bottom` e `left` são dados em pixels, conforme especificado pelo CSS. O valor `systemBars` refere-se às barras que estão visíveis na tela; `displayCutout` refere-se às áreas que possuem bordas cortadas, como as linhas de divisão entre as telas. `systemGestures` refere-se às áreas onde os comandos de gestos podem ser realizados. `ime` refere-se ao teclado virtual. `safeArea` representa o valor máximo em cada uma das áreas de barra e de corte. As áreas do teclado e das funções de gestos não são somadas automaticamente.

No `safe-area`, o lado nativo garante que a área segura seja mantida. Já o espaço adicional do lado da web, chamado `contentSafeArea`, torna-se 0. No `edge-to-edge`, a configuração é feita no lado da Web. As variáveis CSS `--muon-safe-area-top`, `--muon-safe-area-right`, `--muon-safe-area-bottom`, `--muon-safe-area-left` estão relacionadas ao `contentSafeArea`. Essas variáveis são atualizadas durante processos de rotação e zoom. Na versão para Android, não se deve adicionar o mesmo espaço entre as linhas, como feito com essa variável, utilizando o código CSS `env(safe-area-inset-*)`.

```css
.app-controls {
  padding: var(--muon-safe-area-top, 0px)
    var(--muon-safe-area-right, 0px)
    var(--muon-safe-area-bottom, 0px)
    var(--muon-safe-area-left, 0px);
}
```

Para informações sobre a configuração e as definições da barra durante o início do processo, consulte o arquivo [Guia do Android](./android.md#barras-do-sistema-e-área-segura).

### Permissões e canais de notificação do Android

| Função | Comportamento |
| --- | --- |
| `getCapabilities()` | Obter informações sobre a compatibilidade do `channels` com o Android. |
| `ensureChannel(options)` | Registe o canal e retorne as configurações salvas no sistema operacional. |
| `getChannel(id)` | Retorna as configurações do canal atual. Se não estiver registrado, retorna `null`. |

O direito de notificar é consultado em `muon.permissions.getState("notifications")` e solicitado em `muon.permissions.request("notifications")`. Quando a API está abaixo de 33, ambos os valores retornam `"not-required"`. No entanto, pode haver casos em que as notificações sejam desativadas nas configurações do sistema operacional. Portanto, ao verificar se é possível publicar algo, verifique o valor `app.state` em `muon.notifications.getStatus()`. [permissões de notificação no Android](https://developer.android.com/develop/ui/views/notifications/notification-permission)

Os canais podem ser utilizados a partir da versão API 26 em diante. Para se registrar um canal, é necessário especificar `id`, `name` e `importance: "min" | "low" | "default" | "high"`. O campo `description` pode ser omitido. As configurações dos usuários dos canais existentes não serão alteradas. O valor de retorno é `{ id, name, description, importance, enabled }`, e a importância dos canais que foram desativados é indicada por `none`. Nas versões API 24 e 25, as operações com os canais são negadas; apenas os conteúdos que foram declarados durante o processo de build podem ser enviados aos canais. [Especificações do canal no Android](https://developer.android.com/develop/ui/views/notifications/channels)

### Telas de configurações do Android

`isAvailable(target)` Retorna se é possível utilizar a tela em si. `open(target, options?)` Abre a tela a partir da Activity principal. `{ requestedTarget, target, fallbackUsed }` Não é uma API que permite alterar as configurações. É necessário recuperar as permissões e o estado após a reentrada.

No campo `target`, é possível especificar os valores `"app-details"`, `"notifications"` e `{ type: "notification-channel", channelId }`. A tela de canalização requer IDs registrados a partir da versão API 26 em diante. Se não houver uma tela dedicada às notificações, a mudança para a tela de informações do aplicativo só acontece quando `{ fallback: "app-details" }` for especificado. As telas dedicadas às notificações na versão API 24 e 25 não são suportadas. Se a Activity não puder ser utilizada ou se não houver destino para a transição, o Promise será rejeitado. [Ações no ecrã de configurações do Android](https://developer.android.com/reference/android/provider/Settings)

## Namespace muon.services

O `window.muon.services` é responsável por gerenciar os serviços registrados no arquivo `muon.json`. No modo `validate`, o objeto é importado a partir de `muon:services`. Para utilizar esse recurso, é necessário ter permissões como `muon.services.*`.

| Função | Valor de retorno | Descrição |
| --- | --- | --- |
| `acquire(id)` | `Promise<MuonServiceHandle>` | Enquanto aguarda o início do processo, essa página obtém as referências que possui. |
| `getState(id)` | `Promise<MuonServiceState>` | É possível obter as configurações e o estado de execução, sem aumentar o número de referências. |
| `watchState(id, listener)` | `Promise<MuonServiceWatcher>` | Monitoreo do estado, sem aumentar o número de referências. O monitoramento é concluído em `close()`. |
| `setAutostart(id, enabled)` | `Promise<void>` | As configurações do usuário são salvadas, e a referência ao host também é alterada. As referências para outras páginas são mantidas. |

O manipulador possui referências aos valores `call(method, args, options?)`, `subscribe(event, listener)` e `release()`. Cada valor obtido constitui uma referência independente. Essas referências também são recuperadas quando a página é descartada. Para informações sobre os tipos de argumentos, a duração das chamadas de função, os eventos e o comportamento após a desativação, consulte o valor [guia de serviços](services.md).

## Namespace muon.browser

`window.muon.browser` controla a exibição da página e do navegador atual, que é o muon.

| Função | Argumentos | Valor de retorno | Descrição |
| :-------------------- | :------------------ | :-------------- | :--------------------------------------------------------------- |
| `reload()` | Nenhum | `Promise<void>` | A página atual será recarregada. |
| `hardReload()` | Nenhum | `Promise<void>` | Ignorando o saldo disponível, a página atual é recarregada. |
| `toggleFullscreen()` | Nenhum | `Promise<void>` | Desative a opção de tela cheia. |
| `enterFullscreen()` | Nenhum | `Promise<void>` | Faça com que o ecrã esteja em modo de tela cheia. |
| `exitFullscreen()` | Nenhum | `Promise<void>` | Desativa a tela em modo de tela cheia. |
| `zoomIn()` | Nenhum | `Promise<void>` | Aumente o nível de zoom da página. |
| `zoomOut()` | Nenhum | `Promise<void>` | Reduz o nível de zoom da página. |
| `resetZoom()` | Nenhum | `Promise<void>` | O nível de zoom da página é revertido para o valor inicial. |
| `show()` | Nenhum | `Promise<void>` | Agora, será exibido a janela atual. |
| `hide()` | Nenhum | `Promise<void>` | A janela atual será desativada. |
| `focus()` | Nenhum | `Promise<void>` | Agora, vamos focar na janela atual. |
| `blur()` | Nenhum | `Promise<void>` | Desfoco o foco da janela atual. |
| `minimize()` | Nenhum | `Promise<void>` | A janela atual será minimizada. |
| `maximize()` | Nenhum | `Promise<void>` | Aumente o tamanho da janela atual. |
| `restore()` | Nenhum | `Promise<void>` | Retorna a janela ao seu estado normal, seja ele minimizado ou maximizado. |
| `getWindowBounds()` | Nenhum | `Promise<MuonWindowBounds>` | Obtenho a área da janela de nível superior atual. |
| `setWindowBounds(bounds)` | `bounds: MuonWindowBounds` | `Promise<void>` | Solicitamos que seja feita uma alteração na área da janela de nível superior atual. |
| `setContextMenuItems(items, handler?)` | `items: MuonBrowserContextMenuItem[]`, `handler?: (command) => void` | `Promise<void>` | Registre o item personalizado que será adicionado ao menu do contexto nativo. |
| `clearContextMenuItems()` | Nenhum | `Promise<void>` | Desativoamos os itens do menu de contexto personalizado que já estão registrados. |
| `createTray(options, handler?)` | `options: MuonBrowserTrayOptions`, `handler?: (event) => void` | `Promise<string>` | Vamos criar uma seção de sistema no navegador, que seja própria para armazenar informações relacionadas ao sistema. |
| `setTrayMenu(id, items, handler?)` | `id: string`, `items: MuonBrowserTrayMenuItem[]`, `handler?: (event) => void` | `Promise<void>` | Substitui o menu e os manipuladores de eventos relacionados aos itens da área de trabalho do sistema. |
| `setTrayIcon(id, iconPath)` | `id: string`, `iconPath: string` | `Promise<void>` | Substitui as ícones PNG dos itens da área de trabalho do sistema. |
| `setTrayTooltip(id, tooltip)` | `id: string`, `tooltip: string \| null` | `Promise<void>` | Defina ou desative as informações de ferramenta relacionadas aos itens da área de trabalho do sistema. |
| `removeTray(id)` | `id: string` | `Promise<void>` | Vamos excluir os itens da área de trabalho do sistema. |
| `setTitleBarVisibility(visible)` | `visible: boolean` | `Promise<void>` | Permite alternar entre a exibição e o ocultamento do título da página. |
| `setTitleBarIcon(path)` | `path: string \| null` | `Promise<void>` | Permite definir ou desativar o ícone no topo da janela atual. |
| `close()` | Nenhum | `Promise<void>` | A janela atual será fechada. |
| `shutdown(exitCode?)` | `exitCode?: number` | `Promise<void>` | A aplicação inteira, incluindo os serviços oferecidos, é encerrada. Se a opção `exitCode` for omitida, então a opção escolhida será `0`. |
| `recycle()` | Nenhum | `Promise<void>` | O processo muon é encerrado. Se o processo original estiver compatível, ele será reiniciado automaticamente. |

- `reload()`, `hardReload()`, `close()`, `shutdown()`, `recycle()` implicam na eliminação do conteúdo da página e no término do processo. Portanto, antes que o JavaScript consiga verificar o Promise retornado, o ambiente de execução do JavaScript pode desaparecer.
- A função `recycle()` realiza o reinício automático apenas quando o motivo da inicialização, como o `muon-launcher` ou `muon run`, corresponde a um código de conclusão do processo de reciclagem. `shutdown(88)` é rejeitado, pois representa um código de encerramento de reservas para reciclagem.
- `close()` Interrompe a janela de diálogo do arquivo modal que pertence à janela em questão, e, em seguida, fecha a janela.
- Os limites de `getWindowBounds()` e `setWindowBounds()` não se referem à área de exibição do navegador. Em vez disso, eles referem-se à área da janela de nível superior, que inclui o próprio título do aplicativo muon e a área nativa da janela.
  As unidades de coordenadas e tamanho são as mesmas coordenadas de tela DIP, utilizadas no CEF Views.
  Na função `setWindowBounds()`, os valores `x`, `y`, `width` e `height` devem ser especificados como números inteiros de 32 bits, com sinal. Além disso, `width` e `height` devem ser maiores ou iguais a 1.
  No Wayland, a disposição das janelas de nível superior é gerenciada pelo compositor. Portanto, as exigências relativas à posição e ao tamanho dessas janelas podem ser ignoradas ou ajustadas.
  Se for necessário um controle de posição preciso, recomenda-se o uso do X11 Backend (por exemplo: `--ozone-platform=x11`).
- `setContextMenuItems()` Consiste em manter um único registro por janela do navegador. Quando esse registro é chamado novamente, ele é substituído por outro registro.
  A navegação principal do navegador é desativada, e as registros feitos com o botão `clearContextMenuItems()` também são cancelados.
  Os itens normais podem ser especificados como `id`, `label`, `enabled`, `placement`, `when`. Já o separador deve ser especificado como `type: "separator"`.
  `placement` pode ser qualquer um dos valores `"start"`, `"afterEdit"`, `"end"`. Quando não é especificado, o valor é `"end"`.
  No `when`, é possível especificar as condições booleanas `editable`, `selection`, `link`, `image`, `canCopy`, `canPaste`.
  O caractere `id` não pode ser usado como um espaço em branco, nem como um caractere de controle. Além disso, não é possível usar o caractere `muon.` ou `standard.` como início de um texto.
- `createTray()` Armazena os itens da lista por unidade de janela do navegador. Esses itens são excluídos durante a navegação no main frame, ao final do uso do navegador, e também quando ocorre a exclusão de `removeTray()`.
  Os itens “live” podem existir em até 16 unidades por janela do navegador. No total, é possível criar até 64 itens desse tipo. Quaisquer solicitações que excedam esse limite serão rejeitadas, antes que as recursos nativos possam ser alocados para atender à solicitação.
  Se se omitir o caractere `options.id`, o muon gerará um ID único como resposta.
  O caractere `id` não pode ser usado como um espaço em branco, nem como um caractere de controle. Além disso, não é possível usar o caractere `muon.` ou `standard.` como início de um texto.
  Os itens do menu correspondem, normalmente, aos itens `type: "separator"`, `type: "checkbox"` e `type: "radio"`.
- `setTitleBarVisibility()` permite alternar entre a exibição e o ocultamento do menu de título personalizado muon.
  No titlebar nativo do Linux X11, é possível definir se as decorrências de visualização/ocultamento das opções de gerenciamento de janelas serão exibidas ou não.
  Essa dica depende do gerenciador de janelas. Em ambientes que não suportam esse recurso, ela pode não ser aplicada.
- `setTitleBarIcon()` recebe o caminho de recursos da imagem. Quando `null` é especificado, a imagem no topo da janela atual é desativada.
  Em `path`, especifique uma URL `asset://main/`, como `"asset://main/icons/app.png"`, ou o caminho de um recurso relativo a `main`, como `"icons/app.png"`.
  O PNG exige que os dados codificados tenham um tamanho inferior a 1 MiB, que a largura e a altura sejam ambas menores que 256 pixels, e que o número total de pixels seja inferior a 65.536. Essas restrições também se aplicam aos arquivos PNG definidos por `createTray()` e `setTrayIcon()`.
  No título `"muon"`, é possível especificar os formatos de imagens que o navegador pode exibir, como SVG.
  Com a barra de título `"native"`, a Promise é rejeitada se o formato não for PNG.

```js
await window.muon.browser.zoomIn();
await window.muon.browser.resetZoom();
const bounds = await window.muon.browser.getWindowBounds();
await window.muon.browser.setWindowBounds({
  ...bounds,
  width: 960,
  height: 640,
});
await window.muon.browser.setContextMenuItems(
  [
    {
      id: "app.searchSelection",
      label: "Search Selection",
      placement: "afterEdit",
      when: { selection: true },
    },
    { type: "separator", placement: "end" },
  ],
  (command) => {
    console.log(command.id, command.selectionText);
  },
);
const trayId = await window.muon.browser.createTray(
  {
    id: "main",
    icon: "icons/app.png",
    tooltip: "Ready",
    menu: [
      { id: "open", label: "Open" },
      { type: "separator" },
      { id: "quit", label: "Quit" },
    ],
  },
  async (event) => {
    if (event.type === "activate" || event.id === "open") {
      await window.muon.browser.show();
      return;
    }
    if (event.type === "menu" && event.id === "quit") {
      await window.muon.browser.shutdown(0);
    }
  },
);
await window.muon.browser.setTrayTooltip(trayId, "Running");
await window.muon.browser.setTitleBarVisibility(false);
await window.muon.browser.setTitleBarIcon("icons/app.png");
await window.muon.browser.shutdown(0);
await window.muon.browser.recycle();
```

## Namespace muon.launcher

`window.muon.launcher` lida com as configurações de atualização do catálogo de tempo de execução, que serão utilizadas na próxima inicialização do sistema, no momento `muon-launcher`.
As configurações são salvadas no diretório `muon-launcher.ini`, dentro do diretório “runtime”. Isso não afeta os serviços CEF ou Node.js que estão sendo executados no momento.

| Função | Argumentos | Valor de retorno | Descrição |
| :---------------------- | :----------------------------------------------------------------------------- | :------------------------------- | :------------------------------------------------------------------- |
| `getSettings()` | Nenhum | `Promise<MuonLauncherSettings>` | Retorna as configurações do launcher que estão ativas no momento. |
| `setSettings(settings)` | `MuonLauncherSettingsPatch` | `Promise<void>` | Essa opção salva as políticas de versão do CEF e as intervalos de atualização do catálogo de tempo de execução, para serem utilizados na próxima inicialização. Os itens marcados com `null` terão seus ajustes especificados excluídos. |
| `triggerUpdate()` | Nenhum | `Promise<void>` | Na próxima vez que o `muon-launcher` for iniciado, será solicitado que as atualizações do catálogo do CEF e do Node.js relacionados ao objeto em questão sejam realizadas. |

```js
await window.muon.launcher.setSettings({
  cefVersionPolicy: "compat-latest",
  catalogRefreshIntervalSeconds: 604800,
});
await window.muon.launcher.triggerUpdate();
```

- `cefVersionPolicy` e `cefExactVersion` são exclusivos para o CEF. A versão do Node.js é escolhida durante o processo de compilação, com base nas exigências do runtime do Node.js inseridas no launcher. Essa API não possui configurações de política de versão para o Node.js.
- `catalogRefreshIntervalSeconds` e `triggerUpdate()` são elementos comuns a todos os catálogos que serão utilizados na próxima preparação do runtime. O catálogo do Node.js será aplicado apenas quando o aplicativo precisar do Node.js para ser executado.
- As atualizações do catálogo e as substituições de runtime não são realizadas durante a execução do aplicativo. O CEF atual e todos os serviços Node.js continuam a funcionar normalmente. As mudanças serão refletidas na próxima inicialização do launcher.

## Namespace muon.environments

`window.muon.environments` lida com as informações de ambiente relacionadas ao processo muon, bem como as configurações que determinam quando a interface de usuário será exibida ao iniciar a sessão do usuário. O automatismo dos serviços é gerenciado separadamente por meio de `muon.services.setAutostart()`. Se algum dos serviços estiver configurado para automatismo ativo, a exibição automática da interface de usuário será desativada, mas o registro do sistema continuará ativo.

| Função | Argumentos | Valor de retorno | Descrição |
| :---------------------- | :----------------- | :-------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `getVariables()` | Nenhum | `Promise<Record<string, string>>` | Retorna as variáveis de ambiente atuais do processo. |
| `getConfigValues()` | Nenhum | `Promise<Record<string, string>>` | Retorna o valor real do aplicativo de nível superior `config`. |
| `getCommandLine()` | Nenhum | `Promise<string[]>` | Retorna as linhas de comando registradas durante a inicialização do muon. Se disponível, também inclui o valor `argv[0]`. |
| `getProcessId()` | Nenhum | `Promise<number>` | Retorna o ID do processo nativo do muon. |
| `getRuntimeInfo()` | Nenhum | `Promise<MuonRuntimeInfo>` | Retorna as informações de tempo de execução relacionadas ao backend atual. |
| `getAutostart()` | Nenhum | `Promise<boolean \| undefined>` | Retorna a configuração que permite que a interface do usuário seja exibida automaticamente ao iniciar uma sessão de usuário. Caso não seja possível determinar a configuração, o valor retornado será `undefined`. |
| `setAutostart(enabled)` | `enabled: boolean` | `Promise<void>` | Permite ativar ou desativar a exibição automática do interface do usuário. A configuração de inicialização automática dos serviços não será alterada. |

- `getRuntimeInfo()` retorna um tipo que se ramifica em `backend`.
  No caso de `backend === "cef"`, são retornadas as informações tradicionais relacionadas à compilação muon-core, bem como as informações do CEF em execução. `muonCore` contém `version`, `gitCommitHash`, `buildDate` e `gitCommitDate`. As datas são apresentadas no formato ISO 8601.
  No caso de `backend === "android-webview"`, são retornados os valores: Android, versão do SO, nível de API, ABI, ID da aplicação / versão, pacote do provedor do WebView / versão. Não existe um campo específico para o tipo CEF.
- As funções environment, que são exibidas no backend do Android WebView, são `getVariables()`, `getConfigValues()`, `getProcessId()`, `getRuntimeInfo()`. `getCommandLine()`, `getAutostart()`, `setAutostart()` não são exibidas.
- O Android permite que o processo do aplicativo seja recriado. Portanto, não use o ID do processo ou as informações de execução como ID de instalação ou ID de sessão permanente.
- `getAutostart()` e `setAutostart()` utilizam o backend da plataforma, de acordo com a fonte de inicialização.
  No ambiente de trabalho POSIX, utiliza-se o XDG Autostart. No Windows, utiliza-se a entrada de registro “Run” do usuário atual.

No Windows, o comando completo registrado para a inicialização automática, incluindo as aspas, deve ter no máximo 260 unidades de código UTF-16. O Windows representa as strings em UTF-16. A maioria dos caracteres japoneses ocupa uma unidade e muitos emojis ocupam duas. Acima do limite, `setAutostart(true)` é rejeitado com `Windows Run command is too long` e o registro não é criado. [Limites da chave Run do Registro](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys)

```js
const variables = await window.muon.environments.getVariables();
const config = await window.muon.environments.getConfigValues();
const processId = await window.muon.environments.getProcessId();
const runtimeInfo = await window.muon.environments.getRuntimeInfo();

if (runtimeInfo.backend === "android-webview") {
  console.log(runtimeInfo.apiLevel, runtimeInfo.webViewVersion);
} else {
  const commandLine = await window.muon.environments.getCommandLine();
  const autostart = await window.muon.environments.getAutostart();
  console.log(runtimeInfo.muonCore.version, runtimeInfo.cefRuntime.version);
  console.log(commandLine);
  if (autostart !== true) {
    await window.muon.environments.setAutostart(true);
  }
}
```

No modo `validate`, é permitido que o método `muon.environments.getConfigValues` seja chamado no importador. Além disso, o módulo virtual `muon:environments` é utilizado.

```ts
import { getConfigValues } from "muon:environments";

const config = await getConfigValues();
const baseUrl = config.apiBaseUrl;
```

## Namespace muon.executor

`window.muon.executor` Contém uma coleção de funções que permitem o funcionamento de recursos externos ao muon.
Por exemplo, é possível iniciar um subprocesso ou chamar a função especificada dentro da biblioteca dinâmica.

Essas funções são extremamente poderosas. Além disso, não há nenhuma proteção oferecida pelas barreiras de segurança do muon e do CEF.
É possível executar os arquivos de execução de qualquer caminho, bem como executar o código nativo de qualquer biblioteca dinâmica, sem restrições.

É necessário ter muito cuidado ao utilizá-las. Se essas funções não forem necessárias, por favor, não as inclua na lista de permissões de `muon.json`.

| Função | Argumentos | Valor de retorno | Descrição |
| :------------------ | :---------------------------------- | :----------------------------- | :----------------------------------------- |
| `spawn(options)` | `options: MuonExecutorSpawnOptions` | `Promise<MuonExecutorProcess>` | É iniciado o subprocesso, e o controlador é devolvido. |
| `loadLibrary(path)` | `path: string` | `Promise<MuonAdhocLibrary>` | Lê os valores de `.so` e `.dll`, e retorna o manipulador para uso no FFI ad hoc. |

### Execução de processos filhos

`MuonExecutorSpawnOptions`:

| Propriedade | Tipo | Descrição |
| :--------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `command` | `string` | É o caminho para o arquivo de execução, ou o nome do arquivo de execução que será resolvido a partir de `PATH`. É um campo obrigatório. Não é permitido usar strings vazias ou caracteres NUL. |
| `args` | `readonly string[]` | São argumentos da linha de comando. A interpretação do shell não é realizada; cada elemento é simplesmente passado como um processo filho. |
| `cwd` | `string` | É o diretório de trabalho do subprocesso. |
| `env` | `Record<string, string>` | Trata-se de um valor que sobrescreve os valores das variáveis de ambiente. Este valor será mesclado com o ambiente do processo atual. Não é permitido que a chave contenha strings vazias, caracteres como `=` ou o caractere NUL. |
| `daemon` | `boolean` | Especifica se o programa será iniciado como um demonio. Se não for especificado, o valor é `false`. |
| `onStdout` | `(chunk: Uint8Array) => void` | Os blocos de saída padrão são recebidos um por um. Se especificado, o resultado de `wait()` não incluirá o valor de `stdout`. |
| `onStderr` | `(chunk: Uint8Array) => void` | Os blocos de erros padrão são recebidos sequencialmente. Se especificado, o resultado de `wait()` não incluirá o valor de `stderr`. |

`MuonExecutorProcess`:

| Propriedade ou função | Tipo | Descrição |
| :------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------------- |
| `processId` | `number` | É o ID do processo subordinado que foi iniciado. |
| `writeStdin(data)` | `(data: string \| BufferSource) => Promise<void>` | Os dados são escritos um por um na entrada padrão. As cadeias de caracteres são codificadas em formato UTF-8, e são processadas em ordem de chamada. |
| `closeStdin()` | `() => Promise<void>` | Após processar as gravações que ainda não foram concluídas, encerra-se a entrada padrão. |
| `wait()` | `() => Promise<MuonExecutorSpawnResult>` | Esperamos pela conclusão do processo de roteamento. Vamos reutilizar o mesmo Promise. |
| `kill()` | `() => Promise<void>` | Isso significa que a execução de todo o árvore de processos controlado pelo manipulador em conexão está sendo solicitada para terminar. |
| `release()` | `() => Promise<void>` | Isso libera o controle nativo. A maneira como o processo é tratado varia de acordo com `daemon`. |

`MuonExecutorSpawnResult`:

| Propriedade | Tipo | Descrição |
| :---------- | :----------- | :------------------------------------------------------------------- |
| `processId` | `number` | É o ID do processo subordinado que foi iniciado. |
| `exitCode` | `number` | Código de saída do processo filho. A Promise é resolvida mesmo se o código for diferente de zero. |
| `stdout` | `Uint8Array` | Quando `onStdout` não é especificado, o conjunto de bytes coletado é exibido como saída padrão. |
| `stderr` | `Uint8Array` | Quando `onStderr` não é especificado, trata-se de uma sequência de bytes que é coletada como um erro padrão. |

No caso de `daemon: false`, o muon possui o controle da árvore de processos que foi iniciada.
A conclusão natural do processo de rota, `release()`, a liberação do contexto, ou a conclusão do muon faz com que os processos restantes sejam encerrados.

No caso de `daemon: true`, `release()` ocorre a liberação do contexto, ou seja, não são enviados sinais no final do processo muon. Assim, a árvore de processos em execução é desacoplada.
`wait()` Em ambos os modos, a resolução ocorre com base na conclusão do processo raiz. Além disso, os manipuladores são liberados automaticamente.
Portanto, no caso de `daemon: true`, mesmo após o término do processo raiz, os processos filhos que ainda estão ativos são desativados.
No entanto, durante o período em que o manípulo está conectado, o valor `kill()` leva ao término de todo o árvore de processos, em ambos os modos.

Quando o controle é liberado, tanto a saída padrão quanto os métodos de callback relacionados ao lado muon também são fechados.
Os processos desatualizados podem causar a detecção de erros, como o EOF da entrada padrão, ou o fracasso na escrita de dados para a saída padrão e para o arquivo de erros padrão.
Não é possível se reconectar ao processo de libertação.

No Linux, durante a inicialização, o grupo de processos criado é tratado como uma árvore de processos.
Se o próprio processo se separar desse grupo, ele não é mais considerado como parte do grupo.
No Windows, os processos que pertencem a um “Job Object” são aqueles que são gerenciados.

No Windows, é possível especificar um caminho longo para o arquivo a ser executado em `command`. Os argumentos devem ser separados em `args`. Se o nome do comando for simples, ele será procurado como de costume. Em `cwd`, é necessário especificar o diretório de trabalho, que, após a execução, deve ter um tamanho inferior a 260 unidades de código UTF-16. O número máximo de argumentos que um subprocesso pode receber e os arquivos que ele pode manipular dependem das especificações do programa em questão. [Início dos processos no Windows e diretórios de trabalho](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory)

```js
const child = await window.muon.executor.spawn({
  command: "node",
  args: ["script.js"],
  onStdout: (chunk) => console.log(new TextDecoder().decode(chunk)),
});

await child.writeStdin("input text");
await child.closeStdin();

const result = await child.wait();
console.log(result.exitCode);
```

Por exemplo, se for necessário continuar o processo após o término do muon, deve-se especificar o valor `daemon: true`.

```js
const service = await window.muon.executor.spawn({
  command: "node",
  args: ["service.js"],
  daemon: true,
});

await service.release();
```

### Carregamento de bibliotecas dinâmicas e execução de funções

`loadLibrary()` Carrega a biblioteca dinâmica especificada e permite que os pontos de entrada presentes nessa biblioteca sejam chamados.

Utilizando o handle devolvido (`MuonAdhocLibrary`), é possível identificar o ponto de entrada da função na biblioteca e, assim, obter o objeto de função em JavaScript.
Por meio desse objeto de função, é possível chamar as funções da biblioteca dinâmica.

`MuonAdhocLibrary`:

| Função | Tipo | Descrição |
| :-------------------------------- | :----------------------------------------------------------- | :---------------------------------------------------------------- |
| `getFunction(name, signature)` | `<T>(name: string, signature: MuonAdhocSignature) => Promise<T>` | Resolve o problema relacionado ao “native symbol” e retorna uma função proxy de JavaScript assíncrona. |
| `release()` | `() => Promise<void>` | É recusada a chamada nova, e a biblioteca é liberada após a conclusão da chamada em andamento. |

É necessário especificar, no parâmetro `getFunction()`, qual tipo de sigla a função do ponto de entrada em questão pretende ter, em termos de parâmetros e retornos.
Portanto, não é possível chamar os pontos de entrada de símbolos desconhecidos.

`MuonAdhocSignature` está relacionado a `{ argTypes, returnType }`. Para as constantes de tipo, podem-se especificar os valores `voidType`, `boolType`, `int8Type`, `uint8Type`, `int16Type`, `uint16Type`, `int32Type`, `uint32Type`, `int64Type`, `uint64Type`, `float32Type`, `float64Type`, `stringType`, `pointerType`, `bufferViewType`, `usizeType`.
Os números inteiros de 64 bits e o valor `usize` são transmitidos no formato de cadeia de caracteres decimal no JSON. No lado do JavaScript, os valores `number`, `bigint` e `string` podem ser passados como parâmetros.

O exemplo a seguir mostra como chamar os elementos `malloc` e `free` dentro do intervalo `libc.so`

```ts
import {
  loadLibrary,
  pointerType,
  usizeType,
  voidType,
} from "muon:executor";

type MallocType = (size: MuonAdhocIntegerValue) => Promise<MuonNativePointer>;
type FreeType = (p: MuonNativePointer) => Promise<void>;

// Carregar o libc.so
const library = await loadLibrary("libc.so");
try {
  // Obter um objeto de função para o malloc
  const malloc = await library.getFunction<MallocType>("malloc", {
    argTypes: [usizeType],
    returnType: pointerType,
  });

  // Obter um objeto de função referente a “free”
  const free = await library.getFunction<FreeType>("free", {
    argTypes: [pointerType],
    returnType: voidType,
  });

  // Chamar para dentro
  const p = await malloc(123n);
  await free(p);
} finally {
  await library.release();
}
```

- Todas as funções de entrada de dados assumem como retorno um valor típico, ou seja, um valor que é devolvido de forma síncrona.
  No entanto, no lado do JavaScript, o objeto de função que é retornado por `getFunction()` sempre retorna `Promise<T>`.
  Em outras palavras, internamente, a função de entrada é chamada de forma sincronizada. No entanto, no lado do JavaScript, é necessário aguardar que `Promise<T>` seja concluído antes de prosseguir com `await`.
- A chamada da função de ponto de entrada é executada em um thread temporário. Portanto, mesmo que a função bloqueie a execução por um longo período de tempo, isso não afetará o funcionamento do muon.
  No entanto, se a biblioteca carregada em `loadLibrary()` for liberada em `release()`, é necessário que todos esses chamados às funções `Promise` sejam concluídos. Se isso não acontecer, o `release()` ficará em estado de espera.

> Nota: Esta funcionalidade é projetada para ser utilizada de forma muito simples e improvisada.
> Por exemplo, os valores de retorno e os ponteiros dos parâmetros são tratados como `MuonNativePointer`. Além disso, o muon não gerencia os direitos de propriedade desses elementos.
> Além disso, na definição de metadados de tipo feita por `getFunction()`, não é possível definir estruturas com qualquer tipo de organização.
> Em casos onde se trata de propriedades complexas relacionadas a chamadas, ou de instâncias que precisam de um período de vida longo ou que requerem um controle rigoroso, é necessário utilizar estruturas para a troca de dados. Nesses casos, recomenda-se que a implementação seja feita como uma placa muon normal.

## Namespace muon.fs

`window.muon.fs` opera o sistema de arquivos local.
Os valores `path`, `source`, `destination`, `target` de cada função representam as posições no arquivo.
Muitas funções permitem que `{ signal?: AbortSignal }` seja especificado como o último argumento.
Se o signal fornecido já tiver sido abortado, ele será rejeitado imediatamente. Se o processamento do signal for interrompido durante a execução, será solicitada a cancelação do processo de processamento nativo, na medida do possível.

No ambiente Linux, utiliza-se o GIO/GVfs. Portanto, para o parâmetro de local do arquivo que é passado à função `muon.fs`, pode-se especificar um caminho local ou um URI.
Na janela de diálogo do arquivo GTK, quando o valor é `gtk.localOnly: false`, o URI no GVfs é retornado como resultado da seleção. Nesse caso, o URI pode ser passado para a função normal `muon.fs`.
Em ambientes que não utilizam o Linux, a função `muon.fs` geralmente lida com caminhos no sistema de arquivos local.
A implementação atual do WebView no Android permite o uso apenas dos caminhos do sistema de arquivos que são permitidos pelo sistema operacional Android. O URI `content://` é atualmente rejeitado. A maneira de se referir diretamente a ele será tratada posteriormente. O `muon.fs.dialogs` também não será disponibilizado para o Android, até que a implementação necessária para lidar com esse URI seja concluída.

No Windows, é possível ler, escrever, listar, copiar, mover, excluir e monitorar caminhos longos. Não é necessário realizar operações de administração ou alterações nas configurações do sistema operacional para lidar com caminhos longos. Os caminhos relativos são determinados com base nos diretórios existentes. O destino relativo indicado por `symlink()` é armazenado no link, utilizando a notação relativa.

`realpath()` retorna o caminho absoluto normal quando se trata do mesmo objeto. Os prefixos necessários para representar corretamente nomes como `\\?\` ou caracteres como espaços em branco ou pontos, são mantidos. O destino relativo retornado por `readlink()` também permanece relativo. O caminho retornado deve ser processado sem a remoção dos prefixos; ele deve ser passado para a próxima operação `muon.fs`. O nome retornado por `readdir()` também deve ser processado sem a remoção de caracteres. [Restrições de configuração do Windows e comprimento dos caminhos](./limitation.md#caminhos-longos-no-windows)

| Função | Argumentos | Valor de retorno | Descrição |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readFile(path, options?)` | `path: string`, `options?: { position?: number, length?: number, signal?: AbortSignal }` | `Promise<ArrayBuffer>` | O arquivo binário será lido. `position` indica a posição inicial para a leitura; `length` indica o número de bytes a serem lidos. Ambos os valores devem ser números inteiros positivos. |
| `writeFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { position?: number, signal?: AbortSignal }` | `Promise<void>` | Vamos gravar os dados binários. Quando a opção `position` é omitida, todo o arquivo é substituído. Quando essa opção é especificada, o arquivo é gravado na posição indicada. |
| `readTextFile(path, encoding, options?)` | `path: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<string>` | O arquivo de texto em formato UTF-8 será lido. O arquivo deve ser um formato UTF-8 válido, sem a presença de caracteres NUL. Além disso, o número de bytes brutos do arquivo deve estar dentro dos limites estabelecidos. |
| `writeTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | O texto inteiro do arquivo será substituído por um texto no formato UTF-8. |
| `stat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | É retornado os metadados, seguindo a ligação simbólica. Se o caminho não existir, o método rejeita a solicitação. |
| `lstat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | É retornado os metadados, sem se seguir as ligações simbólicas. |
| `exists(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<boolean>` | Se o caminho existir e for possível verificá-lo, então é retornado o valor `true`. Caso haja algum erro no sistema de arquivos durante a verificação, o valor retornado será `false`. |
| `access(path, options?)` | `path: string`, `options?: { mode?: readonly ("read" \| "write" \| "execute")[], signal?: AbortSignal }` | `Promise<boolean>` | O valor `true` é retornado quando existe um caminho para acessar o recurso desejado, e quando todos os modos de acesso especificados são permitidos. Quando o valor `mode` é omitido, apenas é verificado a existência do caminho. |
| `readdir(path, options?)` | `path: string`, `options?: { withFileTypes?: false, signal?: AbortSignal }` | `Promise<string[]>` | Retorna o nome da entrada no diretório. |
| `readdir(path, options)` | `path: string`, `options: { withFileTypes: true, signal?: AbortSignal }` | `Promise<MuonFsDirent[]>` | Retorna o nome da entrada no diretório, bem como os metadados relacionados a ela. |
| `mkdir(path, options?)` | `path: string`, `options?: { recursive?: boolean, signal?: AbortSignal }` | `Promise<void>` | Vamos criar um diretório. Se `recursive` for omitido, então será usado `false`. |
| `rm(path, options?)` | `path: string`, `options?: { recursive?: boolean, force?: boolean, signal?: AbortSignal }` | `Promise<void>` | É possível excluir arquivos ou diretórios. Para excluir um diretório, é necessário usar o comando `recursive: true`. O comando `force: true` serve para evitar erros relacionados à inexistência do caminho de acesso ao diretório. |
| `unlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | É removido o arquivo ou a ligação simbólica. No caso de um diretório, ele é rejeitado. |
| `rmdir(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Vamos excluir o diretório vazio. |
| `rename(oldPath, newPath, options?)` | `oldPath: string`, `newPath: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Renomeamos ou movemos o caminho. |
| `copyFile(source, destination, options?)` | `source: string`, `destination: string`, `options?: { overwrite?: boolean, signal?: AbortSignal }` | `Promise<void>` | Geralmente, copiamos os arquivos. Se `overwrite` for omitido, então será `true`. |
| `appendFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Os dados binários são adicionados no final do arquivo. Se o arquivo ainda não existir, ele será criado. |
| `appendTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Adicione o texto em formato UTF-8 no final do arquivo. Se o arquivo ainda não existir, crie-o primeiro. |
| `truncate(path, length?, options?)` | `path: string`, `length?: number`, `options?: { signal?: AbortSignal }` | `Promise<void>` | O arquivo pode ser reduzido ou expandido para um tamanho específico em bytes. `length` é um número inteiro seguro, que não pode ser negativo. Se não for especificado, o valor padrão é `0`. |
| `truncate(path, options)` | `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | Passar `options` como o segundo parâmetro, e reduzir o arquivo para 0 bytes. |
| `realpath(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | Retorna um caminho absoluto normalizado. Se o caminho ou algum de seus componentes não existir, o sistema rejeita a solicitação. |
| `readlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | Retorna o endereço do link simbólico. |
| `symlink(target, path, type?, options?)` | `target: string`, `path: string`, `type?: "file" \| "dir" \| "junction"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | Vamos criar links simbólicos. Quando `type` é omitido, o valor resultante é `"file"`. `"dir"` e `"junction"` são utilizados para criar links de diretório. |
| `symlink(target, path, options)` | `target: string`, `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | Passamos `options` como o terceiro argumento, para criar um link para o arquivo. |
| `watch(path, listener, options?)` | `path: string`, `listener: (event: MuonFsWatchEvent) => void \| Promise<void>`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsWatcher>` | O caminho especificado, bem como os diretórios que se encontram abaixo dele, são monitorados pelo watcher. O watcher retorna informações sobre esses elementos. |

- A camada nativa limita a leitura a cada chamada de `readFile()`. O limite padrão é de 64 MiB (`67108864` bytes).
  Se o valor de `length` exceder o limite estabelecido, o `Promise` será rejeitado antes mesmo de se ter acesso ao arquivo.
- Se `length` for omitido, todos os bytes, desde `position` até o final do arquivo, devem estar dentro dos limites estabelecidos. Não há nenhuma limitação implícita quanto ao tamanho do arquivo.
  Se `length` estiver dentro dos limites estabelecidos, e `position` estiver localizado após o final do arquivo, então será retornado um `ArrayBuffer` vazio. No caso de `length: 0`, também não será possível acessar o arquivo, portanto, será retornado um `ArrayBuffer` vazio.
- Para `readTextFile()`, a camada nativa aplica um limite independente aos bytes brutos de cada leitura. O padrão é de 64 MiB (`67108864` bytes).
  É possível ler as fontes que estão exatamente no limite superior. No entanto, as fontes que ultrapassam esse limite não são cortadas. Antes da verificação UTF-8/NUL e da conversão da string, o caractere `Promise` é rejeitado.

O limite máximo pode ser alterado nas configurações do plug-in incorporado em `muon.json`. A sintaxe do JavaScript API não mudará.

```json
{
  "plugin": {
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        }
      }
    ]
  }
}
```

`fs.readFile.maxBytes` e `fs.readTextFile.maxBytes` são strings de inteiros decimais sem sinal que indicam bytes. Não se aceitam strings vazias, sinais, espaços, separadores decimais, notação exponencial nem sufixos de unidade. O valor deve estar no intervalo `uint64_t`. Zeros à esquerda e `"0"` são válidos.
Quando `fs.readFile.maxBytes` é igual a `"0"`, apenas o range vazio terá sucesso. Quando `fs.readTextFile.maxBytes` é igual a `"0"`, apenas a fonte vazia terá sucesso. Valores incorretos não serão revertidos para o valor padrão; na verdade, a inicialização dos plugins internas falhará.
Os dois limites são independentes entre si. Cada um deles aplica-se apenas às funções correspondentes. Nenhum dos dois limites representa a soma de várias operações.

`MuonFsStats`:

| Propriedade ou método | Tipo | Descrição |
| :------------------ | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| `type` | `"file" \| "directory" \| "symlink" \| "blockDevice" \| "characterDevice" \| "fifo" \| "socket" \| "other"` | É o tipo de entrada. |
| `size` | `number` | Geralmente, é o tamanho em bytes do arquivo. Fora isso, é igual a `0`. |
| `mtimeMs` | `number` | É o momento de atualização final. É expresso em milissegundos a partir do “Unix epoch”. |
| `readonly` | `boolean` | Quando nenhum bit de permissão de gravação está configurado, o valor é `true`. |
| `isFile()` | `() => boolean` | Quando `type === "file"` for verdadeiro, o valor `true` será retornado. |
| `isDirectory()` | `() => boolean` | Quando `type === "directory"` for verdadeiro, o valor `true` será retornado. |
| `isSymbolicLink()` | `() => boolean` | Quando `type === "symlink"` for verdadeiro, o valor `true` será retornado. |

- `MuonFsDirent` é um tipo que consiste em `MuonFsStats` mais `name: string`.
- `name` refere-se ao nome do item relativo à diretoria que foi lido.

`MuonFsWatchEvent`:

| Propriedade | Tipo | Descrição |
| :---------- | :-------------------------------- | :----------------------------------------------------------------- |
| `eventType` | `"rename" \| "change" \| "error"` | É o tipo de notificação. A criação e a eliminação dessas notificações são enviadas como `"rename"`. |
| `filename` | `string \| null` | É o nome da entrada que foi alterado. No caso de alteração da própria entrada a ser monitorada, o valor é `null`. |
| `message` | `string` | Este é o mensagem de erro no caso de `eventType === "error"`. |

- Na versão para Android, o aplicativo aguarda até que uma notificação de alteração no sistema operacional seja recebida. Mesmo quando os objetos de monitoramento são substituídos ou excluídos, o aplicativo continua a monitorar os objetos correspondentes. Se houver muitas notificações não processadas no sistema operacional, o aplicativo exibe uma notificação com a diferença entre o estado anterior e o atual. Se o aplicativo não puder continuar a monitorar os objetos, ele notifica o usuário com o código `error` e encerra a monitoração. [Notificações e restrições do Inotify](https://man7.org/linux/man-pages/man7/inotify.7.html)
- A versão de desktop verifica regularmente o estado dos caminhos, e notifica sobre as diferenças em comparação com a última vez.
- O `MuonFsWatcher` possui um método `close(): Promise<void>`.
- O caractere `close()` pode ser chamado várias vezes, sem problemas.
- Quando o `listener` de `watch()` gerar exceções ou rejeite os dados, o `Promise` correspondente é retornado. Nesse caso, a erro é ignorado.
  Se a criação do watcher for abortada antes de ser concluída, então `watch()` será rejeitado. Se a criação do watcher for abortada depois de ter sido iniciada, então o watcher será fechado.
- É possível manter até 16 observadores do sistema de arquivos simultâneos por contexto de execução JavaScript no desktop e por WebView no Android.
  Quando o valor exceder o limite permitido no ambiente de trabalho, o `watch()` será rejeitado pelo `"Filesystem watcher limit exceeded"`, antes mesmo de o primeiro snapshot ser criado.

```js
await window.muon.fs.writeTextFile("/tmp/muon-note.txt", "hello\n", "utf8");
const text = await window.muon.fs.readTextFile("/tmp/muon-note.txt", "utf8");

const entries = await window.muon.fs.readdir("/tmp", { withFileTypes: true });
for (const entry of entries) {
  console.log(entry.name, entry.isDirectory() ? "dir" : entry.type);
}

const watcher = await window.muon.fs.watch("/tmp/muon-note.txt", (event) => {
  console.log(event.eventType, event.filename);
});
await watcher.close();
```

## Namespace muon.fs.dialogs

`window.muon.fs.dialogs` exibe a janela de diálogo de arquivo nativo.
As funções deste espaço de nomes não criam ou modificam arquivos ou diretórios. Elas simplesmente retornam o caminho ou URI escolhido pelo usuário.

O resultado da seleção de Windows pode ser um nome curto no formato 8.3, ou um caminho com o caractere `\\?\`. Não é necessário que o caminho especificado seja exatamente o mesmo que o nome do arquivo. Por favor, passe o caminho recebido diretamente para `muon.fs`. A compatibilidade com o sistema de arquivos e com os caminhos longos do shell é outra questão a ser considerada. [Descrição sobre o shell da Microsoft](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

| Função | Argumentos | Valor de retorno | Descrição |
| :---------------------------- | :---------------------------------- | :------------------------ | :---------------------------------------------------------------------------- |
| `selectFile(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | É exibido um diálogo para que você possa selecionar um arquivo. Para cancelar a seleção, use o botão `null`. |
| `selectFiles(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | É exibido um diálogo para selecionar vários arquivos. Em caso de cancelamento da seleção, o resultado será um array vazio. |
| `selectDirectory(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | É exibido um diálogo para que você possa selecionar um diretório. Para cancelar a seleção, use o valor `null`. |
| `selectDirectories(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | É exibido um diálogo para selecionar vários diretórios. Em caso de cancelamento da seleção, o resultado será um array vazio. |
| `selectSaveFile(options?)` | `options?: MuonFsSaveDialogOptions` | `Promise<string \| null>` | É exibido um diálogo para selecionar o local onde o arquivo será salvo. Para cancelar a operação, selecione `null`. |

Opções comuns

| Propriedade | Tipo | Descrição |
| :------------ | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal` | `AbortSignal` | É um sinal que interrompe a execução das operações de diálogo. |
| `title` | `string` | É o título do diálogo. |
| `defaultPath` | `string` | É o URI de representação inicial. No GTK, quando o valor for `gtk.localOnly: false`, o URI GVfs também é aceito. |
| `buttonLabel` | `string` | É a etiqueta que indica o botão de decisão. |
| `modal` | `boolean` | Trata-se de determinar se a exibição da janela do navegador de quem fez o chamado será desativada durante a exibição da caixa de diálogo. Quando algo é omitido, o valor é `true`. Quando o valor é `true`, o diálogo é abortado assim que a janela de propriedade é fechada. |
| `showHidden` | `boolean` | Quando o back-end estiver configurado corretamente, os arquivos ocultos serão exibidos. |
| `filters` | `readonly { name: string, extensions: readonly string[] }[]` | É um filtro de tipo de arquivo. `extensions` pode ser especificado como `"png"`, `".png"`, `"*.png"`, `"*"`, etc. Cada filtro precisa conter um valor não vazio, `name`, além de pelo menos um dos extensões necessárias. |
| `gtk` | `MuonFsGtkDialogOptions` | São opções próprias do GTK. |
| `win32` | `MuonFsWin32DialogOptions` | São opções inerentes ao Win32. |

`MuonFsSaveDialogOptions` Além das opções comuns, é possível especificar o seguinte.

| Propriedade | Tipo | Descrição |
| :----------------- | :-------- | :------------------------------------------------------------- |
| `defaultName` | `string` | É o nome do arquivo inicial que será exibido na caixa de diálogo de salvamento. |
| `confirmOverwrite` | `boolean` | É necessário verificar os arquivos existentes antes de substituí-los. Se a opção for omitida, o valor será `true`. |

Opções próprias do GTK

| Propriedade | Tipo | Descrição |
| :-------------- | :------------------ | :--------------------------------------------------------------------------------------------------- |
| `localOnly` | `boolean` | Limita-se apenas aos arquivos locais. Quando isso é omitido, o valor é `false`. É possível que o URI seja retornado a partir da localização do GVfs. |
| `createFolders` | `boolean` | Na janela de seleção de pastas para armazenamento, é permitido criar novas pastas. |
| `mimeTypes` | `readonly string[]` | É uma filtragem de tipo MIME adicional. Cada elemento é uma cadeia de caracteres que não está vazia. |

Opções próprias do Win32

| Propriedade | Tipo | Descrição |
| :------------------- | :-------- | :--------------------------------------------------------------------- |
| `forceFilesystem` | `boolean` | Assim, será possível selecionar apenas aqueles itens da shell que são baseados em um sistema de arquivos. |
| `noDereferenceLinks` | `boolean` | Em vez de fornecer o endereço do link ou do atalho, o programa retorna o próprio item do link. |
| `dontAddToRecent` | `boolean` | O local selecionado não será adicionado aos documentos que foram utilizados recentemente. |
| `noValidate` | `boolean` | Permite que sejam inseridos caminhos que não passam pela verificação normal do shell. |
| `strictFileTypes` | `boolean` | O nome do arquivo inserido será limitado aos tipos de arquivos definidos anteriormente. |
| `pathMustExist` | `boolean` | É necessário que exista um caminho de escolha. |
| `fileMustExist` | `boolean` | É necessário que exista um arquivo selecionado. |

```js
const path = await window.muon.fs.dialogs.selectFile({
  title: "Open image",
  filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg"] }],
});

if (path !== null) {
  const image = await window.muon.fs.readFile(path);
  console.log(image.byteLength);
}
```
