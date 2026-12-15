# muon-plugin-sdk

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · Русский · [简体中文](./README_zh-CN.md)

С помощью этого SDK можно разрабатывать нативные плагины и службы на C/C++ для muon-ui под Linux и Windows с CEF, а также под Android. В SDK входит и API на TypeScript для служб QuickJS. Для работы с открытыми заголовочными файлами и библиотеками компоновки для нужной платформы не требуется загружать исходный код и среду сборки muon-ui.

Чтобы создать заготовку службы, выполните `npx muon-plugin init native/worker --kind service --name worker`. Службу на TypeScript определяют с помощью `defineService()` из `muon-plugin-sdk/services`. Вопросы получения и освобождения ссылок, автозапуска, обмена данными со страницей и вызова нативного кода из QuickJS рассматривает [руководство по службам](https://github.com/kekyo/muon-ui/blob/main/docs/ru/services.md).

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

По умолчанию используются C++20 с cardio, Make и pkg-config. Для C99 укажите `--language c`, для собственного шаблона CMake — `--build-system cmake`. Среду SDK и формат выходных файлов можно использовать и с имеющейся системой сборки.

Команда `doctor` проверяет инструменты, NDK, библиотеки целевой платформы и файлы SDK. Она выводит список недостающих компонентов и инструкции по их установке. Для приложений, использующих готовые плагины, не нужны ни SDK для разработки, ни компилятор нативного кода.

См. [руководство по разработке, установке и распространению через npm](https://github.com/kekyo/muon-ui/blob/main/docs/ru/muon-plugin-sdk.md) и [самостоятельные примеры](examples/README_ru.md). Используйте SDK и muon-ui из одного выпуска. Поддерживаются Linux (amd64, armhf, arm64), Windows (i686, amd64) и Android (arm64-v8a, x86_64).
