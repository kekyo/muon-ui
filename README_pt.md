# muon

Um framework multiplataforma para criar aplicativos nativos com tecnologias da Web.

![muon](./images/muon-120.png)

[![Project Status: WIP – Initial development is in progress, but there has not yet been a stable, usable release suitable for the public.](https://www.repostatus.org/badges/latest/wip.svg)](https://www.repostatus.org/#wip)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/muon-ui.svg)](https://www.npmjs.com/package/muon-ui)

---

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · Português · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

> Esta tradução automática do [original em japonês](./README_ja.md) pode conter erros. Agradecemos as correções por meio de pull requests.

## O que é o muon?

Já quis modernizar um aplicativo nativo cuja interface gráfica ficou desatualizada?
Substituir um aplicativo é uma tarefa complexa que sempre nos deu trabalho.

Os motivos são tão variados que não existe uma solução mágica para todos os casos.
Mesmo assim, todos queremos modernizar nossos aplicativos com o menor custo possível.

O muon (/ˈmjuːɒn/) é um framework multiplataforma para aplicativos com interface gráfica. Usa CEF (Chromium Embedded Framework) no Linux e no Windows e WebView no Android.
Você provavelmente já ouviu falar de projetos semelhantes, como o [Electron](https://www.electronjs.org/).

Em linhas gerais, o muon pertence à mesma categoria.
Ele permite desenvolver um aplicativo gráfico que roda localmente como se fosse um aplicativo da Web.

Assim, você pode criar aplicativos nativos com alguns dos frameworks de interface mais maduros e usados na Web, como React e Vue.

![vscode](./images/vscode.png)

O que diferencia o muon dos outros frameworks?

O muon é especializado no desenvolvimento de aplicativos gráficos locais.
No desktop, uma lista de permissões limita o acesso a recursos externos da Web.

Talvez pareça um desperdício usar o CEF sem poder visitar livremente os sites do mundo todo.
Para nós, é justamente essa liberdade de acesso que torna as soluções existentes tão complexas e difíceis de usar.

> No Android, as conexões externas do WebView seguem as permissões do Android e a configuração de segurança de rede do aplicativo. [Limitações no Android](./docs/pt/limitation.md#backend-do-android-webview)

O muon também oferece um sistema de plugins totalmente assíncrono para interagir com bibliotecas nativas.
Apenas as funções habilitadas na configuração ficam disponíveis. Os recursos que você não usa permanecem desativados.

WebGL, WebGPU, WebAssembly, Web Workers e armazenamento local funcionam como esperado no CEF e no WebView.
No desktop, você pode abrir o DevTools. Com o CDP (Chrome DevTools Protocol), também é possível depurar o aplicativo no VS Code ou controlá-lo com o Playwright.
Para acessar o DevTools remotamente pelo Chromium ou pelo Chrome, abra `chrome://inspect/`.

Essa abordagem elimina um dos principais obstáculos à migração de aplicativos nativos de GTK, Qt ou Windows para a Web. Você pode aproveitar o ecossistema da Web para criar aplicativos locais com interfaces gráficas modernas.

Também reduzimos o número de etapas para criar seu primeiro aplicativo com o muon.
Na configuração mínima para desktop, basta instalar um pacote npm e acrescentar uma linha ao arquivo de configuração.

Você pode distribuir o aplicativo para Linux, Windows e Android.

![android](./images/get-started-android.png)

> A compilação para Android ainda é experimental. Estamos trabalhando para concluí-la.

Para Linux, você pode gerar um pacote deb, uma AppImage ou um arquivo tar. Para Windows, pode criar um instalador com o Nullsoft Scriptable Install System (NSIS) ou um arquivo ZIP.

### Recursos

- No desktop, você pode restringir o acesso a recursos externos da Web com uma lista de permissões.
- O pacote npm permite transformar seu projeto Web em um aplicativo gráfico nativo sem configurações ou alterações complexas.
- A renderização usa o CEF no Linux e no Windows e o WebView no Android.
- O plugin do Vite permite usar a substituição de módulos a quente (HMR) no desktop para atualizar a prévia em tempo real durante o desenvolvimento.
- Você pode gerar pacotes para Linux (deb, AppImage) e Windows (NSIS), além de versões portáteis.
- Também é possível compilar aplicativos para Android em caráter experimental.
- No desktop, você pode abrir o DevTools e depurar remotamente via CDP.
- O sistema de plugins permite restringir as funções disponíveis por meio de uma lista de permissões.
- Use um SDK independente para desenvolver plugins em C/C++, distribuí-los como pacotes npm pré-compilados e usá-los nos seus projetos.
- Os plugins integrados permitem acessar arquivos locais. No desktop, você também pode abrir caixas de seleção de arquivos, iniciar processos filhos, mover e redimensionar janelas.

### Requisitos

- Arquiteturas compatíveis
  - Linux: amd64, armhf, arm64
  - Windows: i686, amd64
  - Android: arm64-v8a, x86_64
- Ambiente de compilação
  - Node.js 20 ou superior
  - Vite 5 ou superior

---

## Início rápido com o muon

As instruções desta seção se aplicam ao Linux e ao Windows.
Para preparar o SDK e o JDK, configurar o Vite, gerar e assinar um APK, consulte [Compilar e distribuir aplicativos Android](./docs/pt/android.md).

Vamos criar nosso primeiro aplicativo com o muon.
Crie o projeto “my-muon-app” como de costume, a partir de um [modelo do Vite](https://vite.dev/guide/).

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

Neste exemplo, usamos React com TypeScript. Você pode escolher outro modelo, desde que habilite o TypeScript.
Instale as dependências e inicie o servidor de desenvolvimento.

```bash
cd my-muon-app
npm install
npm run dev
```

Quando o servidor do Vite iniciar, clique no link exibido para abrir a página no navegador.

Instale o muon no projeto.

```bash
npm install -D muon-ui
```

Os binários do CEF ficam fora do pacote npm. O muon os baixa da CDN oficial quando precisa deles.

Para compilar o aplicativo com o muon, adicione o plugin do muon para Vite ao arquivo `vite.config.ts`.

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // Plugin do React
    muon(),   // Adicione o plugin do muon
  ],
})
```

Tudo pronto. Inicie o muon.

```bash
npm run dev
```

Uma janela do muon deve abrir com a página do modelo do Vite.

![Get started](./images/get-started.png)

Se você clicar em um botão como “Explore Vite”, verá uma nova janela com uma página um tanto decepcionante.

![Forbidden](./images/forbidden.png)

Isso mostra que o filtro de acesso à rede do muon está funcionando. A lista de permissões bloqueia o conteúdo de outros sites.

Pressione `F12` para abrir o muon DevTools.

![muon DevTools](./images/devtools.png)

O CDP (Chrome DevTools Protocol) também está habilitado. Você pode controlar o aplicativo com o Playwright ou depurá-lo no VS Code. Veja mais detalhes no capítulo sobre o DevTools.

Para empacotar o aplicativo muon, execute o comando a seguir.

```bash
npx muon pack
```

Os arquivos de distribuição para Linux e Windows são gerados em `artifacts/`. No Linux, você pode distribuir uma única AppImage por arquitetura de processador. Consulte [muon CLI](./docs/pt/muon-cli-advanced-topics.md#criar-e-executar-uma-appimage) para saber como criar a imagem e quais são os requisitos de execução.

---

## Documentação

Para saber mais sobre o muon, consulte os guias a seguir.

### Guias do usuário

- [Primeiros passos com o muon](./docs/pt/getting-started.md)
- [Compilar e distribuir aplicativos Android](./docs/pt/android.md)
- [Download e atualização do CEF](./docs/pt/cef-download-and-update.md)
- [muon DevTools](./docs/pt/muon-devtools.md)
- [Configuração de recursos locais](./docs/pt/local-assets.md)
- [Uso de plugins do muon](./docs/pt/muon-plugins.md)
- [Serviços em segundo plano](./docs/pt/services.md)
- [Criar um serviço de notas com o QuickJS](./docs/pt/quickjs-service-tutorial.md)
- [Servidores HTTP e WebSocket locais](./docs/pt/local-server.md)
- [Acesso a redes externas](./docs/pt/external-network.md)

### Tópicos avançados

- [muon CLI](./docs/pt/muon-cli-advanced-topics.md)
- [Locais de instalação dos pacotes](./docs/pt/package-install-location-advanced-topics.md)
- [Versões do CEF e da API do CEF](./docs/pt/cef-version-and-cef-api-version-advanced-topics.md)
- [Detalhes da atualização dos binários do CEF](./docs/pt/cef-binary-update-details-advanced-topics.md)
- [Limitações da comunicação entre janelas](./docs/pt/window-communication-limitations-advanced-topics.md)
- [Permissões dos recursos locais](./docs/pt/local-asset-permissions-advanced-topics.md)
- [Empacotamento de recursos locais](./docs/pt/local-asset-packing-advanced-topics.md)
- [Permissões de acesso por origem](./docs/pt/origin-based-permissions-advanced-topics.md)

### Referências

- [Referência de muon.json](./docs/pt/muon-json-reference.md)
- [Referência do plugin do muon para Vite](./docs/pt/muon-vite-plugin-reference.md)
- [Referência dos plugins integrados do muon](./docs/pt/muon-built-in-plugin-reference.md)

### Implementação de plugins do muon

- [Desenvolvimento de plugins do muon](./docs/pt/muon-plugin-develop.md)
- [Desenvolvimento de plugins externos com o SDK independente e distribuição pelo npm](./docs/pt/muon-plugin-sdk.md)

### Outros tópicos

- [Compilação do muon-ui a partir do código-fonte](./docs/pt/muon-ui-self-build-advanced-topic.md)
- [Limitações](./docs/pt/limitation.md)

---

## Licença

Distribuído sob a licença MIT.
