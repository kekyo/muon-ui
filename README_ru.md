# muon

Кроссплатформенный фреймворк для создания нативных приложений с помощью веб-технологий.

![muon](./images/muon-120.png)

[![Project Status: WIP – Initial development is in progress, but there has not yet been a stable, usable release suitable for the public.](https://www.repostatus.org/badges/latest/wip.svg)](https://www.repostatus.org/#wip)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/muon-ui.svg)](https://www.npmjs.com/package/muon-ui)

---

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · Русский · [简体中文](./README_zh-CN.md)

> Это машинный перевод [японского оригинала](./README_ja.md). В тексте возможны ошибки. Будем рады исправлениям через pull request.

## Что такое muon?

Хотелось ли вам когда-нибудь обновить устаревшее нативное приложение с графическим интерфейсом?
Заменить приложение целиком сложно, и эта задача всегда доставляла нам немало хлопот.

Причины бывают самыми разными, поэтому универсального решения нет.
И всё же хочется модернизировать приложение с минимальными затратами.

muon (/ˈmjuːɒn/) — кроссплатформенный фреймворк для приложений с графическим интерфейсом. В Linux и Windows он использует CEF (Chromium Embedded Framework), а в Android — WebView.
Вы, вероятно, уже слышали о похожих проектах, например об [Electron](https://www.electronjs.org/).

В общих чертах muon относится к той же категории.
С его помощью локальное приложение с графическим интерфейсом можно разрабатывать как веб-приложение.

Для создания нативных приложений вы можете использовать зрелые и широко распространённые средства разработки веб-интерфейсов, например React и Vue.

![vscode](./images/vscode.png)

Чем же muon отличается от предшественников?

muon предназначен специально для разработки локальных графических приложений.
В настольной версии доступ к внешним веб-ресурсам ограничен списком разрешённых адресов.

Может показаться странным использовать CEF и при этом ограничивать доступ к сайтам по всему миру.
Но именно свободный доступ к ним, на наш взгляд, и делает существующие решения такими сложными и неудобными.

> В Android внешние соединения WebView регулируются разрешениями Android и настройками сетевой безопасности приложения. [Ограничения в Android](./docs/ru/limitation.md#бэкенд-android-webview)

В muon также встроена полностью асинхронная система плагинов для взаимодействия с нативными библиотеками.
Она открывает доступ только к функциям, которые вы заранее разрешили в конфигурации. Остальные возможности остаются отключёнными.

WebGL, WebGPU, WebAssembly, Web Workers и локальное хранилище работают так же, как в CEF и WebView.
На компьютере можно открыть DevTools. Поддержка CDP (Chrome DevTools Protocol) позволяет отлаживать приложение в VS Code или управлять им через Playwright.
Для удалённой работы с DevTools откройте `chrome://inspect/` в Chromium или Chrome.

Такой подход снимает одно из основных препятствий при переносе нативных приложений GTK, Qt и Windows в веб-среду. Вы можете создавать современные локальные графические приложения с помощью средств веб-разработки.

Мы также сократили число шагов, необходимых для создания первого приложения на muon.
В минимальной конфигурации для настольного приложения достаточно установить пакет npm и добавить одну строку в файл настроек.

Приложение можно выпустить для Linux, Windows и Android.

![android](./images/get-started-android.png)

> Сборка для Android пока экспериментальная. Мы продолжаем работу над ней.

Для Linux можно создать пакет deb, образ AppImage или архив tar. Для Windows доступны установщик на базе Nullsoft Scriptable Install System (NSIS) и ZIP-архив.

### Возможности

- В настольной версии можно ограничить доступ к внешним веб-ресурсам списком разрешённых адресов.
- Пакет npm позволяет превратить веб-проект в нативное графическое приложение без сложной настройки и серьёзных изменений.
- За отрисовку в Linux и Windows отвечает CEF, а в Android — WebView.
- Плагин Vite поддерживает горячую замену модулей (HMR) на компьютере. Во время разработки изменения сразу видны в окне приложения.
- Можно создавать пакеты для Linux (deb, AppImage) и Windows (NSIS), а также переносимые версии приложения.
- Доступна экспериментальная сборка приложений для Android.
- В настольной версии можно открывать DevTools и отлаживать приложение удалённо через CDP.
- В системе плагинов можно ограничить набор доступных функций с помощью списка разрешений.
- Отдельный SDK позволяет разрабатывать плагины на C/C++, распространять их в виде готовых пакетов npm и подключать эти пакеты к приложениям.
- Встроенные плагины дают доступ к локальным файлам. На компьютере можно также открывать диалог выбора файлов, запускать дочерние процессы, перемещать окна и изменять их размеры.

### Системные требования

- Поддерживаемые архитектуры
  - Linux: amd64, armhf, arm64
  - Windows: i686, amd64
  - Android: arm64-v8a, x86_64
- Среда сборки
  - Node.js 20 или новее
  - Vite 5 или новее

---

## Быстрый старт с muon

В этом разделе описаны действия для Linux и Windows.
О подготовке SDK и JDK, настройке Vite, создании и подписи APK читайте в разделе «[Сборка и распространение приложений для Android](./docs/ru/android.md)».

Создадим первое приложение на muon.
Создайте проект «my-muon-app» обычным способом, используя [шаблон Vite](https://vite.dev/guide/).

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

В примере мы выбрали React и TypeScript. Подойдёт и другой вариант, но обязательно включите TypeScript.
Установите зависимости и запустите сервер разработки.

```bash
cd my-muon-app
npm install
npm run dev
```

Когда сервер Vite запустится, перейдите по ссылке в терминале, чтобы открыть страницу в браузере.

Установите muon в проект.

```bash
npm install -D muon-ui
```

Двоичные файлы CEF не входят в пакет npm. Когда они понадобятся, muon загрузит их из официальной сети доставки контента (CDN).

Чтобы Vite мог собирать приложение muon, добавьте плагин muon в `vite.config.ts`.

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // Плагин React
    muon(),   // Добавьте плагин muon
  ],
})
```

Всё готово. Запустите muon.

```bash
npm run dev
```

Должно открыться окно muon со страницей из шаблона Vite.

![Get started](./images/get-started.png)

Если нажать кнопку вроде «Explore Vite», в новом окне откроется страница, которая поначалу может вас разочаровать.

![Forbidden](./images/forbidden.png)

Именно так и должен работать сетевой фильтр muon. Список разрешённых адресов ограничивает доступ к содержимому других сайтов.

Нажмите `F12`, чтобы открыть muon DevTools.

![muon DevTools](./images/devtools.png)

Протокол CDP (Chrome DevTools Protocol) тоже включён. Вы можете управлять приложением через Playwright или отлаживать его в VS Code. Подробности приведены в главе о DevTools.

Для упаковки приложения muon достаточно одной команды.

```bash
npx muon pack
```

Дистрибутивы для Linux и Windows появятся в каталоге `artifacts/`. Для Linux можно распространять по одному файлу AppImage на каждую архитектуру процессора. Инструкции по созданию образа и требования к среде запуска приведены в разделе «[muon CLI](./docs/ru/muon-cli-advanced-topics.md#создание-и-запуск-appimage)».

---

## Документация

Подробнее о muon читайте в следующих руководствах.

### Руководства пользователя

- [Знакомство с muon](./docs/ru/getting-started.md)
- [Сборка и распространение приложений для Android](./docs/ru/android.md)
- [Загрузка и обновление CEF](./docs/ru/cef-download-and-update.md)
- [muon DevTools](./docs/ru/muon-devtools.md)
- [Настройка локальных ресурсов](./docs/ru/local-assets.md)
- [Использование плагинов muon](./docs/ru/muon-plugins.md)
- [Фоновые службы](./docs/ru/services.md)
- [Создание службы заметок на QuickJS](./docs/ru/quickjs-service-tutorial.md)
- [Локальные серверы HTTP и WebSocket](./docs/ru/local-server.md)
- [Доступ к внешним сетям](./docs/ru/external-network.md)

### Дополнительные темы

- [muon CLI](./docs/ru/muon-cli-advanced-topics.md)
- [Каталоги установки пакетов](./docs/ru/package-install-location-advanced-topics.md)
- [Версии CEF и CEF API](./docs/ru/cef-version-and-cef-api-version-advanced-topics.md)
- [Подробности обновления двоичных файлов CEF](./docs/ru/cef-binary-update-details-advanced-topics.md)
- [Ограничения обмена данными между окнами](./docs/ru/window-communication-limitations-advanced-topics.md)
- [Права доступа к локальным ресурсам](./docs/ru/local-asset-permissions-advanced-topics.md)
- [Упаковка локальных ресурсов](./docs/ru/local-asset-packing-advanced-topics.md)
- [Права доступа по источнику](./docs/ru/origin-based-permissions-advanced-topics.md)

### Справочники

- [Справочник по muon.json](./docs/ru/muon-json-reference.md)
- [Справочник по плагину muon для Vite](./docs/ru/muon-vite-plugin-reference.md)
- [Справочник по встроенным плагинам muon](./docs/ru/muon-built-in-plugin-reference.md)

### Реализация плагинов muon

- [Разработка плагинов muon](./docs/ru/muon-plugin-develop.md)
- [Разработка внешних плагинов с помощью отдельного SDK и распространение через npm](./docs/ru/muon-plugin-sdk.md)

### Прочие темы

- [Сборка muon-ui из исходного кода](./docs/ru/muon-ui-self-build-advanced-topic.md)
- [Ограничения](./docs/ru/limitation.md)

---

## Лицензия

Проект распространяется по лицензии MIT.
