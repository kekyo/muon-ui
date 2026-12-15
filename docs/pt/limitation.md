# Limitações

## Caminhos longos no Windows

A versão para Windows do `muon.fs` permite que caminhos locais que excedem os 260 caracteres do formato tradicional `MAX_PATH` sejam processados de forma normal. Não é necessário pedir permissões de administrador, nem alterar o `LongPathsEnabled` ou reiniciar o sistema para lidar com caminhos longos. A mesma política é aplicada à obtenção, expansão e cópia de dados pelo builder. O comprimento dos dados é medido em unidades de código UTF-16. Por exemplo, muitos caracteres japoneses têm um comprimento de 1 unidade, enquanto muitos símbolos têm um comprimento de 2 unidades.

Nessa resposta, ainda existem as seguintes restrições de configuração.

| Item | Condições de uso |
| --- | --- |
| O runtime, os perfis e os diretórios temporários necessários para a execução do CEF. | Por favor, use caminhos de nome curtos e simples. Também é necessário ter espaço suficiente para adicionar nomes de arquivos internos. O fato de poder acessar caminhos de dados longos não garante que o CEF possa ser iniciado da mesma localização. |
| `browser.profilePath` | Se o caminho resolvido tiver mais de 260 caracteres, ou se começar com o caractere `\\?\`, a inicialização será rejeitada. Além disso, não será feita nenhuma alteração automática no local de armazenamento do arquivo. |
| O runtime do launcher, `muon.executor`, `cwd`, o projeto do serviço Node.js | O caminho que será usado como diretório de trabalho no Windows deve ter menos de 260 unidades de código UTF-16. Quando se utilizam módulos de camada profunda nos serviços, os caminhos relativos são utilizados para acessar esses módulos, a partir do caminho principal do projeto. |
| NSIS e Shortcuts | O local de instalação está limitado ao comprimento do nome do arquivo incluído no pacote. Por favor, consulte o item [Instruções sobre o local de instalação](./package-install-location-advanced-topics.md). |
| Inicialização automática | O texto completo do comando de registro da chave “Run”, que contém as tags de referência, deve ter um comprimento inferior a 260 caracteres. |

As condições de configuração do CEF são determinadas por [Processamento de dados com tamanho fixo no local de execução](https://github.com/chromium/chromium/blob/147.0.7727.138/base/base_paths_win.cc) e [Processamento de diretórios temporários, entre outros](https://github.com/chromium/chromium/blob/147.0.7727.138/base/files/file_util_win.cc), que permanecem no Chromium. A relação entre o diretório de trabalho e o início dos processos é definida por [Especificações do Windows](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory). Para saber o limite máximo de inicialização automática, consulte [Especificação da chave Run do Registro](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys).

No sistema de arquivos, existem limites para o comprimento de cada elemento de caminho, bem como para o comprimento total do caminho. O muon não corta o nome do arquivo para continuar o processamento. A notação de comprimento extra que começa com `\\?\` possui regras de análise diferentes. Portanto, não se deve aplicar a mesma notação para a entrada/saída de arquivos, nas configurações do CEF, no shell, nos URI ou nos argumentos dos processos externos. [Comprimento do caminho no Windows e regras de análise](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

## Wayland e Vulkan

Atualmente, o CEF (`147.0.14+g76d2442`) não suporta completamente a utilização do Vulkan em ambientes Linux+Wayland. Em muitos casos, essa combinação pode causar problemas. Por isso, no muon, quando o back-end de exibição do Linux é determinado como sendo Wayland, as funcionalidades relacionadas ao Vulkan do CEF são desativadas automaticamente.
Por exemplo, o caso em que `XDG_SESSION_TYPE=wayland`, `WAYLAND_DISPLAY` ou `--ozone-platform=wayland` são detectados.
Por outro lado, quando o backend X11 está especificado, como no caso de `--ozone-platform=x11`, essa desativação não é realizada.

Além disso, em ambientes Wayland, onde o back-end do GL/ANGLE não é especificado explicitamente, para evitar o uso do ANGLE via Vulkan, o CEF é ajustado para utilizar o back-end OpenGL do ANGLE.

## Filtragem de importações de módulos virtuais

Vale ressaltar que a função de filtragem do módulo virtual do plug-in muon não elimina completamente os ataques à cadeia de suprimentos.
Isso significa que, durante a execução, quando se fazem pedidos ao código muon, a função Vite utiliza um ID de capacidade aleatório gerado para filtrar as chamadas às funções.
Esse ID é um valor difícil de deduzir. No entanto, se o ID for identificado através da análise dinâmica do bundle carregado, ou por meio de código malicioso executado na mesma página, é possível que as filtragens sejam quebradas.

Por outro lado, a filtragem do URL da página (configurada automaticamente no modo `validate` ou manualmente no modo `simple`) torna impossível que o próprio objeto muon seja acessado por meio de JavaScript. Isso é um mecanismo eficaz para impedir que o objeto muon seja manipulado de forma indevida.
Portanto, tenha sempre cuidado para não exibir funções de plugins desnecessários.

## Backend do Android WebView

Para saber como criar APKs utilizando a CLI e quais são os ambientes testados, consulte [Compilar e distribuir aplicativos Android](./android.md). É possível incluir o [Serviço QuickJS](services.md) nas aplicações Android. O FCM não é compatível com isso.

O backend do Android WebView não intercepta de forma abrangente as comunicações de rede realizadas pelo WebView. Em outras palavras, o muon não intercepta todas as comunicações de rede realizadas pelo WebView. Nas versões do CEF, os valores `network.allow`, `network.authorizedOrigin` e `network.localAccess` podem ser salvos no mesmo valor `muon.json`. No entanto, no Android, esses valores não são aplicados como condições para permitir ou negar a comunicação via WebView. Em vez disso, ocorre um aviso quando esses valores são definidos de forma explícita.

No Android, o campo `INTERNET` do Manifesto, as permissões de rede locais, conforme o dispositivo e o nível de API, bem como a Configuração de Segurança da Rede, funcionam como restrições gerais para todas as aplicações, além do que é estabelecido pelo muon. As restrições das plataformas web, como CORS e CSP, também são aplicadas, como de costume. Em ambientes onde o `INTERNET` é atribuído, pode-se assumir que é possível realizar comunicações externas a partir do WebView, mesmo sem haver uma lista de permitidos para o muon como destino da comunicação.

A plataforma muon RPC aceita apenas chamadas provenientes do mainframe da origem HTTPS, que é considerada confiável. Chamadas provenientes de mainframes de origens externas, de iframes externos ou de iframes da mesma origem são rejeitadas. No entanto, não há garantia de que o acesso aos objetos da página principal seja isolado até o ponto de acesso ao objeto da página principal. Também não é possível autenticar o JavaScript na mesma página, de acordo com o arquivo de origem. No modo simple, é possível utilizar a API pública. No modo validate, as chamadas podem ser realizadas dentro dos limites de permissões das capacidades validadas. É recomendado utilizar tanto o CSP quanto o gerenciamento das dependências. [Informações de origem do WebMessageListener](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener)

Os parâmetros `sources` e `packages` no modo validate referem-se à verificação de importações diretas por meio do Vite. No lado nativo, são verificadas as IDs de capacidade e as funções de permissão. O parâmetro `plugin.pages` é omitido; ele corresponde a um array vazio. Os parâmetros `asset://main/**` e `https://main.asset.muon.invalid/**` também são considerados como condições de rejeição durante o processo de compilação. Um array vazio faz com que o bridge seja interrompido. A regra “origin” não permite filtragem de URLs completos, incluindo caminhos. Portanto, não há compatibilidade total com os URLs fornecidos pelo CEF. [Regras de injeção do WebViewCompat](https://developer.android.com/reference/androidx/webkit/WebViewCompat)

