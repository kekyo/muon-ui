# 软件包安装位置

deb 软件包的安装路径分别是 `/usr/lib/<packageName>/` 和 `/usr/bin/<packageName>`。
为了显示启动器信息，还会将 `/usr/share/applications/<desktopId>.desktop` 和 `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png` 作为包级文件进行配置。
在卸载过程中，用户的状态目录不会被删除，但是系统桌面入口和图标会被 dpkg 程序删除，因此启动器的显示也会随之消失。

AppImage 会被放置在使用者指定的位置。在启动过程中，会先将 CEF、所需的 Node.js 以及图标等文件准备就绪，存放在 `$XDG_STATE_HOME/<appId>/runtime/` 中；如果未指定位置，则使用 `~/.local/state/<appId>/runtime/`。菜单的注册路径为 `$XDG_DATA_HOME/applications/<desktopId>.desktop`，如果未指定，则使用 `~/.local/share/applications/<desktopId>.desktop`。从注册点启动时，仍然会使用原始的 AppImage 文件。图标通常会根据状态目录进行定位；如果启用了通知功能，则会将其注册到用户的图标主题中。

如果启用 API 自动启动功能，将会创建 `$XDG_CONFIG_HOME/autostart/<appId>.desktop` 文件；如果未指定文件名称，则创建 `~/.config/autostart/<appId>.desktop` 文件。在将 AppImage 文件移动或重命名后，请务必直接启动应用程序以更新注册信息。已禁用的自动启动功能以及其他应用程序的注册信息则不会发生变化。

即使删除了 AppImage 文件本身，菜单、自动启动功能以及保存的数据仍然会保留下来。在删除文件之前，请先关闭应用程序中的自动启动功能；如果启用了通知功能，则需要执行后续步骤中的注销操作。之后，就可以删除上述不再需要的文件和状态目录了。如果应用程序设置了特定的配置文件或保存位置，那么这些设置仍然会生效。

NSIS 的默认安装路径是 `%LOCALAPPDATA%\Programs\<packageName>-<arch>`。
在表示名称、开始菜单快捷方式、卸载条目中，应使用 `<packageName> (<arch>)` 作为标识。
在卸载过程中，还会删除与 `%LOCALAPPDATA%\<appId>.<arch>` 相关的运行状态数据。
`<arch>` 是 `amd64` 或 `i686`。

## 分发时注册通知

