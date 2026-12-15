# أمثلة مستقلة لإضافات وتطبيقات

[English](./README.md) · العربية · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

يمكنك نسخ هذا المجلد إلى خارج مستودع muon-ui واستخدامه هناك. نفّذ `npm install` داخل `application`، ثم تحقّق من توفر المتطلبات باستخدام `npx muon-plugin doctor --target linux-amd64`. لتجربة حزمة التطوير وmuon-ui قبل النشر، حدّد ملفي tgz في الأمر `npm install -D /path/to/muon-plugin-sdk.tgz /path/to/muon-ui.tgz`.

| المجلد          | ما يوضحه المثال                                                                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `local`         | إضافة C++20 خاصة بالتطبيق تستخدم cardio وأداتي Make وpkg-config القياسيتين.                                                                                                 |
| `vendor-plugin` | إضافة C99 تستورد مكتبة من مجلد آخر باستخدام CMake.                                                                                                                          |
| `vendor-source` | مكتبة C صغيرة ومستقلة تحل محل مكتبة خارجية في المثال. لا تعتمد على muon أو حزمة التطوير.                                                                                    |
| `application`   | تطبيق Vite يستخدم الشيفرة المصدرية المحلية للإضافتين ويستدعيهما معًا عند الضغط على زر.                                                                                       |
| `npm-package`   | ملف package.json لتوزيع نواتج بناء `local` عبر npm.                                                                                                                         |
| `services`      | أمثلة لخدمات تردّد الرسائل بلغة C99، وتردّد الرسائل وتعالج الأحداث وتستدعي الإضافات الأصلية عبر QuickJS، وتقرأ الملفات وتكتبها عبر Node.js، مع تعريفات الأنواع في TypeScript. |

استخدم أمثلة الخدمات مع [دليل الخدمات](https://github.com/kekyo/muon-ui/blob/main/docs/ar/services.md). انسخ محتوى `native-echo.c` إلى الملف `service.c` الذي أنشأه الأمر `init --kind service --language c`، ثم حدّد ملف TypeScript في الحقل `entry` الخاص بالخدمة. يتطلب `quickjs-native.ts` ناتج بناء الإضافة التي ينشئها الأمر المعتاد `init --name counter` وإذنًا باستدعاء `muon.counter.increment`.

الملف `node-files.ts` خدمة Node.js تعمل مع CEF. انسخه مع `node-greeting.txt` إلى مشروع خدمة يحتوي على `package.json`، ثم اضبط `runtime: "node"` و`project` و`entry`. تستخدم الخدمة محتوى ملف المورد في الرد على `greet`، وتحفظ آخر اسم في مساحة البيانات المخصصة لها أثناء الإنهاء غير المتزامن.

لتشغيل التطبيق في وضع التطوير، نفّذ `npm run dev` داخل `application`. استخدم `npm run build` للبناء لنظام Linux و`npx muon build --target windows-amd64` لنظام Windows و`npx muon build --target android` لنظام Android. جهّز أيضًا بيئة تطوير التطبيقات لكل منصة.

عند استخدام مكتبة خارجية أو وحدة فرعية فعلية، اضبط `VENDOR_SOURCE_DIR` في `vendor-plugin/muon-plugin.build.json` وهدف الربط في CMake بما يلائم المشروع الخارجي. اترك الشيفرة الخارجية كما هي وضع شيفرة التكامل في `vendor-plugin`. احفظ نواتج البناء في المجلد الذي تحدّده حزمة التطوير.

لتجربة التوزيع عبر npm، نفّذ الأوامر التالية من `application`. كرّر أمر البناء لكل منصة مستهدفة قبل إنشاء الحزمة.

```bash
npx muon-plugin build ../local/muon-plugin.build.json --target linux-amd64 --out ../npm-package
npx muon-plugin verify ../npm-package/muon-plugin.json --target linux-amd64
cd ../npm-package
npm pack
```

ثبّت ملف tgz في التطبيق باستخدام `npm install` وغيّر مرجع counter إلى `"native": { "package": "muon-example-counter" }` لتجربة استخدام حزمة npm مبنية مسبقًا. يمكنك تحزيم `vendor_counter` بالطريقة نفسها. إذا كانت جميع الإضافات تأتي من حزم مبنية مسبقًا، فيمكنك إزالة حزمة التطوير من تبعيات التطوير.

راجع [الدليل](https://github.com/kekyo/muon-ui/blob/main/docs/ar/muon-plugin-sdk.md) لتفاصيل توزيع المكتبات المطلوبة بصيغة .so/.dll والأنواع العامة وأذونات الوصول وإعداد نظام بناء مخصص.
