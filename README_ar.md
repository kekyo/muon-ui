# muon

إطار عمل متعدد المنصات لتطوير تطبيقات أصلية بتقنيات الويب

![muon](./images/muon-120.png)

[![Project Status: WIP – Initial development is in progress, but there has not yet been a stable, usable release suitable for the public.](https://www.repostatus.org/badges/latest/wip.svg)](https://www.repostatus.org/#wip)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/muon-ui.svg)](https://www.npmjs.com/package/muon-ui)

---

[English](./README.md) · العربية · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

> تُرجمت هذه الوثائق آليًا عن [الأصل الياباني](./README_ja.md) وقد تحتوي على أخطاء. نرحّب بطلبات السحب لتصحيحها.

## ما هو muon؟

هل سبق أن أردت تحديث تطبيق أصلي قديم ذي واجهة رسومية ليواكب التطبيقات الحديثة؟
استبدال تطبيق كامل مهمة معقدة لطالما سببت لنا المتاعب.

تتعدد الأسباب، ولذلك لا توجد طريقة سحرية تحل كل المشكلات بسهولة.
ومع ذلك نرغب جميعًا في تحديث تطبيقاتنا بأقل تكلفة ممكنة.

muon ‏(/ˈmjuːɒn/) إطار عمل متعدد المنصات لتطبيقات الواجهات الرسومية. يستخدم CEF ‏(Chromium Embedded Framework) على Linux وWindows، وWebView على Android.
لعلّك سمعت من قبل عن مشاريع مشابهة مثل [Electron](https://www.electronjs.org/).

ينتمي muon عمومًا إلى الفئة نفسها.
فهو يتيح لك تطوير تطبيق بواجهة رسومية يعمل محليًا كما لو كنت تطوّر تطبيق ويب.

وبذلك يمكنك بناء تطبيقات أصلية بأطر عمل ناضجة واسعة الاستخدام لتطوير واجهات الويب، مثل React وVue.

![vscode](./images/vscode.png)

ما الذي يميّز muon عن أطر العمل السابقة؟

يتخصص muon في تطوير تطبيقات الواجهات الرسومية التي تعمل محليًا.
على سطح المكتب، تحدّ قائمة السماح من الوصول إلى موارد الويب الخارجية.

قد تتساءل عن جدوى استخدام CEF إذا لم تستطع زيارة جميع مواقع الويب بحرية.
لكننا نرى أن حرية الوصول هذه هي السبب الرئيسي لتعقيد الحلول الحالية وصعوبة استخدامها.

> على Android، تخضع اتصالات WebView الخارجية لأذونات Android وإعدادات أمان الشبكة في التطبيق. [قيود إصدار Android](./docs/ar/limitation.md#الواجهة-الخلفية-android-webview)

يتضمن muon أيضًا نظام إضافات يعمل بالكامل بطريقة غير متزامنة للتعامل مع المكتبات الأصلية.
لا تتاح إلا الوظائف التي تفعّلها مسبقًا في الإعدادات، فتظل الإمكانات غير المستخدمة معطّلة.

يمكنك استخدام WebGL وWebGPU وWebAssembly وWeb Workers والتخزين المحلي كما تتوقع في CEF وWebView.
على سطح المكتب، يمكنك فتح DevTools. ويتيح لك دعم بروتوكول CDP ‏(Chrome DevTools Protocol) تنقيح التطبيق في VS Code أو التحكم فيه باستخدام Playwright.
يمكنك أيضًا استخدام DevTools عن بُعد بفتح `chrome://inspect/` في Chromium أو Chrome.

يزيل هذا النهج إحدى العقبات الرئيسية أمام نقل تطبيقات GTK وQt وWindows الأصلية إلى الويب. وبذلك يمكنك الاستفادة من أدوات الويب ومكتباته لتطوير تطبيقات محلية بواجهات رسومية حديثة.

قلّلنا أيضًا عدد الخطوات اللازمة لإنشاء أول تطبيق باستخدام muon.
في أبسط إعداد لسطح المكتب، يكفي تثبيت حزمة npm وإضافة سطر واحد إلى ملف الإعدادات لتشغيل تطبيقك الأول.

يمكنك توزيع تطبيقك على Linux وWindows وAndroid.

![android](./images/get-started-android.png)

> لا يزال بناء تطبيقات Android في المرحلة التجريبية ونعمل على استكماله.

يمكنك إنشاء حزمة deb أو ملف AppImage أو أرشيف tar لنظام Linux. أما على Windows فيمكنك إنشاء برنامج تثبيت باستخدام NSIS ‏(Nullsoft Scriptable Install System) أو ملف ZIP.

### الميزات

- يمكنك حصر الوصول إلى موارد الويب الخارجية على سطح المكتب باستخدام قائمة سماح.
- تتوفر حزمة npm سهلة الاستخدام لتحويل مشروع الويب إلى تطبيق أصلي بواجهة رسومية دون إعدادات أو تعديلات معقدة.
- يستخدم muon محرك CEF للعرض على Linux وWindows، وWebView على Android.
- تتوفر إضافة لـ Vite تدعم الاستبدال الفوري للوحدات (HMR) على سطح المكتب، فتتحدّث المعاينة مباشرة أثناء التطوير.
- يمكنك إنشاء حزم لـ Linux ‏(deb وAppImage) وWindows ‏(NSIS)، أو تشغيل التطبيق بنسخة محمولة.
- يمكنك أيضًا بناء تطبيقات Android في إطار الدعم التجريبي.
- يمكنك فتح DevTools على سطح المكتب وتنقيح التطبيق عن بُعد عبر CDP.
- يتيح نظام الإضافات تحديد الوظائف المتاحة من خلال قائمة سماح.
- يمكنك تطوير إضافات بلغة C/C++ باستخدام حزمة تطوير مستقلة، ثم توزيعها واستخدامها في صورة حزم npm مبنية مسبقًا.
- تتيح الإضافات المدمجة الوصول إلى الملفات المحلية. وعلى سطح المكتب يمكنك أيضًا فتح مربعات حوار لاختيار الملفات، وتشغيل عمليات فرعية، وتغيير موضع النوافذ وحجمها.

### متطلبات التشغيل والبناء

- المعماريات المدعومة
  - Linux: amd64, armhf, arm64
  - Windows: i686, amd64
  - Android: arm64-v8a, x86_64
- بيئة البناء
  - Node.js 20 أو أحدث
  - Vite 5 أو أحدث

---

## البدء السريع مع muon

تنطبق الخطوات في هذا القسم على Linux وWindows.
لإعداد SDK وJDK وضبط Vite وإنشاء ملف APK وتوقيعه، راجع [بناء تطبيقات Android وتوزيعها](./docs/ar/android.md).

لننشئ أول تطبيق باستخدام muon.
أنشئ مشروع «my-muon-app» بالطريقة المعتادة باستخدام [قالب Vite](https://vite.dev/guide/).

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

اخترنا في هذا المثال React مع TypeScript. يمكنك اختيار قالب آخر، لكن احرص على تفعيل TypeScript.
ثبّت التبعيات وشغّل خادم التطوير.

```bash
cd my-muon-app
npm install
npm run dev
```

عندما يبدأ خادم التطوير في Vite، انقر على الرابط الذي يظهر لفتح الصفحة في المتصفح.

ثبّت muon في المشروع.

```bash
npm install -D muon-ui
```

لا تحتوي حزمة npm على ملفات CEF الثنائية. ينزّلها muon من شبكة توصيل المحتوى الرسمية عند الحاجة.

لتمكين Vite من بناء التطبيق باستخدام muon، أضف إضافة muon إلى الملف `vite.config.ts`.

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // إضافة React
    muon(),   // أضف إضافة muon هنا
  ],
})
```

اكتمل الإعداد. شغّل muon الآن.

```bash
npm run dev
```

ستظهر نافذة muon وفيها صفحة مشروع قالب Vite.

![Get started](./images/get-started.png)

عند النقر على زر مثل «Explore Vite»، تفتح نافذة جديدة تعرض صفحة قد تخيّب أملك للوهلة الأولى.

![Forbidden](./images/forbidden.png)

هذه الصفحة دليل على أن مرشّح الوصول إلى الشبكة في muon يعمل. فقد منعت قائمة السماح الوصول إلى محتوى مواقع أخرى.

اضغط على المفتاح `F12` لفتح muon DevTools.

![muon DevTools](./images/devtools.png)

بروتوكول CDP ‏(Chrome DevTools Protocol) مفعّل أيضًا، مما يتيح التحكم في التطبيق باستخدام Playwright أو تنقيحه في VS Code. راجع فصل DevTools للتفاصيل.

لتحزيم تطبيق muon، نفّذ الأمر التالي.

```bash
npx muon pack
```

ينشئ الأمر ملفات التوزيع لنظامي Linux وWindows في `artifacts/`. على Linux يمكنك توزيع ملف AppImage واحد لكل معمارية معالج. راجع [muon CLI](./docs/ar/muon-cli-advanced-topics.md#إنشاء-ملفات-appimage-وتشغيلها) لمعرفة طريقة الإنشاء ومتطلبات التشغيل.

---

## الوثائق

للتعرّف على muon بمزيد من التفصيل، راجع الأدلة التالية.

### أدلة المستخدم

- [البدء مع muon](./docs/ar/getting-started.md)
- [بناء تطبيقات Android وتوزيعها](./docs/ar/android.md)
- [تنزيل CEF وتحديثه](./docs/ar/cef-download-and-update.md)
- [muon DevTools](./docs/ar/muon-devtools.md)
- [إعداد موارد التطبيق المحلية](./docs/ar/local-assets.md)
- [استخدام إضافات muon](./docs/ar/muon-plugins.md)
- [خدمات الخلفية](./docs/ar/services.md)
- [إنشاء خدمة ملاحظات باستخدام QuickJS](./docs/ar/quickjs-service-tutorial.md)
- [خوادم HTTP وWebSocket المحلية](./docs/ar/local-server.md)
- [الوصول إلى الشبكات الخارجية](./docs/ar/external-network.md)

### مواضيع متقدمة

- [muon CLI](./docs/ar/muon-cli-advanced-topics.md)
- [مسارات تثبيت الحزم](./docs/ar/package-install-location-advanced-topics.md)
- [إصدارات CEF وإصدارات واجهة CEF API](./docs/ar/cef-version-and-cef-api-version-advanced-topics.md)
- [تفاصيل تحديث ملفات CEF الثنائية](./docs/ar/cef-binary-update-details-advanced-topics.md)
- [قيود الاتصال بين النوافذ](./docs/ar/window-communication-limitations-advanced-topics.md)
- [أذونات الموارد المحلية](./docs/ar/local-asset-permissions-advanced-topics.md)
- [تحزيم الموارد المحلية](./docs/ar/local-asset-packing-advanced-topics.md)
- [أذونات الوصول حسب الأصل](./docs/ar/origin-based-permissions-advanced-topics.md)

### المراجع

- [مرجع muon.json](./docs/ar/muon-json-reference.md)
- [مرجع إضافة muon لـ Vite](./docs/ar/muon-vite-plugin-reference.md)
- [مرجع إضافات muon المدمجة](./docs/ar/muon-built-in-plugin-reference.md)

### تنفيذ إضافات muon

- [تطوير إضافات muon](./docs/ar/muon-plugin-develop.md)
- [تطوير إضافات خارجية باستخدام SDK مستقل وتوزيعها عبر npm](./docs/ar/muon-plugin-sdk.md)

### مواضيع أخرى

- [بناء muon-ui من المصدر](./docs/ar/muon-ui-self-build-advanced-topic.md)
- [القيود](./docs/ar/limitation.md)

---

## الترخيص

يخضع المشروع لترخيص MIT.
