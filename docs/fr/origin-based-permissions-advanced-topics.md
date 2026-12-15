# Autorisations d’accès par origine

Pour autoriser l'accès aux services en ligne depuis la version de bureau, il peut être nécessaire de spécifier plusieurs patterns d’URL dans `network.allow`.

Par exemple, si `https://auth.example.com/**` représente la page de connexion d'un fournisseur de services de certification, et que cette page est autorisée en y ajoutant `network.allow`, alors si la page de connexion du fournisseur de services de certification fait référence à des éléments provenant d'une source différente de cette URL, l'accès échouera si ces URL ne sont pas également ajoutés à la liste. Cependant, il n'est pas facile de déterminer cela dans le contenu externe.

Pour résoudre ce problème, vous pouvez utiliser une liste `network.authorizedOrigin` qui indique si le serveur d’origine spécifié est fiable.
Seuls lorsque le serveur spécifié ici est traité comme l’origine, les URL qui ne sont pas indiqués dans `network.allow` peuvent également être accessibles.

Voici un exemple spécifié

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ],
    // Lorsque ce serveur est le serveur originel, l'accès aux sites externes est autorisé
    "authorizedOrigin": [
      { "scheme": "https", "domain": "accounts.google.com" },
      { "scheme": "https", "domain": "login.live.com" },
    ]
  }
}
```

- Il s'agit d'une forme de transfert de pouvoirs. Veuillez noter que les serveurs qui sont ajoutés à cette liste doivent être considérés comme des partenaires en qui on a entièrement confiance.
  Par exemple, si les ressources de l’autre serveur que le serveur externe spécifié par `authorizedOrigin` se réfère à, sont piratées par une tierce partie malveillante, cela pourrait avoir des conséquences néfastes.
- Il est également important que le filtre effectué par `plugin.pages` et `plugin.mode` soit correctement spécifié.
  Même si une page d’origine est autorisée ici, cela ne signifie pas pour autant que l’accès au réseau est possible.
  Si filtré par `plugin.pages`, il devient impossible d'accéder au bridge de plug-in muon.
  De plus, comme `plugin.mode` est égal à `"validate"`, même pour les pages autorisées, il est impossible d'appeler les fonctions de plug-in sans la capacité import générée par le bandler.
  Par défaut, `plugin.pages` ne fait référence qu'aux assets locaux (`asset://main/**`), donc le bridge de plug-in muon ne s'expose pas aux pages fournies par le serveur externe.
