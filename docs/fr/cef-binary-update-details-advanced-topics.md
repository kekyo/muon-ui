# Détails de la mise à jour des binaires de CEF

Ces informations fournissent des détails sur les processus de préparation du CEF et du Node.js. Elles sont présentées afin de permettre une analyse en cas de problèmes.
Veuillez noter que `muon-launcher.ini` n'est pas conçu pour être configuré manuellement.

## Politique de sélection de la version de CEF

Dans la section `versionPolicy` de `[cef]` de `muon-launcher.ini`, les valeurs suivantes sont spécifiées

| Valeur | Comportement |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `tested` | Utilisez les artefacts CEF incorporés vérifiés lors de la compilation de muon-core. C'est la valeur par défaut. |
| `same-major-latest` | On utilise le dernier artefact qui correspond à la hachage de la CEF API, parmi les candidats stables/minimaux de la version CEF major identiques à `cefReference.version`. Si aucun n’est trouvé, on utilise `tested`. |
| `compat-latest` | Pour l'ensemble des candidats stable/minimal, nous utilisons le dernier artefact dont le hash de CEF API correspond. Si aucun n'est trouvé, c'est `tested`. |
| `exact` | Utilisez la version CEF spécifiée dans `exactVersion`. Une concordance de hachage API CEF avec celle de `tested` est obligatoire. |

Ces politiques et `exactVersion` sont spécifiques à CEF, et n'affectent pas le choix de la version de Node.js.

Si vous souhaitez intégrer `muon.json` dans le fichier exécutable en utilisant `muon embed-config`, pour que `launcher.defaultVersionPolicy` soit également activé lors de l'exécution de `muon-launcher`, veuillez spécifier non seulement `muon-core`, mais aussi le fichier exécutable `muon-launcher` qui sera finalement lancé.

```bash
muon embed-config \
  --runtime-path ./dist/runtime/linux-amd64 \
  --launcher-path ./myapp \
  --config ./muon.json
```

## Catalogue, choix de la version et cache

Le catalogue CEF est stocké directement sous le cache muon, avec `cef-catalog.json` comme indice de la version officielle de Node.js, et `node-catalog.json`.
`[runtime]` et `catalogRefreshIntervalSeconds` sont les intervalles d'actualisation automatique des catalogues qui s'appliquent à chaque démarrage.
La valeur fixe est de 7 jours (`604800`). Si `0` est spécifié, une mise à jour automatique en fonction de l'intervalle n'est pas effectuée.
Même en cas d'échec de la mise à jour, si le catalogue existant est disponible, il sera utilisé comme alternative.

