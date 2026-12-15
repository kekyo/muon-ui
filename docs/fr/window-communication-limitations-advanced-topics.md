# Limites de la communication entre fenêtres

Voici les paramètres pour la version de bureau. Pour la version Android, il suffit de ne pas spécifier `browser.allowUnsafeJavaScriptParentAccess`, ou de désigner une liste vide.

`browser.allowUnsafeJavaScriptParentAccess` permet de filtrer si les objets de la page parent peuvent être accédés depuis la page enfant, par exemple lorsqu’une autre page est ouverte dans une autre fenêtre.
Dans les paramètres, il s'agit d'une liste vide, et l'accès à l'objet de la page parent n'est pas autorisé dans toutes les pages.

Ce filtre s'applique à l'URL des pages d’héritage qui s’ouvrent.
Par exemple, les pages enfants sont placées sous `asset://sub/` et séparées de `main`, et les pages enfants sont autorisées comme suit

```json
{
  "browser": {
    "allowUnsafeJavaScriptParentAccess": [
      "asset://sub/**"  // Permettre de faire référence à la page parent depuis la page enfant
    ]
  }
}
```

Page parent (`asset://main/index.html`)

```javascript
// Exemple de conservation des informations consultées depuis la page enfant dans la fenêtre
window.foobarText = "ABC";

// Ouvrez la page (`asset://sub/index.html`)
window.open("asset://sub/index.html", "sub-window");
```

Page fille (`asset://sub/index.html`)

```javascript
// Il est possible d’accéder aux informations de la page parent depuis la page enfant
const parentFoobarText = window.opener.foobarText;
```

En utilisant cette méthode, il est possible de transférer facilement des informations de la page parent vers les pages enfants, même pour des origines différentes.
Cette configuration ne contrôle que si la référence à la page parent par `window.opener` est autorisée, sans modifier les opérations sur la fenêtre parent ou le cycle de vie des fenêtres parent-enfant.
Si `noopener` ou `noreferrer` est spécifié sur la page, même si cela correspond à cette liste de permissions, `window.opener` sera coupée.

D'ailleurs, cette fonction est sous forme de liste blanche, en raison de ses risques.
Il existe un risque de pouvoir accéder facilement aux fonctions du plugin muon via les objets de la page parentale

```javascript
// Si le plugin muon est visible sur la page parent,
// On peut l’appeler depuis la page enfant, via la page parent (!!)
await window.opener.muon.fs.writeTextFile(
  ".BABEL", "BABELBABELBABEL", "utf8");
```

Par conséquent, il est nécessaire de faire attention lors de son utilisation. En principe, il n’est pas recommandé d’utiliser cette fonction.

- Dans le développement d'applications web générales, il est recommandé de ne pas dépendre des références fournies par `window.opener`, mais plutôt d'utiliser [Stockage local](https://developer.mozilla.org/en/docs/Web/API/Window/localStorage) ou les fonctionnalités [Fonction de routage de pages](https://reactrouter.com/) des frameworks pour la transmission des informations.
- De plus, la gestion des fenêtres, telle que celle des « dialogues modaux », n'est pas appropriée, et la liberté de conception est également inférieure.
  Outre la complexité liée au traitement des données, la gestion de l'historique des URL et l'évitement des transitions de page anormales nécessitent beaucoup d'efforts. Bien qu'il s'agisse d'une solution apparemment simple, en réalité, cela entraîne divers problèmes supplémentaires.
- Si une transition de l'écran modal est nécessaire, il existe une méthode consistant à utiliser [Composants modulaires](https://mui.com/material-ui/react-modal/) de React MUI et à l'implémenter avec [SPA](https://dev.to/seyedahmaddv/how-to-build-a-single-page-application-spa-with-react-285) dans l'ensemble de l'application.