通用通知 API 可以用于在 `notifications.enabled: true` 环境中构建的应用程序。通知的显示、正在进行的操作以及已关闭应用程序的重新启动等场景，其对应的处理条件各不相同。请分别参考 `getCapabilities()` 中的 `interaction`、`launch` 和 `persistence` 部分以获取详细信息。 [通知 API](./muon-built-in-plugin-reference.md#通用通知-api)

### Windows

在 NSIS 中引入这一功能后，系统会为当前用户注册通知相关的应用程序标识符、名称、图标以及启动路径。32 位版本和 64 位版本会使用不同的标识符。在常规部署过程中，用户可以查看通知信息并执行相关操作，但系统不会进行从通知中重新启动所需的注册操作。如果注册信息不完整，系统会显示 `launch.state: "unsupported"` 作为提示信息。

如果希望保持已生效的通知功能并继续进行更新操作，请继续使用相同的应用 ID 和架构。更新后会继承之前的通知记录以及已保存但尚未被接收的事件信息。如果通过 NSIS 改变了注册地址，请务必将注册信息更新到新的地址。对于旧配置下的卸载程序，不会删除新配置所拥有的通知记录。

在用于使通知失效的 NSIS 更新中，会先解除旧版本的通知记录和注册，然后再进行替换。未接收的事件和配置文件则会被保留下来。而在常规卸载过程中，系统会删除相关通知记录，并解除应用程序的注册。如果删除历史记录失败，则会保留旧应用程序，并返回错误提示。

### Linux

要通过通知来启动已终止的应用程序，需要使用具有相关注册 API 的 `xdg-desktop-portal 1.20` 系列应用程序。而在 KDE 系统中，还需要使用 `xdg-desktop-portal-kde 6.2.5` 系列应用程序。旧版的 Portal 能够处理通知显示以及正在运行中的操作。而旧版的 KDE 则无法保证能够成功启动已终止的应用程序。 [Portal 的托管注册 API](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.host.portal.Registry.html) [对 KDE 的修复工作](https://github.com/KDE/xdg-desktop-portal-kde/commit/ddb05b229991e13a8b086bf4c006a2cd2ba55ab0)

`getCapabilities()` 功能用于确认是否可以进行注册以及使用 Portal API。不过，该工具无法判断 KDE 系统的修改历史记录。请务必确认 KDE 系统的版本是否符合上述要求。操作系统所保留的通知信息，与存储在 muon 中的未处理事件是分开的。因此，在通知服务重新启动后，操作系统上保留的通知信息可能会仍然存在。 [Portal Notification 的规范/功能说明](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Notification.html)

| 分发格式 | 注册的时间点以及启动的地点 |
| --- | --- |
| 执行 tar.gz 压缩文件的展开操作 | 在启动工具时，会按用户为单位进行注册。启动程序时，会加载已展开的工具界面。 |
| AppImage | 在首次启动 AppImage 时，需要以用户为单位进行注册。启动程序将使用原始的 AppImage 文件。 |
| deb | 在批量部署时，需要将这些设备注册到系统中。启动程序的位置是 `/usr/lib/<packageName>/<target>/<launcher>` |

以用户为单位进行注册的路径包括：`$XDG_DATA_HOME` 下的 `applications/<desktopId>.desktop`、`dbus-1/services/<desktopId>.service` 以及 `icons/hicolor/256x256/apps/<desktopId>.png`。如果省略了 `XDG_DATA_HOME` 这个环境变量的值，那么就会使用 `~/.local/share` 作为默认值。deb 文件会被放置到 `/usr/share` 目录下，由 dpkg 工具进行管理。仅通过手动展开 AppImage 来创建 AppDir 的话，是无法完成对原始 AppImage 的启动通知注册的。

请保持相同的应用 ID 不变并继续进行更新操作。如果更换了安装位置或文件格式为 AppImage 格式，那么需要重新从新位置直接启动应用程序以更新注册信息。在启动之前，旧的注册信息仍然会保留，因此通过通知来启动应用程序时，启动位置也不会自动改变。

### 在 Linux 上更新和卸载

在关闭应用程序之后，可以使用当前所在位置的启动器来执行以下命令。`./my-app` 部分请替换为实际的启动器名称，或者替换为 AppImage 文件的路径。

```bash
# Remove this application's OS notifications.
./my-app --muon-notification-clear-history

# Remove OS notifications and this launcher's user registration.
./my-app --muon-notification-unregister
```

无论是已保存但尚未被接收的事件，还是已保存但未被领取的配置文件，都不会被删除。系统会通过应用 ID 和启动路径来确认注册的所有者，而不会删除那些仍由当前用户拥有的注册信息。如果尝试删除通知时失败，系统会保留这些注册信息，并返回相应的错误提示。

在删除已发布的文件或 AppImage 时，请先执行 `--muon-notification-unregister` 操作。如果要将系统切换到不提供通知功能的版本，也需要先解除对旧版本的注册，然后再进行替换。如果仍然希望保留通知功能，则需要继续保留对现有通知的注册，以便用户能够从中启动通知功能。

Debian 的系统注册功能是由 dpkg 来处理的。在卸载或更新到无通知版本之前，请以 `--muon-notification-clear-history` 身份运行该程序，以便能够发送通知。不过，软件包的删除操作并不会合并所有用户桌面会话中的通知信息。

## 在 Windows 上使用长路径

在 Windows 的 `user-state` 模式下，会区分出程序的发布源和运行位置。启动器会读取所发布的文件，并将那些需要执行的文件（如 CEF 等）准备到 `%LOCALAPPDATA%\<appId>.<arch>\runtime\` 文件中。在指定路径时，如果使用长路径名，请确保在 runtime 目录、配置文件以及临时目录中使用较短且易于识别的路径名。如果 `LOCALAPPDATA` 这个文件夹本身的体积就很大，那么仅使用这种方式是无法解决这个问题的。`in-place` 模式是由发行方来执行的，因此执行过程中会受到发行方的限制。 [CEF 等的位置限制](./limitation.md#windows-长路径)

可以在 `browser.profilePath` 中指定简短配置文件保存的路径。此设置不会改变 runtime 文件的位置。文件长度以 Windows 字符编码方式中的 UTF-16 为单位计算，且不包括终止字符。如果 runtime 的工作目录长度超过 260 个字符，则启动器会在开始准备之前返回错误。 对于 muon 所处理的数据、配置文件、资产以及插件的相关路径来说，无需更改操作系统的设置。

NSIS 的安装程序具有一些限制，这些限制与操作系统的长路径限制无关。安装路径的上限取决于附带文件的名称和层次结构。文件的绝对路径必须少于 260 个字符，而创建的目录则必须少于 248 个字符。此外，还会检查快捷方式的保存位置，以及用户状态目录中用于存放运行时文件的路径。如果任何一项超过上述限制，安装将会在展开之前被终止。 在常规启动过程中，会显示错误信息；而通过 `/S` 进行静默运行时，则会返回终止码 `206`。请选择较短的安装路径或应用程序名称。

在 NSIS 中，我们已经添加了 `longPathAware`（用于通知 Windows 需要处理长路径的声明），但仍然存在对快捷方式或文件删除操作的限制。NSIS 并不保证能够删除应用程序在状态目录中创建的任意大小的文件。如果应用程序需要存储长数据，请先使用 `muon.fs` 删除这些数据，然后再卸载应用程序。 [关于 NSIS 中长路径的相关注意事项](https://nsis.sourceforge.io/Docs/Chapter4.html#longpathaware) [NSIS 的删除处理](https://github.com/kichik/nsis/blob/v309/Source/exehead/util.c#L176)
