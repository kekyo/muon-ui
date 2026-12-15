# muon DevTools

Sur ordinateur, suivez les étapes ci-dessous pour ouvrir muon DevTools, déboguer l’application et mesurer ses performances comme dans Chromium ou Chrome.
Pour inspecter une WebView de débogage sur Android, connectez l’appareil via ADB et ouvrez `chrome://inspect/` dans Chrome. [Débogage à distance de WebView](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)

Si l'application démarre depuis Vite avec `vite dev`, les clés de démarrage muon et DevTools de `F12` ainsi que la clé de recyclage de `Ctrl+F12` seront automatiquement activées. Cependant, après la compilation, l'application muon ne peut pas ouvrir muon DevTools par défaut.

En ajoutant explicitement les définitions suivantes à `muon.json`, il est possible de faire apparaître DevTools pour l’application muon après la compilation

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

Ceci est un exemple où la clé `F12` est assignée à l'affichage dans DevTools. Il est également possible de spécifier d'autres clés ou de les combiner comme dans le cas de `shift+f12`.

DevTools peut également être affiché par d'autres moyens.
En utilisant la fonction de débogage à distance appelée CDP (Chrome DevTools Protocol), il est possible d’afficher DevTools à distance, en utilisant Chromium ou Chrome.

Cependant, cette fonction est également désactivée par défaut. Nous ajoutons également la définition suivante à `muon.json`

```json
{
  "cdp": {
    "enable": true
  },
}
```

Après avoir lancé l'application muon avec cette configuration, affichez la page `chrome://inspect/` dans Chromium ou Chrome.

![chrome://inspect/](../../images/inspect.png)

Ici, en cliquant sur le lien `inspect` de l’instance muon affichée dans "Remote Target", il est possible de connecter cette muon au CDP et d’afficher le Remote DevTools.

muon peut déverrouir DevTools de manière autonome, donc il n’est pas nécessaire d’utiliser CDP pour activer DevTools à distance. Cependant, l’utilisation de CDP permet également d’utiliser d’autres débogueurs.

Par exemple, en ajoutant la définition suivante au fichier de configuration de VS Code `.vscode/launch.json`, il est possible de débuter une session de débogage dans VS Code

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "chrome",
      "request": "attach",
      "name": "Attach to muon",
      "port": 9222,
      "webRoot": "${workspaceFolder}"
    }
  ]
}
```

Pour `port`, on spécifie la même valeur que `cdp.port` pour `muon.json`. La valeur par défaut est `9222`.
