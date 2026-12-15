# Versões do CEF e da API do CEF

No CEF, existe uma sistemática de versões para as APIs nativas. Geralmente, essa versão é indicada por uma “janela de versão”. Dessa forma, a compatibilidade entre as diferentes versões do CEF é mantida.

A seguir, está o diagrama conceitual. A versão desktop do muon utiliza, a cada lançamento, a mesma versão fixa do API CEF.
E, o intervalo de vários binários CEF que suportam essa versão do CEF API, constitui a janela de versões.

```mermaid
flowchart LR
  subgraph muon_versions["Pacotes do muon"]
    muon_a["muon A<br/>CEF API 13301"]
    muon_b["muon B<br/>CEF API 13301"]
    muon_c["muon C<br/>CEF API 13600"]
  end

  subgraph cef_versions["Binários do CEF"]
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

No muon-core e no assistente de inicialização, estão incluídas informações sobre a versão do muon-core, bem como informações sobre a versão do CEF que o binário muon utiliza.
Nas políticas que não se referem a `tested`, o valor `cefReference` e o arquivo de catálogo, além do `include/cef_api_versions.h` contido nos arquivos de arquivamento, são utilizados para determinar a versão do CEF que está disponível para uso.
As informações sobre o CEF que foram carregadas durante a execução podem ser verificadas em `cefRuntime` de `muon.environments.getRuntimeInfo()`.

- Nota: A versão do CEF API visa garantir a compatibilidade com o ABI. No entanto, não é possível garantir que o comportamento das funções do CEF seja mantido da mesma forma.
  Ou seja, mesmo que o hash da API seja compatível, ainda pode haver diferenças na funcionalidade do navegador CEF.
  Para mais informações sobre a versãoamento do CEF API, por favor, consulte o documento oficial do CEF, disponível em [API Versioning](https://chromiumembedded.github.io/cef/api_versioning.html).

`compat-latest` e `same-major-latest` verificam a compatibilidade com o ABI. No entanto, não garantem que os comportamentos do navegador Chromium/CEF sejam os mesmos em todos os casos. É necessário realizar a verificação do CEF no lado da aplicação antes de distribuir o software.
