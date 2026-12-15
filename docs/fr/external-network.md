# Accès aux réseaux externes

Dans la version de bureau (Linux・Windows), les destinations de communication des pages web sont limitées par la liste blanche suivante.
Dans la version Android, les autorisations Android et les paramètres de sécurité réseau sont appliqués à la communication via WebView. [Limites sur Android](./limitation.md#backend-android-webview)

En ajoutant la liste des autorisations comme suit à `muon.json`, il est possible d’accéder aux réseaux externes

```json
{
  "network": {
    "allow": [
      "asset://main/**"
    ]
  },
}
```

En ajoutant une liste d’URL à `network.allow`, l'accès à ces URL devient possible.
La valeur par défaut lors de l'omission est `["asset://**", "data:image/**"]`, qui permet l'accès à tous les assets locaux et aux données d'images intégrées.
Si `network.allow` est spécifié, cela se traduira par une substitution plutôt qu'une ajout à la liste par défaut.

Par exemple, si vous créez intentionnellement une liste vide (`network.allow: []`), toutes les accès réseau contenant des assets locaux seront désactivés, et rien ne sera affiché.
Cependant, si l’on essaie de le mettre en l’air, même en démarrant le serveur Vite et le muon avec `npm run dev`, l’affichage se fera correctement, n’est-ce pas ?
Cela se produit parce que, lorsque `npm run dev` est effectué, le URL du serveur Vite est ajouté temporairement à cette liste `network.allow`.
Si vous exécutez la construction sans créer une liste vide, un application muon invalide sera générée. Veuillez faire attention.

- Remarque : Les URL de données intégrées comme `data:...` sont également concernés par `network.allow`.
  Seuls les données d'images correspondant à `data:image/**` sont autorisées avec les valeurs définies. Si des images intégrées sont nécessaires même après avoir définie explicitement `network.allow`, veuillez inclure ce modèle dans la liste des paramètres.

Si la page que vous implémentez fait référence à des serveurs externes, par exemple si elle ne fait référence qu'à des données d'images avec le tag `<img>` à un serveur externe `https://img.example.com/images/...`

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ]
  },
}
```

Comme indiqué, nous ajoutons une URL valide. De cette manière, nous pouvons faire référence uniquement aux assets locaux et aux serveurs externes.

- Non seulement les images, mais toutes les accès réseau (accès aux fichiers CSS, accès utilisant les balises `iframe` ou `fetch` API, WebSocket, etc.) sont pris en charge. Il est donc nécessaire d’ajouter tous les URL nécessaires.
- Cette URL permet d'utiliser un format de mot de passe pseudo. `*` ne dépasse pas les séparateurs `:`, `/`, `?`, `#`, mais `**` correspond à tous les caractères suivants.

## Accès au réseau local

Chromium demande l'autorisation Local Network Access pour les requêtes vers le loopback ou le réseau local.
Après avoir ajouté l'URL de destination pour `network.allow`, veuillez spécifier l'origine de la demande comme `network.localAccess`.

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "http://localhost:5171/**"
    ],
    "localAccess": {
      "loopbackOrigins": [
        { "scheme": "asset", "domain": "main" }
      ],
      "localNetworkOrigins": []
    }
  }
}
```

`loopbackOrigins` s'adresse à localhost ou à l'adresse loopback, `localNetworkOrigins` s'adresse aux hôtes situés sur le réseau LAN.
Ces deux options permettent de spécifier l’original sur la page de manière complète. Il est impossible d’utiliser des cartes sauvées.
Les demandes de droits non spécifiées sont explicitement rejetées.

`network.localAccess.allowInsecureLocalhost` est une configuration indépendante de ces autorisations et de `network.allow`.
Seule la manière de gérer les certificats HTTPS invalides de localhost sera modifiée.
