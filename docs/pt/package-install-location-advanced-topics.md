# Locais de instalação dos pacotes

O local de instalação do pacote deb é `/usr/lib/<packageName>/` e `/usr/bin/<packageName>`.
Para a exibição do lançador, os arquivos `/usr/share/applications/<desktopId>.desktop` e `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png` também são configurados como arquivos pertencentes ao pacote.
Ao desinstalar o programa, o diretório de estado do usuário não é excluído. No entanto, a entrada no desktop do sistema e as ícones são excluídas pelo dpkg. Portanto, a exibição do lançador de aplicativos desaparece.

O AppImage é colocado no local escolhido pelo usuário. Durante a inicialização, o CEF, o Node.js necessário, as ícones, etc., são preparados para o diretório `$XDG_STATE_HOME/<appId>/runtime/`. Se nada for especificado, será utilizado o diretório `~/.local/state/<appId>/runtime/`. O endereço de registro no menu é `$XDG_DATA_HOME/applications/<desktopId>.desktop`. Se não for especificado, o valor será `~/.local/share/applications/<desktopId>.desktop`. O local de início após o registro é o mesmo do AppImage original. As ícones, normalmente, referenciam o diretório de estados. Quando as notificações estão ativas, os ícones são registrados no tema correspondente ao usuário.

Quando a automação é ativada por meio da API, será criado um arquivo com o nome `$XDG_CONFIG_HOME/autostart/<appId>.desktop`. Se o nome não for especificado, será criado um arquivo com o nome `~/.config/autostart/<appId>.desktop`. Após mover e renomear o arquivo AppImage, é necessário iniciá-lo diretamente e atualizar os dados de registro. A automação desativada e o registro de outros aplicativos não serão alterados.

Mesmo se você excluir o próprio arquivo AppImage, os menus, o automação de inicialização e os dados armazenados continuarão existindo. Para excluir esses arquivos, primeiro desative a automação de inicialização no aplicativo. Se as notificações estiverem ativas, execute a desativação das configurações descrita anteriormente. Depois, exclua os arquivos e diretórios relacionados ao estado do aplicativo. As configurações de perfil e local de armazenamento do aplicativo continuarão a ser aplicadas, conforme especificado pelo próprio aplicativo.

O local de instalação padrão do nsis é `%LOCALAPPDATA%\Programs\<packageName>-<arch>`.
Para indicar o nome do item, o atalho do Menu Iniciar e a entrada para desinstalar o item, utiliza-se o caractere `<packageName> (<arch>)`.
Ao desinstalar o programa, o estado de execução do `%LOCALAPPDATA%\<appId>.<arch>` também será eliminado.
`<arch>` é igual a `amd64` ou `i686`.

## Registro de notificações na distribuição

