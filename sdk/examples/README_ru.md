# Самостоятельные примеры плагинов и приложений

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · Русский · [简体中文](./README_zh-CN.md)

Этот каталог можно скопировать за пределы репозитория muon-ui. В каталоге `application` выполните `npm install` и проверьте окружение командой `npx muon-plugin doctor --target linux-amd64`. Чтобы опробовать SDK и muon-ui до публикации, укажите оба архива tgz в команде `npm install -D /path/to/muon-plugin-sdk.tgz /path/to/muon-ui.tgz`.

| Каталог         | Что показывает пример                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `local`         | Плагин на C++20 с cardio для одного приложения. Для сборки используются Make и pkg-config.                                                     |
| `vendor-plugin` | Плагин на C99, который подключает библиотеку из другого каталога с помощью CMake.                                                              |
| `vendor-source` | Небольшая самостоятельная библиотека на C, которая служит примером внешней зависимости. Не зависит от muon и SDK.                              |
| `application`   | Приложение на Vite, которое подключает исходники обоих плагинов локально и вызывает их при нажатии кнопки.                                     |
| `npm-package`   | Файл package.json для публикации результатов сборки `local` в npm.                                                                             |
| `services`      | Службы эха на C99, эха, событий и вызова нативных плагинов на QuickJS, чтения и записи файлов на Node.js, а также объявления типов TypeScript. |

При работе с примерами служб см. [руководство по службам](https://github.com/kekyo/muon-ui/blob/main/docs/ru/services.md). Скопируйте `native-echo.c` поверх файла `service.c`, созданного командой `init --kind service --language c`. Укажите файл TypeScript в поле `entry` службы. Для `quickjs-native.ts` нужны собранный плагин из стандартного шаблона `init --name counter` и разрешение на вызов `muon.counter.increment`.

`node-files.ts` — служба Node.js для CEF. Скопируйте её вместе с `node-greeting.txt` в проект службы, где есть `package.json`, и задайте `runtime: "node"`, `project` и `entry`. Служба возвращает содержимое ресурса в ответе на `greet`, а при асинхронном завершении сохраняет последнее имя в собственном хранилище данных.

Чтобы запустить приложение в режиме разработки, выполните `npm run dev` в каталоге `application`. Для сборки под Linux выполните `npm run build`, под Windows — `npx muon build --target windows-amd64`, под Android — `npx muon build --target android`. Подготовьте также среду разработки приложений для каждой платформы.

Для реальной сторонней библиотеки или подмодуля настройте `VENDOR_SOURCE_DIR` в `vendor-plugin/muon-plugin.build.json` и цель компоновки CMake в соответствии с внешним проектом. Оставьте сторонние исходники без изменений, а код интеграции поместите в `vendor-plugin`. Сохраняйте результаты сборки в каталоге, который указывает SDK.

Чтобы попробовать распространение через npm, выполните следующие команды из `application`. Перед упаковкой повторите сборку для каждой нужной платформы.

```bash
npx muon-plugin build ../local/muon-plugin.build.json --target linux-amd64 --out ../npm-package
npx muon-plugin verify ../npm-package/muon-plugin.json --target linux-amd64
cd ../npm-package
npm pack
```

Установите архив tgz в приложение командой `npm install` и замените ссылку на counter на `"native": { "package": "muon-example-counter" }`. Теперь приложение использует готовый пакет npm. Аналогичным образом можно упаковать `vendor_counter`. Если все плагины поставляются в готовых пакетах, SDK можно исключить из зависимостей для разработки.

О распространении зависимостей .so/.dll и открытых типов, правах доступа и настройке собственной сборки см. [руководство](https://github.com/kekyo/muon-ui/blob/main/docs/ru/muon-plugin-sdk.md).