Os ativos do APK público são fixados no endereço `https://main.asset.muon.invalid`. Este host é utilizado pelo muon para processamento local; além disso, os ativos que não existem no local são enviados para a rede externa. Alterações para múltiplos hosts ou hosts específicos não são suportadas no build público. Para saber mais sobre as configurações anteriores e os procedimentos de verificação, consulte o arquivo [Registro de verificação da filtragem de rede](../../filter-limitation.md).

A versão atual do `muon.fs` para Android permite o uso apenas dos caminhos de sistema de arquivos que são permitidos pelo sistema operacional Android. A indicação direta do URI `content://` e o método `muon.fs.dialogs` não são suportados. Também não vou publicar os arquivos `muon.launcher` e `muon.executor`. As plugins nativos externos podem ser utilizados tanto no modo simple quanto no modo validate, desde que estejam incluídos no APK. No entanto, não há possibilidade de adicionar novos plugins fora do APK após a instalação. [Configuração de plugins externos](./android.md#plugins-nativos-pré-compilados)

## Restrições para ativar a sandbox do CEF no Linux

Nos distribuições normais de muon, o sandbox CEF é desativado. Se você utilizar o método setuid, por favor, instale o arquivo deb gerado em `muon pack --type deb --linux-sandbox=setuid` através do APT. Esse método requer a configuração do arquivo no domínio do sistema, além da necessidade de um programa auxiliar para o sandbox, que pertença ao usuário root. [Configurações do Linux no CEF Sandbox](https://chromiumembedded.github.io/cef/sandbox_setup.html#linux)

O AppImage e o formato tar.gz não suportam o modo setuid. Portanto, esses formatos rejeitam as configurações mencionadas durante o processo de compactação. O AppImage não oferece funcionalidades para obter permissões de administrador ou para alterar as configurações da sandbox do host.
