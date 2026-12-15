# Développement de plugins muon

Le plugin muon est implémentée en C/C++, et peut être utilisée avec le CEF sur Linux, Windows et Android, via une ABI C commune. Pour créer des projets indépendants, diagnostiquer les environnements requis, choisir Make ou CMake, ou gérer la distribution NPM, veuillez consulter [Guide SDK](muon-plugin-sdk.md). Ci-dessous, nous expliquerons les API natifs et les règles d’appel.

## Description

En prenant l'exemple de la version de bureau (CEF), je vais expliquer le processus d'initialisation des plugins et les appels de fonctions.

### Initialiser et connecter le plugin

Selon le fichier `muon.json`, la bibliothèque so/dll qui contient l’extension muon est chargée. Elle est ensuite initialisée de manière à pouvoir être utilisée par l’application muon.

- Le plugin fournit un point d'entrée `muon_init_plugin()`, et l'app muon l'appelle pour que la initialisation puisse avoir lieu. Sur la base des informations reçues, un ensemble de fonctions JavaScript est rendu public par l'app muon.
- À ce moment-là, le plugin muon est chargée dans le processus appelé « processus de navigateur » par CEF. CEF conserve également des processus de rendu distincts pour chaque fenêtre de navigateur. Le « processus de navigateur » est donc un processus de gestion distinct de ceux-ci.
  Par conséquent, le plugin muon ne manipule pas directement chaque processus de rendu.
- Sur la base des métadonnées de l'entrée de la fonction de plug-in fournies par le plug-in, nous mettons en œuvre une « connexion électrique » qui permet à muon de réaliser la communication IPC avec le monde JavaScript.
  muon convertit les appels de fonctions JavaScript en messages de communication interprocessus (IPC) destinés au processus du navigateur. Les échanges sont transparents.
- Enfin, si nécessaire, insérez le code JavaScript personnalisé depuis le plugin.
  Dans la procédure de câblage mentionnée ci-dessus, il existe des restrictions concernant la représentation des arguments et des valeurs retournées. Par conséquent, il est possible d'insérer du code de conversion JavaScript afin que la définition soit plus facile à gérer du point de vue de JavaScript.
  C'est une option, donc si le fonctionnement peut être réalisé uniquement avec les règles de câblage standard, il n'est pas nécessaire d'insérer du code source JavaScript.

### Appeler les fonctions d’un plugin depuis une application muon

Quand le code JavaScript d’une application muon appelle une fonction exposée, le processus de rendu transmet la requête par IPC au processus du navigateur.
L'IPC fonctionne comme une sorte de RPC (appel de fonction à distance), donc du point de vue de JavaScript, il semble simplement qu'une fonction de plug-in est appelée.

Les requêtes transférées au processus de navigateur appellent une fonction spécifique du plugin (implémentée en C ou C++), où votre code natif peut fonctionner.
Cependant, comme les fonctions des plugins doivent toujours retourner `Promise`, les fonctions du code natif doivent également supposer un traitement asynchrone.

Lors de l'implémentation en C/C++, comme il n'existe pas de procédure de continuation standard qui remplace `Promise`, il est nécessaire de définir la signature de la fonction selon les règles suivantes.
Par exemple, supposons que la fonction soit la suivante vue depuis JavaScript (écrit en TypeScript pour la description)

```typescript
// Signature des fonctions fournies par le plugin
function plugin_add(a: number, b: number) : Promise<number> { ... };
```

Le code correspondant en C (C++) est le suivant

```cpp
#include "muon_plugin_api.h"

// Code C++ côté plugin
extern "C" void plugin_add(muon_completion_func comp, int32_t a, int32_t b) {
  const auto result = a + b
  // Au lieu de retourner une valeur, on appelle `comp`
  comp(&result, nullptr);
}
```

`comp` indique une fonction de continuation complétée, et en l’appelant, on reçoit une valeur retournée.
Cette forme peut sembler étrange au premier abord, mais son avantage réside dans le fait que les résultats peuvent être retournés de la même manière, que ce soit lorsque le résultat est retourné rapidement ou lorsque son retour est retardé.

Lorsque le traitement de la fonction dure longtemps, ou lorsque il est nécessaire de le traiter comme un traitement asynchrone, on peut enregistrer `comp` et appeler `comp` à tout moment où le traitement est terminé, afin de notifier la fin du traitement de manière asynchrone.
On peut également considérer que c'est une fonction de callback qui simplement notifie le résultat.

### Outils pour les traitements asynchrones

Ainsi, toutes les fonctions de plug-in sont nativement compatibles avec le traitement asynchrone.
En d'autres termes, toutes les fonctions de plug-in ne doivent pas bloquer le traitement pendant une longue période.
Par exemple, dans la version de bureau, comme les appels aux fonctions plugins utilisent les threads de CEF, bloquer le traitement ici affectera le fonctionnement de CEF.

CEF est une version simplifiée de l’engine qui constitue le noyau de Chromium. En utilisant cette version simplifiée, les utilisateurs finaux peuvent s’attendre à une expérience de navigation similaire à celle offerte par Chromium/Chrome.
Cependant, si les threads sont bloqués dans les fonctions plug-in, cela peut avoir un impact direct sur le fonctionnement des fenêtres de navigateur CEF.

Si un retard se produit à cause des opérations d’entrée/sortie, il sera nécessaire d’utiliser des opérations d’entrée/sortie asynchrones.
Si les calculs dépendant de la CPU se poursuivent pendant une longue période, il est nécessaire de les effectuer en mode offload sur les threads de travail. Une fois que le traitement des calculs est terminé, on appellera `comp`.

