# Permissões dos recursos locais

Na versão de desktop, o esquema de URL `asset://` é tratado como um origem confiável, da mesma forma que o `https://`, desde que não haja um certificado disponível.
Isso pode afetar os mecanismos CORS e CSRF. Portanto, é necessário levar isso em consideração quando se realiza um design rigoroso.

Aliás, os ativos locais precisam ser armazenados em algum subdiretório específico.
Por padrão, os recursos são armazenados dentro da subdiretoria `main/`, como mostrado em `assets/main/`.

O nome `main` corresponde, como no caso de `asset://main/`, à parte do nome do domínio da URL. Quando os diretórios são divididos, como no caso de `assets/sub/`, é possível que cada um deles funcione como um origem diferente.
Na versão desktop, o nome `main` não tem nenhum significado especial. Na versão para Android, os recursos estão limitados a um único origem, que é `https://main.asset.muon.invalid`.

Essa função, juntamente com os mecanismos de controle de CORS e CSRF mencionados anteriormente, bem como os parâmetros `plugin.pages` e `browser.allowUnsafeJavaScriptParentAccess`, permite que as permissões de acesso às páginas no muon sejam ajustadas de forma mais detalhada. A seguir, estão as definições padrão

```json
{
  "plugin": {
    // Por padrão, é utilizado no modo validate
    "mode": "validate",
    // A função do plugin muon só pode ser utilizada na página com o número `asset://main/`
    // Por exemplo, na página `asset://sub/`, não é possível acessar o plug-in muon
    "pages": ["asset://main/**"]
  }
}
```
