# Empacotamento de recursos locais

Na versão para Android, é necessário especificar o diretório onde estão os assets, e esses assets devem ser incluídos no APK.
Na versão de desktop, os ativos locais são agrupados em um único `assets.zip`.
Isso permite que os arquivos não fiquem espalhados por toda parte. Além disso, os arquivos podem ser comprimidos, reduzindo assim o tamanho do armazenamento necessário. Isso também permite a verificação de eventuais danos aos arquivos.
Por padrão, ao gerar o pacote, os ativos locais são automaticamente incluídos no pacote.

O formato de armazenamento dos pertences é um arquivo zip. É possível realizar o armazenamento dos pertences utilizando qualquer ferramenta de compactação de arquivos zip.
A estrutura do arquivo em formato ZIP deve seguir exatamente a estrutura do diretório `assets/`.
Em outras palavras, a disposição será a seguinte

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

Depois disso, o arquivo é especificado como `asset.sourcePath`.

```json
{
  "asset": {
    "sourcePath": "./assets.zip"
  }
}
```

Se o `asset.sourcePath` representa um arquivo, então o muon será considerado como um ativo local que está compactado, e acesso será feito a esse ativo local.

Além disso, é possível realizar uma verificação completa do arquivo de bagagens.

```json
{
  "asset": {
    "sourcePath": "./assets.zip",
    "signature": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "salt": "0d48cab58f2a45efa1f883c1f0c6f88c"
  }
}
```

- A opção `asset.signature` permite fixar o resumo SHA-256 do arquivo ZIP. Aceita apenas uma string de 64 dígitos hexadecimais.
  Ao definir esse valor, forneça também `asset.salt` como uma sequência de bytes em hexadecimal com um número par de dígitos.
  O muon concatena os bytes do ZIP e os bytes decodificados da cadeia hexadecimal `asset.salt`, nessa ordem. Em seguida, calcula `SHA-256(zip bytes || decoded salt bytes)` e compara o resultado com o valor informado.
- Se `muon build` ou `muon pack` gerarem um arquivo de assets, então `salt` e `signature` também serão gerados automaticamente e inseridos na configuração final.
  Se você deseja usar os arquivos zip já compactados, é possível especificar esses valores manualmente. No entanto, recomenda-se o uso do comando CLI muon.
- O digesto, ao qual foi adicionado o `salt` publicado, serve como uma verificação de consistência, com o objetivo de detectar eventuais danos nos recursos.
  Um invasor que consegue substituir tanto os ativos quanto os valores de configuração pode também recalcular o digest. Portanto, a autenticidade do conteúdo, bem como a capacidade de resistir a tais invasores, não são garantidas.
  Se precisar dessas garantias, forneça-as fora do muon por meio de um gerenciador de pacotes, assinatura de código ou um canal confiável de distribuição.

Se as condições especificadas por `asset.signature` e `asset.salt` não forem atendidas, então a aplicação muon não poderá ser iniciada.