Il est également possible de mettre en œuvre tout cela en langage C. Cependant, comme muon utilise [`cardio`](https://github.com/kekyo/cardio/) de manière interne, vous pouvez simplifier considérablement la mise en œuvre de votre projet de plugin en utilisant `cardio`.
`cardio` Avec C++20 et versions ultérieures, on peut utiliser des éléments comme `co_await` et `co_return`. Ainsi, il est possible d’implémenter du code plus lisible, sans avoir besoin d’utiliser des appels de fonction.
Bien sûr, il est également possible d’utiliser d’autres bibliothèques compatibles avec le traitement asynchrone.

L'exemple d'implémentation du plugin muon se trouve dans le répertoire [`core/common-test/plugins/`](../../core/common-test/plugins), veuillez y vous référer.
Ces sont des implémentations destinées aux tests de `muon-core`. Étant des implémentations de petite taille adaptées aux cas de test, il semble que l'implémentation minimale soit facile à comprendre.

### Métadonnées de la signature

Le câblage des fonctions d'extension se fait en utilisant [`tra-ffic`](https://github.com/kekyo/tra-ffic/).
L'actuel `tra-ffic` ne peut gérer que des définitions de type limitées (principalement les types primitifs, les types de chaînes de caractères, les types fonctionnels, ainsi que les types enfermés dans les signatures fonctionnelles).
Ces informations ne sont pas fournies en tant que « informations de runtime » ni dans le code natif de C/C++.
Par conséquent, pour que le câblage soit réussi et que l'IPC puisse être mis en œuvre, il est nécessaire que les développeurs fournissent ces informations métadonnées depuis la partie plug-in.

Voici un exemple de la définition des métadonnées pour `plugin_add()` de la section précédente

```cpp
// Définition de l'int32_t (int32_t)
static const muon_type_descriptor type_i32 = {
  MUON_TYPE_I32,
  nullptr,
};

// Définition du groupe d’arguments
static const muon_type_descriptor plugin_add_args[] = {
  type_i32,   // Type de l'argument a
  type_i32,   // Type de l'argument b
};

// Définition du groupe de fonctions publiques
static const muon_plugin_function_metadata plugin_function = {
  "plugin_add",  // Nom de la fonction
  reinterpret_cast<muon_native_function>(&plugin_add),  // Point d'entrée de fonction
  {2, plugin_add_args, &type_i32},  // Définition de signature de fonction (nombre d’arguments, définitions des arguments, type de valeur retournée)
  nullptr
};
```

Ainsi, il est nécessaire de définir, dans le code C/C++, quel type d’arguments et de valeur retournée possèdent les fonctions d’extension.
Ces définitions sont également définies comme une liste de toutes les fonctions dans l'espace de noms, et finalement, elles retournent un élément de la liste `muon_init_plugin()`.

Voici l'implémentation de l'élément `muon_init_plugin()` final

```cpp
// Liste de fonctions dans l'espace de noms des plugins
static const muon_plugin_function_metadata* const plugin_functions_pointers[] = {
  &plugin_function,
  nullptr
};

// Définition de l'espace de noms des plugins
static const muon_plugin_namespace plugin_namespace = {
  "foobar.baz",               // Nom de l'espace de noms
  nullptr,
  plugin_functions_pointers   // Le groupe de fonctions dans cet espace de noms de plugins
};

// Liste des espaces de noms (un plugin peut prendre en charge plusieurs espaces de noms)
static const muon_plugin_namespace* const plugin_namespaces_pointers[] = {
  &plugin_namespaces,
  nullptr,
};

// Définition des métadonnées de plug-in
static const muon_plugin_metadata plugin_metadata = {
  plugin_namespaces_pointers,
};

// Fonction d’initialisation
extern "C" const muon_plugin_metadata* muon_init_plugin(
  const muon_plugin_init_context* context) {

  // Exemple : Il est possible de consulter la valeur de la clé config depuis muon.json
  const auto* value = muon_plugin_get_config_value(context, "foobar.startAt");

  // Rapport des métadonnées
  return &plugin_metadata;
}
```

### Arrêter la surveillance à la fermeture de la page

Si plusieurs pages surveillent les événements avec le même plugin, pour désactiver la surveillance uniquement des pages fermées, il est nécessaire d'avoir un identificateur qui associe l'enregistrement à l'annulation. Si le nombre d’arguments de la fonction publiée dans l'espace nom est spécifié par `MUON_RENDERER_SCOPED_ARGS(n)`, muon transmet l'identificateur source de l'appel.

Par exemple, lors de la publication de `watch()` sans arguments, la signature est `{MUON_RENDERER_SCOPED_ARGS(0), nullptr, &type_void}`. Ici, `type_void` est le descripteur de type de `MUON_TYPE_VOID`. L'implémentation en C++ est déclarée comme `void watch(muon_completion_func complete, const char* owner_token)`. En JavaScript, on l'appelle `await watch()`.

Lors de l'enregistrement, copiez la chaîne de caractères `owner_token` et enregistrez-la avec la surveillance. Les appels depuis la même page utilisent le même identifiant, tandis que les pages réenregistrées utilisent un nouveau identifiant. Utilisez la fonction enregistrée dans `muon_plugin_metadata` de `renderer_context_released` pour désactiver les surveillances correspondant aux identifiants notifiés.
