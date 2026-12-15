# Emplacements d’installation des paquets

Les emplacements d'installation des paquets deb sont `/usr/lib/<packageName>/` et `/usr/bin/<packageName>`.
Pour la présentation du lanceur, `/usr/share/applications/<desktopId>.desktop` et `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png` sont également placés comme fichiers appartenant au paquet.
Lors de l'installation, le dossier state de l'utilisateur n'est pas supprimé. Cependant, l'entrée système de bureau et l'icône sont supprimées par dpkg, ce qui entraîne la disparition de la représentation du lanceur.

L'AppImage est placé dans l'emplacement choisi par l'utilisateur. Lors de l'exécution, CEF, le Node.js nécessaire, les icônes, etc. sont préparés dans `$XDG_STATE_HOME/<appId>/runtime/`. Si ce n'est pas spécifié, on utilise `~/.local/state/<appId>/runtime/`. L'endroit d'enregistrement dans le menu est `$XDG_DATA_HOME/applications/<desktopId>.desktop`, et si ce n'est pas spécifié, c'est `~/.local/share/applications/<desktopId>.desktop`. Le point d'exécution après l'enregistrement est l'original AppImage. Les icônes se réfèrent généralement à un répertoire d'état, et lorsque la notification est activée, elles sont enregistrées dans le thème d'icônes de l'utilisateur.

Lorsque l'autonection est activée via l'API, on crée un fichier `$XDG_CONFIG_HOME/autostart/<appId>.desktop`. Si ce n'est pas spécifié, on crée un fichier `~/.config/autostart/<appId>.desktop`. Après avoir déplacé et renommé l'AppImage, veuillez l'exécuter directement une fois pour mettre à jour l'endroit de référence. Les réglages d'autonection désactivés ou les références aux autres applications ne seront pas modifiés.

Même si vous supprimez l'AppImage lui-même, le menu, l'exécution automatique et les données sauvegardées restent présents. Pour le supprimer, vous devez d'abord désactiver l'exécution automatique dans l'application, puis, si les notifications sont activées, effectuer l'annulation de l'enregistrement mentionnée plus loin. Ensuite, supprimez les fichiers et le répertoire d'état indésirables mentionnés ci-dessus. Les profils et les emplacements de sauvegarde spécifiés par l'application seront pris en compte selon ces paramètres.

Le lieu d'installation par défaut de nsis est `%LOCALAPPDATA%\Programs\<packageName>-<arch>`.
Pour les entrées de nom, raccourcis du Start Menu, et d’effacement, utilisez `<packageName> (<arch>)`.
Lors de l'installation, l'état de runtime de `%LOCALAPPDATA%\<appId>.<arch>` sera également supprimé.
`<arch>` est soit `amd64`, soit `i686`.

## Enregistrement des notifications à la distribution

L'API de notification commune peut être utilisée dans les applications buildées avec `notifications.enabled: true`. La présentation des notifications, les actions en cours et le lancement des applications terminées ont des conditions de fonctionnement différentes. Veuillez vérifier `interaction`, `launch` et `persistence` respectivement avec `getCapabilities()`. [API de notification](./muon-built-in-plugin-reference.md#api-de-notification-commune)

### Windows

Lors de l'introduction dans NSIS, les identifiants de l'application de notification, le nom, l'icône et le point de démarrage sont enregistrés pour les utilisateurs actuels. La version 32 bits et la version 64 bits utilisent des identifiants différents. Lors de l'exécution normale, il est possible d'utiliser la notification et les opérations en cours, mais les enregistrements nécessaires pour un démarrage depuis la notification ne sont pas effectués. Les insuffisances d'enregistrement peuvent être vérifiées avec `launch.state: "unsupported"` et une raison.

Si vous souhaitez mettre à jour les notifications tout en les maintenant valides, veuillez utiliser le même ID d’application et la même architecture. Les notifications précédentes ainsi que les événements non reçus sauvegardés seront transférés. Si vous avez modifié l’endroit d’installation via NSIS, veuillez mettre à jour l’enregistrement pour correspondre à l’endroit de démarrage nouveau. Les désinstallateurs de l’ancien configuration ne supprimeront pas les enregistrements de notifications détenus par la nouvelle configuration.

