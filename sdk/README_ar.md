# muon-plugin-sdk

[English](./README.md) · العربية · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

تتيح لك حزمة التطوير هذه إنشاء إضافات وخدمات أصلية بلغة C/C++ لتطبيقات muon-ui التي تستخدم CEF على Linux وWindows، وكذلك لتطبيقات Android. وتوفر أيضًا واجهة TypeScript لخدمات QuickJS. يمكنك استخدام ملفات الترويسة العامة ومكتبات الربط الخاصة بكل منصة دون تنزيل الشيفرة المصدرية لـ muon-ui أو إعداد بيئة بنائها.

أنشئ قالب خدمة بالأمر `npx muon-plugin init native/worker --kind service --name worker`. لتعريف خدمة بلغة TypeScript، استخدم `defineService()` من `muon-plugin-sdk/services`. يشرح [دليل الخدمات](https://github.com/kekyo/muon-ui/blob/main/docs/ar/services.md) كيفية الحصول على المراجع وتحريرها وإعداد التشغيل التلقائي والتواصل مع الصفحة واستدعاء الشيفرة الأصلية من QuickJS.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

تستخدم الحزمة افتراضيًا C++20 مع cardio وMake وpkg-config. اختر `--language c` لاستخدام C99 أو `--build-system cmake` لإنشاء قالب CMake مخصص. ويمكن لنظام البناء الذي تستخدمه حاليًا الاستفادة من بيئة الحزمة وتنسيق ملفاتها الناتجة.

يفحص الأمر `doctor` الأدوات المطلوبة وNDK ومكتبات المنصة المستهدفة وملفات حزمة التطوير، ثم يعرض العناصر الناقصة وطريقة تثبيتها. لا تحتاج التطبيقات التي تستخدم إضافات مبنية مسبقًا إلى حزمة تطوير الإضافات أو إلى مترجم للشيفرة الأصلية.

راجع [دليل تطوير الإضافات وتثبيتها وتوزيعها عبر npm](https://github.com/kekyo/muon-ui/blob/main/docs/ar/muon-plugin-sdk.md) و[الأمثلة المستقلة](examples/README_ar.md). استخدم الإصدار نفسه من حزمة التطوير وmuon-ui. المنصات المدعومة هي Linux ‏(amd64 وarmhf وarm64) وWindows ‏(i686 وamd64) وAndroid ‏(arm64-v8a وx86_64).
