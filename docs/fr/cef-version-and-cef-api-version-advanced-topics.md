# Versions de CEF et de son API

Dans CEF, il existe une versionisation des API natifs. En général, cette versionisation est accompagnée d’une « fenêtre de version », permettant de maintenir la compatibilité entre différentes versions de CEF.

Voici le schéma conceptuel. La version de muon pour bureau utilise une version fixe de l'API CEF à chaque sortie.
De plus, la gamme de plusieurs versions binaires CEF qui prennent en charge cette version de l'API CEF devient la fenêtre de version

```mermaid
flowchart LR
  subgraph muon_versions["Paquets muon"]
    muon_a["muon A<br/>CEF API 13301"]
    muon_b["muon B<br/>CEF API 13301"]
    muon_c["muon C<br/>CEF API 13600"]
  end

  subgraph cef_versions["Binaires de CEF"]
    cef_133["CEF 133.x<br/>supports API 13301"]
    cef_134["CEF 134.x<br/>supports API 13301"]
    cef_135["CEF 135.x<br/>supports API 13301"]
    cef_136["CEF 136.x<br/>supports API 13600"]
    cef_137["CEF 137.x<br/>supports API 13600"]
  end

  muon_a --> cef_133
  muon_a --> cef_134
  muon_a --> cef_135
  muon_b --> cef_133
  muon_b --> cef_134
  muon_b --> cef_135
  muon_c --> cef_136
  muon_c --> cef_137
```

Les paramètres muon-core et les helpers de démarrage contiennent des informations sur la build de muon-core, ainsi que des informations sur la version de CEF à laquelle le binaire muon fait référence.
Dans les politiques autres que celle mentionnée dans le paragraphe `tested`, on détermine la version de CEF disponible en utilisant le `cefReference` et le fichier de catalogue, ainsi que le `include/cef_api_versions.h` contenu dans les archives candidates.
Les informations sur le CEF chargé pendant l'exécution peuvent être consultées à `cefRuntime` dans `muon.environments.getRuntimeInfo()`.

- Remarque : Bien que la version de l’API CEF soit conçue pour assurer la compatibilité avec l’ABI, il est possible que la compatibilité du comportement des fonctionnalités CEF ne soit pas toujours maintenue.
  En d'autres termes, même si le hash API correspond, il peut y avoir des différences dans la fonctionnalité de navigateur de CEF.
  Pour plus d’informations sur la versionisation de CEF API, veuillez consulter le document officiel de CEF, disponible à l’adresse [API Versioning](https://chromiumembedded.github.io/cef/api_versioning.html).

`compat-latest` et `same-major-latest` vérifient l’compatibilité avec ABI, mais ne garantissent pas les différences de comportement en tant que fonctionnalités de navigateur de Chromium/CEF. Veuillez vérifier la compatibilité avec le CEF concerné côté application avant de distribuer l’application.
