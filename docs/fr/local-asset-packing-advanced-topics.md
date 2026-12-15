# Empaquetage des ressources locales

Dans la version Android, il est nécessaire de spécifier le répertoire des assets, afin qu’ils soient inclus dans l’APK.
Dans la version de bureau, les assets locaux peuvent être regroupés en un seul `assets.zip`.
Il permet de ne pas disperser les fichiers, de les compresser pour réduire la taille de stockage, et de permettre la vérification des dégâts.
Par défaut, lors de la génération des paquets, les assets locaux sont automatiquement inclus dans le paquet.

Le format de bagage est un fichier zip, et vous pouvez effectuer le rangement à l'aide de n'importe quel outil de compression zip.
La structure du fichier zip doit respecter intégralement la structure du répertoire `assets/`.
En d’autres termes, on dispose les éléments de la manière suivante

```text
assets.zip
├── main/
|   ├── index.html
|   ├── app.js
|   ├── style.css
|   └── images/
|       └── logo.png
└── sub/
    ├── index.html
    └── child.js
```

Par la suite, spécifiez ce fichier dans `asset.sourcePath`

```json
{
  "asset": {
    "sourcePath": "./assets.zip"
  }
}
```

Si `asset.sourcePath` indique un fichier, alors muon est considéré comme un objet local enregistré, et l’accès est effectué en conséquence.

De plus, il est possible de procéder à une vérification complète du fichier de bagages

```json
{
  "asset": {
    "sourcePath": "./assets.zip",
    "signature": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "salt": "0d48cab58f2a45efa1f883c1f0c6f88c"
  }
}
```

- Le paramètre facultatif `asset.signature` fixe l’empreinte SHA-256 de l’archive ZIP. Il accepte uniquement une chaîne de 64 chiffres hexadécimaux.
  Si vous définissez cette valeur, indiquez aussi `asset.salt` sous forme d’octets représentés par un nombre pair de chiffres hexadécimaux.
  muon fait suivre les octets du ZIP de ceux obtenus en décodant la chaîne hexadécimale `asset.salt`, puis calcule `SHA-256(zip bytes || decoded salt bytes)` et compare le résultat à la valeur fournie.
- `muon build` Ou si `muon pack` génère un archive d’assets, alors `salt` et `signature` sont également générés automatiquement et insérés dans la configuration finale.
  Si vous utilisez directement les fichiers zip déjà compressés, vous pouvez spécifier ces valeurs manuellement. Cependant, il est recommandé d’utiliser la CLI muon.
- Le digest avec l'ajout du `salt` publié est une vérification de cohérence pour détecter des dommages aux assets.
  Un attaquant capable de substituer à la fois les ressources et les valeurs de configuration peut également récalcule le digest. Par conséquent, la véracité du contenu, ainsi que la capacité de résister à toute manipulation par de tels attaquants, ne sont pas garanties.
  Lorsque ces éléments sont nécessaires, il est nécessaire de les assurer en dehors de muon, par des systèmes de paquet, des codes de distribution fiables, etc.

Si cette vérification échoue dans les conditions où `asset.signature` et `asset.salt` sont spécifiés, l’application muon ne peut pas être lancée.
