# Limites

## Chemins longs sous Windows

La version Windows de `muon.fs` peut gérer des chemins de répertoires qui dépassent la valeur traditionnelle de `MAX_PATH` (260 caractères, y compris les caractères de fin). Pour les longs cheminements, il n'est pas nécessaire de demander les droits d'administrateur, de modifier la valeur de `LongPathsEnabled`, ni de redémarrer le système. La même politique est également appliquée pour l’acquisition, l’expansion et la copie par les constructeurs. La longueur est mesurée en unités de code UTF-16. Par exemple, la plupart des caractères japonais correspondent au chiffre 1, et la plupart des emoji correspondent au chiffre 2.

Cette solution comporte les restrictions de configuration suivantes.

| Élément | Conditions d’utilisation |
| --- | --- |
| Le runtime, le profil et le répertoire temporaire pour l'exécution de CEF | Utilisez des chemins de notation courte et standard. Il est également nécessaire de disposer de suffisamment d’espace pour ajouter des noms de fichiers internes. Le fait de pouvoir accéder à de longs chemins de données ne garantit pas que le CEF peut être lancé depuis le même endroit. |
| `browser.profilePath` | Si la passe après la résolution est supérieure à 260, ou si elle commence par `\\?\`, l'initialisation sera refusée. Il n'y aura pas de changement automatique de l'endroit de sauvegarde vers un autre endroit. |
| runtime du launcher, `cwd` de `muon.executor`, projet de service Node.js | Le chemin utilisé comme répertoire de travail dans Windows doit être spécifié avec moins de 260 unités de code UTF-16. Si des modules à profondeur de hiérarchie sont utilisés dans les services, ils sont chargés via des chemins relatifs depuis une racine de projet courte. |
| NSIS et les raccourcis | L'emplacement d'installation est limité à un nom de fichier incluant le nom du fichier inclus. Veuillez consulter [Explication de l'emplacement d'installation](./package-install-location-advanced-topics.md). |
| Démarrage automatique | L'ensemble de la commande d'enregistrement de la touche Run, y compris les balises, doit faire moins de 260 caractères. |

Les conditions de configuration de CEF sont déterminées par les valeurs [Traitement de longueur fixe de l'emplacement d'exécution](https://github.com/chromium/chromium/blob/147.0.7727.138/base/base_paths_win.cc) et [Traitement de répertoires temporaires, etc](https://github.com/chromium/chromium/blob/147.0.7727.138/base/files/file_util_win.cc) qui restent dans le Chromium de référence. Pour la relation entre le répertoire de travail et l’exécution des processus, veuillez consulter [Spécifications de Windows](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory). L’épuisement automatique est limité à [Spécification de la clé de registre Run](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys).

Le système de fichiers a également une longueur pour chaque élément de chemin, ainsi qu'une longueur maximale pour l'ensemble du chemin. muon ne réduit pas le nom pour continuer le traitement. Les notations de longueur étendue commençant par `\\?\` ont des règles de décodage différentes ; par conséquent, ne collez pas systématiquement des notations pour l'entrée/sortie de fichiers dans les paramètres de CEF, de shell, d’URI ou de processus externes. [Longueur du chemin de Windows et règles d'analyse](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

## Wayland et Vulkan

Actuellement, CEF (`147.0.14+g76d2442`) ne prend pas en charge pleinement l'utilisation conjointe avec Vulkan dans un environnement Linux+Wayland. Dans de nombreux cas, cette combinaison peut causer des problèmes. Par conséquent, dans muon, lorsque le backend d'affichage Linux est déterminé comme étant Wayland, les fonctionnalités liées à Vulkan de CEF sont automatiquement désactivées.
Par exemple, cela concerne les cas où `XDG_SESSION_TYPE=wayland`, `WAYLAND_DISPLAY` ou `--ozone-platform=wayland` sont détectés.
D'autre part, lorsque le backend X11 est explicitement indiqué comme `--ozone-platform=x11`, cette désactivation n'est pas effectuée.

De plus, dans les environnements Wayland où le backend ANGLE n’est pas spécifié explicitement, pour éviter l’utilisation d’ANGLE via Vulkan, CEF est ajusté pour utiliser le backend OpenGL d’ANGLE.

## Filtrage des importations de modules virtuels

Veuillez noter que la fonction de filtrage de l’importation des modules virtuels du plugin muon ne permet pas d’exclure complètement les attaques de chaîne d’approvisionnement.
Ceci permet de filtrer les appels de fonctions en utilisant les IDs de capacités aléatoires générées par Vite, lorsque des demandes sont envoyées au code muon pendant l'exécution.
Cet ID est une valeur difficile à déduire. Cependant, si l’ID est identifié grâce à une analyse dynamique du bundle chargé, ou par le biais de code malveillant exécuté sur la même page, il est possible que les filtres soient brisés.

D'autre part, la filtrage du URL de la page (configuré automatiquement dans le mode `validate`, ou manuellement dans le mode `simple`) agit de manière efficace, car cela empêche de faire référence directement à l’objet muon via JavaScript.
Par conséquent, veuillez toujours faire attention à ne pas exposer de fonctions de plugins inutiles.

## Backend Android WebView

Pour les instructions sur la création et la vérification d'environnements APK via la CLI publique, veuillez consulter [Compiler et distribuer une application Android](./android.md). Vous pouvez intégrer [Service QuickJS](services.md) dans les applications Android. FCM n'est pas pris en charge.

Le backend WebView d'Android intercepte de manière globale les communications réseau habituelles du WebView via muon. Les options `network.allow`, `network.authorizedOrigin` et `network.localAccess` de la version CEF peuvent être conservées dans l'option commune `muon.json`. Cependant, dans Android, elles ne s'appliquent pas comme conditions permettant ou refusant les communications du WebView. Elles sont averties lors de la configuration explicite.

Sur Android, les permissions de réseau local déterminées par `INTERNET` du Manifest, les permissions liées aux appareils et au niveau d'API, ainsi que les restrictions de sécurité du réseau agissent comme des contraintes globales pour les applications, au-delà de muon. Les restrictions des plateformes web telles que CORS et CSP sont également appliquées comme d'habitude. Dans un environnement où `INTERNET` est attribué, veuillez supposer que la fonction de communication externe depuis WebView est possible même sans une liste d'acceptation pour les muon.

Le plugin RPC muon ne accepte que les machines principales de l'origine HTTPS fiable. Les RPC directs provenant des machines principales d'origines externes, des iframe externes et des iframe de la même origine sont refusés. Cependant, il n'y a aucune garantie que le chemin menant à l'objet de la page parent depuis l'iframe de la même origine soit isolé. Il n’est également pas possible de valider les JavaScript situés sur la même page, en fonction du fichier source. Dans le mode simple, les API publiques peuvent être utilisées ; dans le mode validate, les fonctionnalités valides peuvent être appelées dans la plage de permissions autorisées. Veuillez utiliser CSP en même temps que la gestion des relations de dépendance. [Informations sur l’origine fournies par WebMessageListener](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener)

Les `sources`・`packages` du mode validate sont des vérifications de l'importation directe par Vite. Sur le côté natif, les ID de capacités et les fonctions d'autorisation sont vérifiées. `plugin.pages` est omis, correspond à un tableau vide, `asset://main/**`, `https://main.asset.muon.invalid/**` sont pris en charge, et les autres conditions sont rejetées lors de la compilation. Un tableau vide arrête le bridge. La règle origin n'est pas une filtrage d’URL complet incluant des chemins, donc elle ne fournit pas une complète compatibilité avec les globes d'URL de page de CEF. [Règles d'inscription de WebViewCompat](https://developer.android.com/reference/androidx/webkit/WebViewCompat)

