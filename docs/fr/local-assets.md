# Configuration des ressources locales

L'une des fonctionnalités caractéristiques de muon est l’objet local.
La version de bureau fait référence aux assets locaux depuis `asset://`. La version Android charge les assets inclus dans l'APK depuis `https://main.asset.muon.invalid/`. [Configurations d'assets pour Android](./android.md#configuration-et-api-de-muon)

Si vous utilisez le plugin muon Vite, il n’est pas nécessaire de vous en soucier beaucoup. Cependant, il est utile de savoir comment l’application muon affiche les pages.
Dans la version de bureau, la manière de l'exécuter modifie l'endroit où les assets sont référencés.

1. `npm run dev` Au moment de l'exécution, muon lit `http://localhost:5173/index.html` depuis le serveur de développement de Vite.
2. Si l'application muon est exécutée à partir de `npx muon run`, muon peut directement faire référence au contenu de `dist/` comme `asset://main/`. Par conséquent, `asset://main/index.html` est renvoyé.
3. Si l’application muon générée à partir de `npm run build` est exécutée (comme `dist-muon/linux-amd64/`), les fichiers d’assets peuvent être directement référencés comme `asset://main/`. En conséquence, `asset://main/index.html` est référencé. À ce moment-là, les fichiers d’assets ne sont pas référencés via `dist/`, mais plutôt via `assets.zip`, qui contient ces fichiers en tant que paquet.

Le premier cas facilite le débogage avec le HMR de Vite. Le serveur Vite (`http://localhost:5173/`) n’est l’origine de l’URL que lors du démarrage depuis Vite en développement. Les cas 2 et 3 se rapprochent de l’application distribuée et utilisent l’origine `asset://main/`.

Ainsi, comme l'origine de l'URL change, il est nécessaire de faire attention lors de l'implémentation de l'application muon.
Par exemple, si l'on écrit du code pour déterminer l'URL actuelle de manière fixe à partir de `http://localhost:5173/`, l'application muon commencera à fonctionner de manière incorrecte dès qu'elle sera construite.
Pour les développeurs qui utilisent régulièrement Vite, il est généralement prévu que le URL source change après le déploiement. Par conséquent, on ne ressent pas vraiment de différence notable.
