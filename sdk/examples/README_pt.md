# Exemplos independentes de plugins e aplicativos

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · Português · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

Você pode copiar este diretório para fora do repositório do muon-ui. Em `application`, execute `npm install` e verifique os pré-requisitos com `npx muon-plugin doctor --target linux-amd64`. Para testar o SDK e o muon-ui antes da publicação, indique os dois arquivos tgz com `npm install -D /path/to/muon-plugin-sdk.tgz /path/to/muon-ui.tgz`.

| Diretório       | O que o exemplo demonstra                                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `local`         | Plugin em C++20 com cardio, exclusivo do aplicativo. Usa Make e pkg-config.                                                                                                   |
| `vendor-plugin` | Plugin em C99 que usa o CMake para incorporar uma biblioteca de outro diretório.                                                                                              |
| `vendor-source` | Pequena biblioteca independente em C que simula uma dependência externa. Não depende do muon nem do SDK.                                                                      |
| `application`   | Aplicativo Vite que usa os dois plugins como código-fonte local e chama ambos quando você clica em um botão.                                                                  |
| `npm-package`   | Arquivo package.json para distribuir os binários de `local` pelo npm.                                                                                                         |
| `services`      | Serviços de eco em C99, de eco, eventos e chamadas a plugins nativos com QuickJS, de leitura e gravação de arquivos com Node.js, além das declarações de tipos do TypeScript. |

Use os exemplos de serviços com o [guia de serviços](https://github.com/kekyo/muon-ui/blob/main/docs/pt/services.md). Copie `native-echo.c` sobre o arquivo `service.c` gerado por `init --kind service --language c` e indique o arquivo TypeScript em `entry` do serviço. Para usar `quickjs-native.ts`, você precisa do binário do plugin criado com o comando padrão `init --name counter` e da permissão para chamar `muon.counter.increment`.

`node-files.ts` é um serviço Node.js para CEF. Copie-o junto com `node-greeting.txt` para um projeto de serviço que contenha `package.json` e configure `runtime: "node"`, `project` e `entry`. O serviço usa o conteúdo do recurso na resposta de `greet` e, durante o encerramento assíncrono, salva o último nome em sua área de dados privada.

Em `application`, execute `npm run dev` para iniciar o aplicativo em desenvolvimento. Para compilar, use `npm run build` no caso do Linux, `npx muon build --target windows-amd64` para Windows ou `npx muon build --target android` para Android. Prepare também o ambiente de desenvolvimento de cada plataforma.

Se usar uma biblioteca de terceiros ou um submódulo real, ajuste `VENDOR_SOURCE_DIR` em `vendor-plugin/muon-plugin.build.json` e o alvo de vinculação do CMake de acordo com o projeto externo. Mantenha o código externo intacto e coloque o código de integração em `vendor-plugin`. Grave os arquivos gerados no diretório indicado pelo SDK.

Para testar a distribuição pelo npm, execute os comandos a seguir em `application`. Repita a compilação para cada plataforma de destino antes de criar o pacote.

```bash
npx muon-plugin build ../local/muon-plugin.build.json --target linux-amd64 --out ../npm-package
npx muon-plugin verify ../npm-package/muon-plugin.json --target linux-amd64
cd ../npm-package
npm pack
```

Instale o arquivo tgz no aplicativo com `npm install` e mude a referência de counter para `"native": { "package": "muon-example-counter" }` para usar o pacote npm pré-compilado. Você pode empacotar `vendor_counter` da mesma maneira. Se todos os plugins vierem de pacotes pré-compilados, poderá remover o SDK das dependências de desenvolvimento.

Consulte o [guia](https://github.com/kekyo/muon-ui/blob/main/docs/pt/muon-plugin-sdk.md) para saber como distribuir dependências .so/.dll e tipos públicos, definir permissões de acesso e personalizar a compilação.
