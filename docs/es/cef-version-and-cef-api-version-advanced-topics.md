# Versiones de CEF y de su API

En CEF, existe una forma de versiónar las API nativas. Por lo general, esta versiónación se realiza a través de una “ventana de versión”. De esta manera, se mantiene la compatibilidad entre las diferentes versiones de CEF.

A continuación se muestra un diagrama conceptual. La versión de muon para escritorio utiliza, en cada lanzamiento, una versión fija de la API CEF.
Y, el rango de varios binarios CEF que soportan esa versión del API CEF, se convierte en una ventana de versión.

```mermaid
flowchart LR
  subgraph muon_versions["Paquetes de muon"]
    muon_a["muon A<br/>CEF API 13301"]
    muon_b["muon B<br/>CEF API 13301"]
    muon_c["muon C<br/>CEF API 13600"]
  end

  subgraph cef_versions["Binarios de CEF"]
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

En muon-core y en los ayudantes de inicio, se incluyen información sobre la versión de muon-core, así como información sobre la versión de CEF a la que se refiere el archivo binario muon.
En las políticas que no son las mencionadas en `tested`, se determina la versión disponible de CEF, basándose en el `cefReference` y en el archivo de catálogo. Además, se toma en consideración el `include/cef_api_versions.h` que se encuentra dentro del archivo de archivadores.
La información sobre el CEF que se carga durante la ejecución puede consultarse en `cefRuntime` de `muon.environments.getRuntimeInfo()`.

- Nota: La versión de la API CEF tiene como objetivo garantizar la compatibilidad con el ABI. Sin embargo, no se puede asegurar que el comportamiento de las funciones de CEF se mantenga igual.
  En otras palabras, incluso si el hash de la API es el mismo, es posible que existan diferencias en la funcionalidad del navegador CEF.
  Para obtener información detallada sobre la versiónación de CEF API, por favor consulte el documento oficial de CEF, disponible en [API Versioning](https://chromiumembedded.github.io/cef/api_versioning.html).

`compat-latest` y `same-major-latest` se aseguran de que el software sea compatible con ABI. Sin embargo, no se garantiza que los comportamientos del navegador Chromium/CEF sean los mismos en todos los casos. Por lo tanto, se recomienda que las aplicaciones se sometan a pruebas adecuadas en relación con el CEF antes de su distribución.
