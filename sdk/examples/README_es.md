# Ejemplos independientes de plugins y aplicaciones

[English](./README.md) · [العربية](./README_ar.md) · Español · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

Puedes copiar este directorio fuera del repositorio de muon-ui. En `application`, ejecuta `npm install` y comprueba los requisitos con `npx muon-plugin doctor --target linux-amd64`. Para probar el SDK y muon-ui antes de su publicación, indica los dos archivos tgz con `npm install -D /path/to/muon-plugin-sdk.tgz /path/to/muon-ui.tgz`.

| Directorio      | Qué muestra el ejemplo                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `local`         | Plugin de C++20 con cardio para uso exclusivo de la aplicación. Usa Make y pkg-config.                                                                             |
| `vendor-plugin` | Plugin de C99 que incorpora una biblioteca de otro directorio mediante CMake.                                                                                      |
| `vendor-source` | Pequeña biblioteca autónoma en C que simula una dependencia externa. No depende de muon ni del SDK.                                                                |
| `application`   | Aplicación Vite que usa los dos plugins como código fuente local y llama a ambos al pulsar un botón.                                                               |
| `npm-package`   | Archivo package.json para distribuir los binarios de `local` mediante npm.                                                                                         |
| `services`      | Servicios de eco en C99, eco, eventos y llamadas a plugins nativos en QuickJS, lectura y escritura de archivos en Node.js, y declaraciones de tipos de TypeScript. |

Usa los ejemplos de servicios junto con la [guía de servicios](https://github.com/kekyo/muon-ui/blob/main/docs/es/services.md). Copia `native-echo.c` sobre el archivo `service.c` generado con `init --kind service --language c` y especifica el archivo TypeScript en `entry` del servicio. Para usar `quickjs-native.ts` se necesita el plugin compilado a partir de la plantilla habitual de `init --name counter` y permiso para llamar a `muon.counter.increment`.

`node-files.ts` es un servicio de Node.js para CEF. Cópialo junto con `node-greeting.txt` en un proyecto de servicio que tenga `package.json` y configura `runtime: "node"`, `project` y `entry`. El servicio responde a `greet` con el contenido del recurso y, durante el cierre asíncrono, guarda el último nombre en su área de datos privada.

Ejecuta `npm run dev` en `application` para iniciar la aplicación en desarrollo. Compílala con `npm run build` para Linux, `npx muon build --target windows-amd64` para Windows o `npx muon build --target android` para Android. Prepara también el entorno de desarrollo de cada plataforma.

Si usas una biblioteca real de un proveedor o un submódulo, adapta `VENDOR_SOURCE_DIR` en `vendor-plugin/muon-plugin.build.json` y el destino de enlace de CMake al proyecto externo. Conserva el código externo intacto y coloca el código de integración en `vendor-plugin`. Genera los binarios en el directorio que indica el SDK.

Para probar la distribución por npm, ejecuta los siguientes comandos desde `application`. Repite la compilación para cada plataforma de destino antes de crear el paquete.

```bash
npx muon-plugin build ../local/muon-plugin.build.json --target linux-amd64 --out ../npm-package
npx muon-plugin verify ../npm-package/muon-plugin.json --target linux-amd64
cd ../npm-package
npm pack
```

Instala el tgz en la aplicación con `npm install` y cambia la referencia de counter a `"native": { "package": "muon-example-counter" }` para usar el paquete npm precompilado. Puedes empaquetar `vendor_counter` del mismo modo. Si todos los plugins proceden de paquetes precompilados, puedes quitar el SDK de las dependencias de desarrollo.

Consulta la [guía](https://github.com/kekyo/muon-ui/blob/main/docs/es/muon-plugin-sdk.md) para distribuir dependencias .so/.dll y tipos públicos, configurar los permisos de acceso y personalizar la compilación.
