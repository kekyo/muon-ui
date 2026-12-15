# muon-plugin-sdk

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · Português · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

Este SDK permite desenvolver plugins e serviços nativos em C/C++ para o muon-ui no Linux e no Windows com CEF e também no Android. Ele oferece ainda uma API TypeScript para serviços QuickJS. Você pode usar os cabeçalhos públicos e as bibliotecas de vinculação de cada plataforma sem baixar o código-fonte ou o ambiente de compilação do muon-ui.

Gere um modelo de serviço com `npx muon-plugin init native/worker --kind service --name worker`. Para definir um serviço em TypeScript, use `defineService()` de `muon-plugin-sdk/services`. O [guia de serviços](https://github.com/kekyo/muon-ui/blob/main/docs/pt/services.md) explica como obter e liberar referências, configurar a inicialização automática, comunicar-se com a interface e chamar código nativo a partir do QuickJS.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

Por padrão, o SDK usa C++20 com cardio, Make e pkg-config. Selecione `--language c` para usar C99 ou `--build-system cmake` para gerar um modelo personalizado do CMake. Sistemas de compilação existentes também podem usar o ambiente e o formato de saída do SDK.

O comando `doctor` verifica as ferramentas, o NDK, as bibliotecas da plataforma de destino e os arquivos do SDK. Ele lista os itens ausentes e explica como instalá-los. Aplicativos que usam plugins pré-compilados dispensam o SDK de desenvolvimento e o compilador nativo.

Consulte o [guia de desenvolvimento, instalação e distribuição pelo npm](https://github.com/kekyo/muon-ui/blob/main/docs/pt/muon-plugin-sdk.md) e os [exemplos independentes](examples/README_pt.md). Use a mesma versão do SDK e do muon-ui. As plataformas compatíveis são Linux (amd64, armhf, arm64), Windows (i686, amd64) e Android (arm64-v8a, x86_64).
