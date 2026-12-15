# muon-plugin-sdk

[English](./README.md) · [العربية](./README_ar.md) · Español · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

Este SDK permite desarrollar plugins y servicios nativos en C/C++ para muon-ui en Linux y Windows con CEF, y en Android. Incluye también una API de TypeScript para servicios QuickJS. Puedes usar las cabeceras públicas y las bibliotecas de enlace de cada plataforma sin descargar el código fuente ni el entorno de compilación de muon-ui.

Genera la plantilla de un servicio con `npx muon-plugin init native/worker --kind service --name worker`. Para definir un servicio en TypeScript, usa `defineService()` de `muon-plugin-sdk/services`. La [guía de servicios](https://github.com/kekyo/muon-ui/blob/main/docs/es/services.md) explica cómo obtener y liberar referencias, configurar el inicio automático, comunicarse con la interfaz y llamar a código nativo desde QuickJS.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

De forma predeterminada se usan C++20 con cardio, Make y pkg-config. Elige `--language c` para C99 o `--build-system cmake` para una plantilla de CMake propia. También puedes usar el entorno y el formato de salida del SDK con un sistema de compilación existente.

`doctor` comprueba las herramientas, el NDK, las bibliotecas de la plataforma de destino y los archivos del SDK. Muestra qué falta y cómo instalarlo. Las aplicaciones que usan plugins precompilados no necesitan el SDK de desarrollo ni un compilador nativo.

Consulta la [guía de desarrollo, instalación y distribución por npm](https://github.com/kekyo/muon-ui/blob/main/docs/es/muon-plugin-sdk.md) y los [ejemplos independientes](examples/README_es.md). Usa la misma versión del SDK y de muon-ui. Las plataformas compatibles son Linux (amd64, armhf, arm64), Windows (i686, amd64) y Android (arm64-v8a, x86_64).