Dans les mises à jour NSIS permettant d’annuler les notifications, les historiques et les enregistrements des versions antérieures sont supprimés avant de les remplacer. Les événements non reçus et les profils sont conservés. Lors de l’effacement normal, les notifications associées à ces éléments sont supprimées, et l’enregistrement est également annulé. En cas d’échec à la suppression de l’historique, l’ancien application est conservé, et une erreur est renvoyée.

### Linux

Pour démarrer une application terminée depuis les notifications, il est nécessaire d'avoir une version `xdg-desktop-portal 1.20` ou ultérieure, qui dispose de l'API d'enregistrement des applications hôtes. Dans KDE, il est également nécessaire d’utiliser une version ultérieure à `xdg-desktop-portal-kde 6.2.5`. L'ancien Portal gère les notifications et les actions en cours. Dans l'ancien KDE, il n'est pas garanti que les applications terminées puissent être lancées. [API d'enregistrement d'hôte du portail](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.host.portal.Registry.html) [Corrections de KDE](https://github.com/KDE/xdg-desktop-portal-kde/commit/ddb05b229991e13a8b086bf4c006a2cd2ba55ab0)

`getCapabilities()` Vérifie l’enregistrement et la possibilité d’utiliser les API du portail. Cependant, il n’est pas possible de déterminer les modifications apportées par KDE. Dans KDE, veuillez également vérifier les conditions de version mentionnées ci-dessus. Les notifications stockées dans l’OS et les événements non reçus conservés dans muon sont distincts. Il n’est pas garanti que les notifications de l’OS restent après redémarrage du service de notification. [Spécifications de Portal Notification](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Notification.html)

| Format de distribution | Moment de l'inscription et destination d'exécution |
| --- | --- |
| Exécution de l'ouverture du fichier tar.gz | Enregistré par utilisateur lors de la première démarrage de la lanceur. L'endroit de démarrage est la lanceur déployée. |
| AppImage | Lors de la première démarrage d’un AppImage, il est enregistré au niveau de l’utilisateur. Le lieu de démarrage est l’original AppImage. |
| deb | Enregistrer dans le système lors de l'introduction du package. L'endroit de démarrage est `/usr/lib/<packageName>/<target>/<launcher>`. |

Les emplacements de registration par utilisateur sont `$XDG_DATA_HOME` / `applications/<desktopId>.desktop`, `dbus-1/services/<desktopId>.service`, et `icons/hicolor/256x256/apps/<desktopId>.png`. Si `XDG_DATA_HOME` est omis, il s'agira de `~/.local/share`. Deb place les fichiers correspondants dans le répertoire `/usr/share`, et dpkg s’occupe de leur gestion. Seule l'AppDir qui a été déployée manuellement avec AppImage ne permet pas de créer de registre d'activation de notification vers l'original AppImage.

Maintenez et mettez à jour le même ID d’application. Si vous déplacez ou changez l’emplacement de l’application ou de son fichier AppImage, lancez l’application directement depuis le nouveau lieu pour mettre à jour les informations de référence. Avant le lancement, les anciennes informations de référence restent en place, donc l’emplacement de l’application depuis les notifications ne change pas automatiquement.

### Mettre à jour et désinstaller sous Linux

Après avoir terminé l'application, vous pouvez exécuter la commande suivante via le lanceur de la configuration actuelle. Veuillez remplacer `./my-app` par le nom réel du lanceur ou par le chemin de l'AppImage.

```bash
# Remove this application's OS notifications.
./my-app --muon-notification-clear-history

# Remove OS notifications and this launcher's user registration.
./my-app --muon-notification-unregister
```

Ni les événements ni les profils non reçus qui ont déjà été sauvegardés ne seront supprimés. Les propriétaires des enregistrements sont vérifiés en utilisant l’ID de l’application et le chemin d’exécution. Les enregistrements que vous possédez actuellement ne seront pas détruits. Si la suppression des notifications échoue, l’enregistrement sera conservé, mais une erreur sera renvoyée.

Lorsque vous supprimez les fichiers distribués ou les AppImage, exécutez d'abord `--muon-notification-unregister`. Si vous mettez à jour vers une version qui désactive la fonction de notification, vous devez d'abord déverrouiller l'enregistrement dans la version ancienne avant de le remplacer. Si vous mettez à jour en maintenant la fonction de notification activée, vous devez maintenir l'enregistrement afin qu'il puisse être démarré depuis les notifications existantes.

L'enregistrement du système de deb est supprimé par dpkg. Avant l'installation, l'annulation ou la mise à jour vers une version sans notification, exécutez `--muon-notification-clear-history` en tant qu'utilisateur de bureau ayant publié une notification. Le processus de suppression des paquets ne supprime pas collectivement les notifications présentes dans les sessions de bureau de chaque utilisateur.

## Utiliser des chemins longs sous Windows

Dans le mode `user-state` de Windows, on sépare le fournisseur et l'emplacement d'exécution. Launcher lit les fichiers distribués et prépare les fichiers nécessaires à l'exécution de CEF, etc., dans le format `%LOCALAPPDATA%\<appId>.<arch>\runtime\`. Même lorsque vous utilisez des chemins longs pour la distribution, veuillez utiliser des chemins courts et standard pour les répertoires runtime, les profils et les répertoires temporaires. Si le mot `LOCALAPPDATA` est déjà long, alors ce mode de fonctionnement ne suffit pas pour résoudre le problème. La méthode `in-place` est exécutée depuis le fournisseur, donc les contraintes de compilation s'appliquent à cet endroit. [Contraintes de configuration telles que CEF](./limitation.md#chemins-longs-sous-windows)

Vous pouvez spécifier l'emplacement de stockage du profil court via `browser.profilePath`. Avec cette configuration, l'emplacement de runtime ne change pas. La longueur est mesurée en unités de code UTF-16, qui est la représentation des caractères de Windows. Les caractères de fin ne sont pas inclus dans cette mesure. Lorsque le répertoire de travail de runtime atteint 260 ou plus, le launcher renvoie une erreur avant de commencer les préparations. Les modifications de la politique de l'OS ne sont pas nécessaires pour les longs chemin de données, fichiers de configuration, assets et plugins traités par muon.

L'installateur NSIS limite la configuration de l'emplacement où l'installation peut se faire, sans dépendre de la longueur des chemins du système d'exploitation. La limite supérieure pour l'emplacement d'installation varie en fonction du nom et de la hiérarchie des fichiers inclus dans le paquet. Le chemin absolu des fichiers doit être inférieur à 260, et le répertoire créé doit être inférieur à 248. Les emplacements de stockage des raccourcis et de la zone de runtime prévue dans le répertoire d'état de l'utilisateur sont également vérifiés. Si l'un de ces emplacements dépasse la limite, l'installation est interrompue avant de se poursuivre. Lors de l'exécution normale, une erreur est affichée, et lors de l'exécution silencieuse par `/S`, le code de fin `206` est retourné. Veuillez choisir un emplacement d'installation court ou un nom d'application.

NSIS inclut `longPathAware` (une déclaration permettant à Windows de savoir qu'il s'agit de traiter des fichiers longs), mais les restrictions liées aux actions de suppression et de création de raccourcis persistent. NSIS ne garantit pas que les fichiers de n'importe quelle longueur créés par l'application dans le répertoire de statut puissent être supprimés ultérieurement. Les applications qui stockent des données longues doivent supprimer ces données via `muon.fs` avant de les désinstaller. [Remarques concernant le long chemin de NSIS](https://nsis.sourceforge.io/Docs/Chapter4.html#longpathaware) [Traitement d'élimination de NSIS](https://github.com/kichik/nsis/blob/v309/Source/exehead/util.c#L176)