Les assets de l'APK public sont fixés à `https://main.asset.muon.invalid`. Ce host est géré localement par muon, et les assets inexistants ne sont pas transférés vers le réseau externe. Les modifications vers plusieurs hosts d'assets ou hosts personnels ne sont pas supportées dans les builds publiques. Pour les propositions de configuration antérieures et les détails de vérification, veuillez consulter [Enregistrement de la vérification du filtre de réseau](../../filter-limitation.md).

La version Android actuelle de `muon.fs` ne gère que le chemin du système de fichiers réel autorisé par le système d'exploitation Android. La spécification directe de l’URI `content://` et `muon.fs.dialogs` ne sont pas supportées. Nous ne publierons pas non plus `muon.launcher` et `muon.executor`. Les plugins natifs externes peuvent être utilisés dans les modes simple et validate, en les incluant dans l'APK. Cependant, il n'y a aucune fonctionnalité permettant d'ajouter des plugins en dehors de l'APK après l'installation. [Configuration des plugins externes](./android.md#plugins-natifs-précompilés)

## Limites de l’activation du bac à sable CEF sous Linux

Dans les distributions normales de muon, le CEF sandbox est désactivé. Si vous utilisez la méthode setuid, veuillez installer le deb généré avec `muon pack --type deb --linux-sandbox=setuid` via APT. Cette méthode nécessite l'installation dans la zone système et un programme auxiliaire du sandbox dédié au root. [Configuration Linux du CEF sandbox](https://chromiumembedded.github.io/cef/sandbox_setup.html#linux)

AppImage et tar.gz ne sont pas compatibles avec le mode setuid ; ils refusent les spécifications mentionnées lors du processus de compression. LAppImage ne permet pas d’obtenir les droits d’administrateur lors de son démarrage, ni de modifier les paramètres de sandbox du système hôte.
