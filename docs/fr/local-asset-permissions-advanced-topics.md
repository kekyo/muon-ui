# Autorisations des ressources locales

Dans la version de bureau, le `asset://` modèle URL est traité comme un origine fiable et indépendante,`https://`, à l'exception du fait qu'il n'existe pas de certificat.
Ceci doit être pris en compte lors de la conception rigoureuse, car cela peut avoir un impact sur les problèmes tels que CORS et CSRF.

Par ailleurs, les assets locaux doivent être placés dans un sous-dossier quelconque.
Dans le cas normal, les groupes d'assets sont placés dans le sous-dossier `main/`, comme indiqué par `assets/main/`.

Ce nom `main` correspond, comme dans `asset://main/`, à la partie du nom de domaine de l'URL. Lorsqu'on divise les répertoires comme dans `assets/sub/`, il est possible de les traiter comme des origines distinctes.
Dans la version de bureau, le nom `main` n'a aucun sens particulier. Les assets de la version Android se limitent à un seul origine `https://main.asset.muon.invalid`.

Cette fonctionnalité, combinée avec les contrôles CORS et CSRF mentionnés précédemment, ainsi que `plugin.pages` et `browser.allowUnsafeJavaScriptParentAccess`, permet également de régler en détail les autorisations des pages sur le muon. Voici la définition par défaut

```json
{
  "plugin": {
    // Désormais utilisé dans le mode validate
    "mode": "validate",
    // La fonction d’extension muon ne peut être utilisée que sur la page correspondant à `asset://main/`
    // Par exemple, sur la page `asset://sub/`, il n'est pas possible de faire référence à la bridge d'extension muon
    "pages": ["asset://main/**"]
  }
}
```
