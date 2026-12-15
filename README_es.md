# muon

Un framework multiplataforma para crear aplicaciones nativas con tecnologías web.

![muon](./images/muon-120.png)

[![Project Status: WIP – Initial development is in progress, but there has not yet been a stable, usable release suitable for the public.](https://www.repostatus.org/badges/latest/wip.svg)](https://www.repostatus.org/#wip)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/muon-ui.svg)](https://www.npmjs.com/package/muon-ui)

---

[English](./README.md) · [العربية](./README_ar.md) · Español · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

> Esta traducción automática del [original en japonés](./README_ja.md) puede contener errores. Agradecemos las correcciones mediante pull requests.

## ¿Qué es muon?

¿Alguna vez has querido modernizar una aplicación nativa con una interfaz gráfica que se ha quedado anticuada?
Sustituir una aplicación es una tarea compleja que siempre nos ha dado quebraderos de cabeza.

Las causas son tan variadas que ninguna técnica lo resuelve todo por arte de magia.
Aun así, todos queremos modernizar nuestras aplicaciones al menor coste posible.

muon (/ˈmjuːɒn/) es un framework multiplataforma para aplicaciones gráficas. Usa CEF (Chromium Embedded Framework) en Linux y Windows, y WebView en Android.
Probablemente conozcas proyectos similares, como [Electron](https://www.electronjs.org/).

A grandes rasgos, muon pertenece a esa misma familia.
Permite desarrollar una aplicación gráfica que se ejecuta en tu equipo como si fuera una aplicación web.

Así puedes crear aplicaciones nativas con algunos de los frameworks de interfaz más maduros y utilizados en la web, como React y Vue.

![vscode](./images/vscode.png)

¿En qué se diferencia muon de otros frameworks?

muon se especializa en aplicaciones gráficas que se ejecutan en el equipo local.
En la versión de escritorio, una lista de permisos limita el acceso a los recursos web externos.

Quizá te parezca un desperdicio usar CEF sin poder navegar libremente por todos los sitios web del mundo.
Creemos que esa libertad de acceso es precisamente la causa principal de que las soluciones actuales sean tan complejas y difíciles de usar.

> En Android, las conexiones externas de WebView se rigen por los permisos de Android y la configuración de seguridad de red de la aplicación. [Limitaciones en Android](./docs/es/limitation.md#backend-de-android-webview)

muon también incorpora un sistema de plugins totalmente asíncrono para interactuar con bibliotecas nativas.
Solo se habilitan las funciones previstas en la configuración, de modo que las que no necesitas quedan fuera del alcance de la aplicación.

WebGL, WebGPU, WebAssembly, Web Workers y el almacenamiento local funcionan como cabe esperar en CEF y WebView.
En el escritorio puedes abrir DevTools. La compatibilidad con CDP (Chrome DevTools Protocol) permite depurar la aplicación con VS Code o controlarla con Playwright.
También puedes abrir DevTools de forma remota desde Chromium o Chrome en `chrome://inspect/`.

Este enfoque elimina uno de los principales obstáculos al migrar aplicaciones nativas de GTK, Qt o Windows a la web. Así puedes aprovechar el ecosistema web para crear aplicaciones gráficas locales modernas.

También hemos reducido los pasos necesarios para crear tu primera aplicación con muon.
Con la configuración mínima de escritorio, basta con instalar un paquete npm y añadir una línea al archivo de configuración.

Puedes distribuir la aplicación para Linux, Windows y Android.

![android](./images/get-started-android.png)

> La compilación para Android aún es experimental. Seguimos trabajando para completarla.

Para Linux puedes generar un paquete deb, una AppImage o un archivo tar. Para Windows puedes crear un instalador con Nullsoft Scriptable Install System (NSIS) o un archivo ZIP.

### Características

- En el escritorio puedes limitar el acceso a recursos web externos con una lista de permisos.
- El paquete npm permite convertir un proyecto web en una aplicación gráfica nativa sin configuraciones ni cambios complejos.
- El renderizado se realiza con CEF en Linux y Windows, y con WebView en Android.
- El plugin de Vite admite la sustitución de módulos en caliente (HMR) en el escritorio, por lo que la vista previa se actualiza en tiempo real durante el desarrollo.
- Puedes generar paquetes para Linux (deb, AppImage) y Windows (NSIS), además de versiones portátiles.
- También puedes compilar aplicaciones para Android de forma experimental.
- En el escritorio puedes abrir DevTools y depurar de forma remota mediante CDP.
- El sistema de plugins permite limitar las funciones disponibles mediante una lista de permisos.
- Con un SDK independiente puedes desarrollar plugins en C/C++, distribuirlos como paquetes npm precompilados y usarlos en tus proyectos.
- Los plugins integrados permiten acceder a archivos locales. En el escritorio también puedes mostrar diálogos de selección de archivos, iniciar procesos secundarios, mover ventanas y cambiar su tamaño.

### Requisitos

- Arquitecturas compatibles
  - Linux: amd64, armhf, arm64
  - Windows: i686, amd64
  - Android: arm64-v8a, x86_64
- Entorno de compilación
  - Node.js 20 o posterior
  - Vite 5 o posterior

---

## Inicio rápido con muon

Los pasos de esta sección se aplican a Linux y Windows.
Para preparar el SDK y el JDK, configurar Vite y generar y firmar un APK, consulta [Compilar y distribuir aplicaciones para Android](./docs/es/android.md).

Vamos a crear nuestra primera aplicación con muon.
Crea «my-muon-app» como de costumbre a partir de una [plantilla de Vite](https://vite.dev/guide/).

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

En este ejemplo usamos React con TypeScript. Puedes elegir otra plantilla, pero asegúrate de activar TypeScript.
Instala las dependencias e inicia el servidor de desarrollo.

```bash
cd my-muon-app
npm install
npm run dev
```

Una vez iniciado el servidor de Vite, haz clic en el enlace que aparece para abrir la página en el navegador.

Instala muon en el proyecto.

```bash
npm install -D muon-ui
```

El paquete npm no contiene los binarios de CEF. Se descargan de la CDN oficial cuando hacen falta.

Para compilar la aplicación con muon, añade el plugin de muon para Vite a `vite.config.ts`.

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // Plugin de React
    muon(),   // Añade el plugin de muon
  ],
})
```

Ya puedes iniciar muon.

```bash
npm run dev
```

Debería abrirse una ventana de muon con la página de la plantilla de Vite.

![Get started](./images/get-started.png)

Si pulsas un botón como «Explore Vite», se abre una ventana nueva con una página que puede resultar decepcionante.

![Forbidden](./images/forbidden.png)

Esto demuestra que el filtro de acceso a la red de muon funciona. La lista de permisos bloquea el acceso al contenido de otros sitios.

Pulsa `F12` para abrir muon DevTools.

![muon DevTools](./images/devtools.png)

CDP (Chrome DevTools Protocol) también está activado, así que puedes controlar la aplicación con Playwright o depurarla con VS Code. Encontrarás más detalles en el capítulo sobre DevTools.

Para empaquetar tu aplicación muon, ejecuta este comando.

```bash
npx muon pack
```

Los archivos de distribución para Linux y Windows se generan en `artifacts/`. En Linux, puedes distribuir una sola AppImage por arquitectura de procesador. Consulta [muon CLI](./docs/es/muon-cli-advanced-topics.md#crear-y-ejecutar-una-appimage) para ver cómo crearla y qué se necesita para ejecutarla.

---

## Documentación

Consulta estas guías para conocer muon en detalle.

### Guías de usuario

- [Primeros pasos con muon](./docs/es/getting-started.md)
- [Compilar y distribuir aplicaciones para Android](./docs/es/android.md)
- [Descarga y actualización de CEF](./docs/es/cef-download-and-update.md)
- [muon DevTools](./docs/es/muon-devtools.md)
- [Configuración de recursos locales](./docs/es/local-assets.md)
- [Uso de plugins de muon](./docs/es/muon-plugins.md)
- [Servicios en segundo plano](./docs/es/services.md)
- [Crear un servicio de notas con QuickJS](./docs/es/quickjs-service-tutorial.md)
- [Servidores HTTP y WebSocket locales](./docs/es/local-server.md)
- [Acceso a redes externas](./docs/es/external-network.md)

### Temas avanzados

- [muon CLI](./docs/es/muon-cli-advanced-topics.md)
- [Rutas de instalación de los paquetes](./docs/es/package-install-location-advanced-topics.md)
- [Versiones de CEF y de su API](./docs/es/cef-version-and-cef-api-version-advanced-topics.md)
- [Detalles de la actualización de los binarios de CEF](./docs/es/cef-binary-update-details-advanced-topics.md)
- [Limitaciones de la comunicación entre ventanas](./docs/es/window-communication-limitations-advanced-topics.md)
- [Permisos de los recursos locales](./docs/es/local-asset-permissions-advanced-topics.md)
- [Empaquetado de recursos locales](./docs/es/local-asset-packing-advanced-topics.md)
- [Permisos de acceso por origen](./docs/es/origin-based-permissions-advanced-topics.md)

### Referencias

- [Referencia de muon.json](./docs/es/muon-json-reference.md)
- [Referencia del plugin de muon para Vite](./docs/es/muon-vite-plugin-reference.md)
- [Referencia de los plugins integrados de muon](./docs/es/muon-built-in-plugin-reference.md)

### Implementación de plugins de muon

- [Desarrollo de plugins de muon](./docs/es/muon-plugin-develop.md)
- [Desarrollo de plugins externos con el SDK independiente y distribución por npm](./docs/es/muon-plugin-sdk.md)

### Otros temas

- [Compilación de muon-ui desde el código fuente](./docs/es/muon-ui-self-build-advanced-topic.md)
- [Limitaciones](./docs/es/limitation.md)

---

## Licencia

Se distribuye bajo la licencia MIT.