A API de notificações comuns pode ser utilizada em aplicações desenvolvidas com o parâmetro `notifications.enabled: true`. A exibição de notificações, as operações em andamento e o início de aplicativos que já foram encerrados têm condições diferentes de funcionamento. Use a função `getCapabilities()` para verificar, separadamente, os valores de `interaction`, `launch` e `persistence`. [API de notificação](./muon-built-in-plugin-reference.md#api-comum-de-notificações)

### Windows

Quando implementado no NSIS, ele registra o identificador da aplicação de notificação, o nome, o ícone e o local de início da aplicação para os usuários atuais. As versões 32-bit e 64-bit utilizam identificadores diferentes. Na execução normal da aplicação, é possível visualizar as notificações e realizar as operações necessárias. No entanto, as registrações necessárias para iniciar a aplicação a partir das notificações não são realizadas. A falta de registros pode ser verificada com o código `launch.state: "unsupported"` e a respectiva razão.

Se você deseja atualizar as notificações mantendo-as ativas, use o mesmo ID do aplicativo e a mesma arquitetura. As notificações anteriores e os eventos não recebidos armazenados serão transferidos para a atualização. Se você alterar o local de registro no NSIS, você deve atualizar o registro para o novo local de execução. Os anunciantes com configurações antigas não perderão seus registros de notificação, mesmo que o novo local de registro não opere sobre eles.

Na atualização do NSIS para anular as notificações, os históricos e registros de notificações do versão anterior são removidos. Os eventos e perfis que ainda não foram recebidos são mantidos. Na desinstalação normal, as notificações associadas a esses aplicativos são removidas, e o registro do aplicativo é cancelado. Se a eliminação do histórico falhar, o aplicativo antigo é mantido, e um erro é retornado.

### Linux

Para executar um aplicativo que já terminou de ser utilizado a partir da notificação, é necessário que o software `xdg-desktop-portal 1.20` ou versões posteriores tenham a API necessária para registrar os aplicativos hospedados. No KDE, é necessário ter o `xdg-desktop-portal-kde 6.2.5` ou versões posteriores. O antigo Portal lidava com a exibição de notificações e com as operações que estavam em andamento. No antigo KDE, não é garantido que os aplicativos que já foram encerrados possam ser iniciados novamente. [API de registro de hosts do Portal](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.host.portal.Registry.html) [Correções no KDE](https://github.com/KDE/xdg-desktop-portal-kde/commit/ddb05b229991e13a8b086bf4c006a2cd2ba55ab0)

O `getCapabilities()` verifica se a registro e a utilização da API do Portal são possíveis. No entanto, não é possível determinar se as correções feitas no KDE estão corretas ou não. No KDE, também é necessário verificar as condições de versão mencionadas acima. As notificações armazenadas no sistema operacional e os eventos não recebidos no muon são coisas diferentes. Não há garantia de que as notificações do sistema operacional permanecerão ativas após a reinicialização do serviço de notificação. [Especificações do Portal de Notificações](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Notification.html)

| Formato de distribuição | O momento certo para se registrar e o local onde o aplicativo será iniciado |
| --- | --- |
| Executar o arquivo em formato tar.gz. | Ao iniciar o lançador pela primeira vez, os usuários devem se registrar individualmente. O local de início é o próprio lançador que foi descompactado. |
| AppImage | Ao iniciar o AppImage pela primeira vez, os usuários devem se registrar individualmente. O local de início será o próprio AppImage. |
| deb | Durante a implementação do pacote, é necessário registrar o mesmo no sistema. O local de inicialização é `/usr/lib/<packageName>/<target>/<launcher>`. |

Os locais de registro por usuário são os `applications/<desktopId>.desktop`, `dbus-1/services/<desktopId>.service` e `icons/hicolor/256x256/apps/<desktopId>.png` abaixo de `$XDG_DATA_HOME`. Se `XDG_DATA_HOME` for omitido, o resultado será `~/.local/share`. Os arquivos correspondentes ao formato deb são armazenados nos locais indicados por `/usr/share`, e o dpkg é responsável por gerenciá-los. Se o AppImage for expandido manualmente, o registro de inicialização do aplicativo no original não será criado.

Por favor, mantenha o mesmo ID do aplicativo e faça as atualizações necessárias. Se você mudar o local de instalação ou o nome do arquivo AppImage, você precisará iniciar o aplicativo diretamente no novo local para atualizar a informação de registro. Antes da inicialização, a informação de registro antiga continuará ativa. Portanto, o local de inicialização, indicado nas notificações, também não mudará automaticamente.

### Atualização e remoção no Linux

Após encerrar o aplicativo, você pode executar o seguinte comando no lançador que está ativado no momento. Substitua `./my-app` pelo nome real do lançador ou pelo caminho para o arquivo AppImage.

```bash
# Remove this application's OS notifications.
./my-app --muon-notification-clear-history

# Remove OS notifications and this launcher's user registration.
./my-app --muon-notification-unregister
```

Nenhum dos eventos ou perfis que já foram salvos, mas ainda não foram recebidos, será excluído. O proprietário do registro será verificado com base no ID do aplicativo e no caminho de inicialização. Os registros que já estão em outro local não serão desativados. Se a exclusão das notificações falhar, o registro será mantido, e um erro será retornado.

Ao excluir os arquivos de distribuição ou o AppImage, é necessário executar primeiro o comando `--muon-notification-unregister`. Se você deseja atualizar para uma versão que não tenha o recurso de notificação, você deve primeiro desativar o registro da versão antiga e, em seguida, substituí-la pela nova versão. Se você quiser manter o recurso de notificação ativo durante a atualização, você deve manter o registro das notificações existentes.

O registro do sistema do deb é removido pelo dpkg. Antes de desinstalar o pacote ou atualizar para uma versão sem notificações, execute o comando `--muon-notification-clear-history` como usuário do ambiente de trabalho onde as notificações foram enviadas. A eliminação dos pacotes não remove as notificações presentes nas sessões de trabalho de cada usuário.

## Usar caminhos longos no Windows

No método `user-state` do Windows, a localização do local de distribuição e do local de execução são separadas. O launcher lê os arquivos de distribuição e prepara os arquivos necessários para a execução do CEF, etc., no local indicado por `%LOCALAPPDATA%\<appId>.<arch>\runtime\`. Mesmo quando se utiliza um caminho longo para a localização da distribuição, deve-se usar caminhos curtos e de fácil escrita para os diretórios de runtime, perfil e diretórios temporários. Se o próprio `LOCALAPPDATA` for muito longo, esse método não será suficiente para resolver o problema. O método `in-place`, por sua vez, permite que o programa seja executado no local indicado, e as restrições de execução são aplicadas nesse local. [Restrições de configuração, como as relacionadas ao CEF](./limitation.md#caminhos-longos-no-windows)

O `browser.profilePath` permite especificar o local onde o perfil será salvo. Nessa configuração, o local onde se encontra o arquivo “runtime” não muda. O comprimento é medido em unidades de código do formato de caracteres UTF-16 utilizado no Windows. Não inclui os caracteres de fim de linha. Quando o diretório de trabalho do runtime atinge o valor de 260 ou mais, o launcher retorna um erro antes de começar a sua execução. As mudanças nas políticas do sistema operacional não são necessárias no caso dos dados, arquivos de configuração, ativos e plugins que são manipulados pelo muon.

O instalador do NSIS tem limitações quanto à configuração do local de instalação, sem depender das políticas de caminho do sistema operacional. O limite máximo para o local de instalação depende do nome e da hierarquia dos arquivos incluídos no pacote de instalação. O caminho absoluto dos arquivos deve estar abaixo de 260 caracteres, e o diretório onde os arquivos serão armazenados deve ter menos de 248 caracteres. Além disso, o local onde serão salvos os atalhos e onde será armazenado o diretório de estado do usuário também é verificado. Se algum desses limites for excedido, a instalação será interrompida antes mesmo de começar. Na inicialização normal, são exibidos erros. Quando o comando é executado em modo silencioso, com o parâmetro `/S`, é retornado o código de finalização `206`. Por favor, selecione um local de instalação curto e um nome para o aplicativo.

No NSIS, foi adicionado o `longPathAware` (um comando que informa ao Windows sobre a manipulação de caminhos longos). No entanto, ainda existem restrições relacionadas à eliminação de arquivos e pastas. O NSIS não garante que arquivos de qualquer tamanho criados pela aplicação posteriormente possam ser eliminados. Aplicações que armazenam dados de grande tamanho devem eliminar esses dados através do `muon.fs`, e só então desinstalar a aplicação. [Atenções relacionadas ao caminho longo do NSIS](https://nsis.sourceforge.io/Docs/Chapter4.html#longpathaware) [Processamento de eliminação do NSIS](https://github.com/kichik/nsis/blob/v309/Source/exehead/util.c#L176)