Dans CEF, les artefacts sont sélectionnés à partir du catalogue officiel de CEF, conformément aux politiques en vigueur.
Lors de l’utilisation des services Node.js, il est nécessaire de choisir les versions officielles adaptées aux plateformes concernées, afin que celles-ci répondent à toutes les exigences liées aux paramètres `engines.node` et muon de chaque service. [Liste des versions officielles de Node.js](https://nodejs.org/dist/index.json)
Sans spécifier `engines.node` pour aucun service, nous utiliserons la dernière version LTS qui répond aux conditions. Si aucune version LTS correspondante n'est disponible, les préparatifs échoueront.
Même si l’un des services spécifie `engines.node`, nous donnons la priorité à la version LTS la plus récente qui répond aux conditions. Si aucune version LTS correspondante n’existe, nous choisissons la version la plus récente parmi toutes les versions qui répondent aux conditions.

La répartition dans le trésor est la suivante

```text
<cache>/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── <CEF archive>
    └── node
        └── <version>
            └── <Node.js archive>
```

CEF Archive vérifie les valeurs SHA1 et la taille fournies par les catalogues externes CEF.
L'arborescence de Node.js sélectionne une seule valeur correspondant au nom de fichier concerné à partir de la `SHASUMS256.txt` officielle de chaque version, puis la valide avec SHA-256.
On utilise également SHA-256 pour la vérification de l’intégrité des fichiers assets générés par le plugin muon, ainsi que pour la vérification de l’état de préparation du launcher.

Lorsque CEF et Node.js sont nécessaires à la fois, la préparation des catalogues et des archives applicables à chacun se fait en parallèle.
Les tâches parallèles appellent la fonction de rappel de progression à tour de rôle.
Lorsque l'utilisation de la mise en série n'est pas possible, il n'y a pas de traitement parallèle ; les éléments sont préparés dans l'ordre.

Dans les tests et les opérations de mirroring, on peut superposer l'URL du fichier de catalogue via la variable d'environnement `MUON_CEF_CATALOG_URL`. L'URL de l'artefact est résolu sur la même répertoire que l'URL du catalogue.
Dans Node.js, vous pouvez remplacer la valeur par défaut de `MUON_NODE_DIST_URL` par `https://nodejs.org/dist`. L'archive est résolu en se basant sur cette URL pour les fichiers `index.json` et `SHASUMS256.txt` de chaque version.

## État du lanceur et demandes de mise à jour

`muon-launcher.ini` se divise en les 4 sections suivantes

```ini
[runtime]
catalogRefreshIntervalSeconds=604800

[cef]
versionPolicy=tested
lastCatalogUpdateUnix=0

[node]
lastCatalogUpdateUnix=0

[update]
requested=false
requestedAtUnix=0
```

Les `lastCatalogUpdateUnix` de `[cef]` et `[node]` ne sont mis à jour que lorsque les catégories correspondantes sont effectivement remplacées.
Lorsque l'on appelle la fonctionnalité `triggerUpdate()` du launcher, l'élément `requested=true` est enregistré dans la ressource partagée `[update]`. La prochaine fois que le système se lance avec le `muon-launcher`, une mise à jour du catalogue concerné sera effectuée.
Le catalogue Node.js n'est pas applicable aux applications qui n'ont pas besoin de la runtime Node.js.
Les exigences d'actualisation retournent à `requested=false` uniquement si tous les catalogues concernés peuvent être mis à jour lors de l'exécution.
Le retour aux catalogues existants ne peut être considéré comme une mise à jour réussie, par conséquent, les exigences restent valables.

## Transaction de publication de l’environnement d’exécution

Pour les préparations lors de l'exécution, place le distribution source dist et CEF dans le répertoire runtime. Si Node.js est nécessaire, place uniquement `runtimes/node/LICENSE` et `runtimes/node/bin/node` (et `node.exe` sur Windows) depuis l'archive officielle.
Je ne configurerai pas les fichiers de npm, Corepack et d’autres fichiers présents dans les archives de Node.js.
Lors de la construction de `muon-core`, on utilise le même CEF preparer pour déployer le arbre CEF nécessaire à la construction dans `core/cef/.cef/`.

Le runtime prêt contient `.muon-runtime-ready.json`, et conserve les empreintes SHA-256 correspondant aux distributions muon, CEF et archive Node.js.
Pour les composants qui ne nécessitent pas Node.js, comme le Node.js fingerprint, on utilise un sentinel de 64 chiffres `0`. Pour la préparation in-place des distributions portables, on utilise le même sentinel pour le fingerprint de la distribution muon.
Le runtime dont les empreintes digitales sont identiques sera réutilisé.

Lors de la mise à jour du contenu runtime dans une phase de staging normale, il est nécessaire de copier tous les fichiers muon, CEF, Node.js, `muon-launcher.ini` et le marqueur de prêt dans un répertoire temporaire. Une fois que cette alternative est prête, elle est publiée en tant que répertoire runtime. Si le fingerprint correspond, l'ancien runtime est réutilisé, et l'état de l' launcher est simplement remplacé de manière atomique.
Pour la préparation des distributions portables, avant les modifications, les marqueurs ready existants doivent être désactivés. Une fois que la configuration de CEF et Node.js ainsi que l’état du launcher ont été sauvegardés, un nouveau marqueur peut être utilisé.
Par conséquent, le runtime en cours de préparation et l'état seul ne sont pas traités comme « ready ».
