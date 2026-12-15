# تطوير إضافات خارجية باستخدام SDK مستقل وتوزيعها عبر npm

عند إضافة `muon-plugin-sdk` إلى قائمة الموارد المستخدمة في التطوير، يمكن إنشاء برامج بلغة C/C++ دون الحاجة إلى استخدام مكتبة muon-ui. تستخدم نسخة CEF لنظامي Linux وWindows أنظمة C ABI نفسها. أما بالنسبة للحقوق المتعلقة بالوصول إلى التطبيقات، فيتم تحديد ذلك في `muon.json` الخاص بالتطبيق نفسه.

عند تنفيذ الخدمات، يمكن إنشاء نماذج مخصصة باستخدام `init --kind service`. بالنسبة لواجهة TS الخاصة بـ QuickJS، والتواصل مع الشاشة، والاستدعاءات الجذرية من الخدمة، يرجى الرجوع إلى [خدمات الخلفية](services.md).

## إنشاء أول إضافة

يتم تنفيذ العملية في دليل التطبيقات. القيم القياسية هي C++20، بالإضافة إلى مكتبات cardio. كما يجب استخدام أداة “Make” وأداة “pkg-config”. يجب استخدام نسخة SDK الموجودة في المجلد muon-ui.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

القيمة المُنتجة من `plugin.cpp` ستُعرض في `muon.counter.increment`. في لغة JavaScript، يتم تقديم القيمة من `Promise<number>`، ويتم تنفيذ دوال الاستجابة غير المتزامنة لإنهاء العملية. إذا اخترنا استخدام C99، فيجب إضافة `--language c` إلى `init`. في النسخة المكتوبة بلغة C، لا يتم ربط الكلمة cardio بالروابط، بل يتم استخدام دوال الاستجابة لإنهاء العملية. بالنسبة للمعالجة الأولية، وبيانات النوع، وحقوق امتلاك القيم، يُرجى الرجوع إلى [شرح برنامج ABI للإضافات](muon-plugin-develop.md).

## التحقق من المتطلبات وتثبيتها

المحطة المضيفة المعتمدة هي Linux. يتم بناء البرامج المخصصة لأنظمة Windows باستخدام برنامج MinGW، أما البرامج المخصصة لأنظمة Android، فيتم بناؤها باستخدام NDK. `doctor` يشمل الأدوات اللازمة للغة المختارة وطريقة البناء، بالإضافة إلى إدخال الروابط الخاصة بالمتطلبات المختلفة داخل الـ SDK. كما يشمل أيضًا تحديد المكتبات اللازمة لـ sysroot وpkg-config. يتم عرض العناصر التي تفتقر إلى التحديثات بشكل منظم، كما يتم تقديم تعليمات حول كيفية استخدام الأوامر اللازمة أو الاطلاع على الوثائق الرسمية المتعلقة بذلك. يتم إجراء نفس الفحوصات أيضًا عند بدء عملية البناء.

| الأشياء الضرورية | مثال للتثبيت على Debian وUbuntu أو طريقة الإعداد |
| --- | --- |
| Node.js | نستخدم النسخة المناسبة المذكورة في ملف package.json الخاص بـ SDK. يمكن استخدام Node.js 24 في هذا الإطار. |
| Make・pkg-config・GCC | `sudo apt install build-essential pkg-config` |
| لغة C++ والبرامج المخصصة لتطوير تطبيقات cardio على نظام Linux | `sudo apt install libglib2.0-dev`. يلزم GIO 2.74 أو أحدث. |
| بناء CMake بشكل منفصل | `sudo apt install cmake`. استخدم CMake 3.24 أو أحدث. |
| Windows i686・amd64 | `sudo apt install mingw-w64` |
| مُحول النصوص بين أنظمة Linux armhf وarm64 | `sudo apt install g++-arm-linux-gnueabihf g++-aarch64-linux-gnu` |
| Android | نفّذ `sdkmanager "ndk;29.0.14206865"` باستخدام Android command-line tools واضبط `ANDROID_HOME`. |

هناك تفاصيل حول [إدخال نظام Node.js](https://nodejs.org/en/download)، [شروط بناء GLib](https://docs.gtk.org/glib/building.html)، [CMake](https://cmake.org/download/)، [MinGW-w64](https://www.mingw-w64.org/getting-started/)، [إدخال NDK](https://developer.android.com/studio/projects/install-ndk). أما الأوامر المتعلقة بالتشخيص، فهي لا تؤدي إلى تنفيذ أي عمليات تثبيت أو الموافقة على الشروط الخاصة بالترخيص.

```bash
npx muon-plugin doctor --target windows-amd64 --language c
npx muon-plugin doctor --target android-arm64-v8a --android-sdk-path "$ANDROID_HOME"
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64 --json
```

في كروسبيلد، لا يتم التعامل مع مكتبات مثل GLib كمكتبات للاستخدام من قبل المضيفين. يجب إعداد مكتبة التطوير المخصصة لـ CPU، ويتم تحديد الموقع في `--sysroot` أو `--pkg-config-directories`. إذا لزم الأمر، يمكن تحديد المحول باستخدام `--cc` و `--cxx`. لن يتم تضمين معلمات المترجم في هذه الخيارات.

```bash
npx muon-plugin doctor --target linux-arm64 --sysroot /opt/sysroots/arm64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-arm64 --sysroot /opt/sysroots/arm64
```

إذا كان من الضروري أيضًا أخذ المكتبات الخارجية في الاعتبار أثناء التشخيص، فيجب كتابة طريقة استخدام pkg-config في خيارات البناء، وذلك في قسم `packages`. يرجى من مطور المكتبة أن يحدد الطريقة المناسبة لإدخال المكتبة في البيئة المستهدفة. هذا هو إعداد التأكيد من وجود الرابط، أما الإعدادات الفعلية للرابط، فإنها يتم تحديدها بشكل منفصل باستخدام أدوات مثل Make أو CMake.

```json
{
  "packages": [
    {
      "name": "libexample >= 1.0",
      "install": "Install libexample-dev for the selected target architecture.",
      "documentation": "https://example.org/libexample/install"
    }
  ]
}
```

الألعاب التي تستخدم فقط الإضافات NPM المُعدة مسبقًا، لا تحتاج إلى SDK، أو محولات الكود، أو NDK الخاصة بالإضافات. لإنشاء ملف APK الخاص بAndroid، من الضروري استخدام JDK الذي يحدده برنامج muon-ui، بالإضافة إلى برنامج [البيئة المناسبة للتطبيقات](android.md) الخاص بAndroid.

## اختيار المنصة المستهدفة

| المورد | اسم الهدف في SDK |
| --- | --- |
| CEF / Linux | `linux-amd64`, `linux-armhf`, `linux-arm64` |
| CEF / Windows | `windows-i686`, `windows-amd64` |
| Android | `android-arm64-v8a`, `android-x86_64` |

في قسم `targets` الخاص بالبرنامج الإضافي، يتم تحديد الأشياء التي سيتم تغطيتها بواسطة البرنامج الإضافي. إذا لم يصبح الناتج النهائي الذي تم إنشاؤه من خلال عملية بناء التطبيق، فإن ذلك يعتبر خطأ. عند تنفيذ عملية `build` لكل مكون على حدة، في نفس الدليل الخاص بالمخرجات، يمكن تجميع النتائج في ملف مشترك باسم `muon-plugin.json`. إذا تم تغيير الاسم أو فهرس الدوال إلى اسم أو فهرس مختلف، فيرجى استخدام الموقع الجديد للطباعة.

في لغة C++، يتم استخدام رمز التعريف cardio نفسه، بالإضافة إلى الرموز الخاصة بالتعريفات والخدمات المشتركة. الرمز cardio الموجود في SDK هو رمز للروابط، أما في التطبيقات، فيتم استخدام رمز muon. لا يجب تضمين رموز cardio مختلفة أو رموز التشغيل الخاصة بلغة C++ في البرامج. يقوم SDK بمطابقة ABI مع رموز التعريف الخاصة بـ cardio، لكن لا يتم ضمان التوافق بين مختلف المترجمات أو مع SDKات المستقبلية.

الحد الأدنى المقترح لاستخدام Android هو API 24. أما البرامج التي تستخدم API الجديد في NDK، فيجب عليها تحديد مستوى API المطلوب في خانة `androidApi` في إعدادات البناء. على سبيل المثال، إذا تم تحديد القيمة 33، فإن SDK سيقوم بتجميع البرنامج لكي يعمل على مستوى API 33، وسيتم تسجيل هذه القيمة في ملفات الإعدادات الخاصة بالبرنامج. ويجب على التطبيقات التي يتم إدراجها أن تحدد قيمة أكبر من ذلك في خانة `android.minSdk`. يستخدم لينكس C++ `c++_shared`، كما أن المكتبات المشتركة التي يعتمد عليها اللغة أيضًا تتوافق مع صفحات بحجم 16 KiB. [إعدادات منصة Android في NDK](https://developer.android.com/ndk/guides/cmake#android_platform) [الترجمة إلى اللغة C++ في نظام Android](https://developer.android.com/ndk/guides/cpp-support) [التعامل مع أحجام الصفحات](https://developer.android.com/guide/practices/page-sizes)

عند تضمين مكتبات المشاركة التي تم بناؤها باستخدام Android، يجب تسمية الملف باسم مشابه للاسم المخزن في ELF، أي `dependencies`. إذا لم يكن لدى المكتبات التي تم توفيرها من الخارج اسم SONAME، فيجب تحديد اسم هذه الملفات في إعدادات البناء، تحت خانة `androidDependenciesWithoutSoname`، وبالإضافة إلى ذلك، يجب تحديد اسم الملف لكل نوع ABI. على سبيل المثال، يمكن تحديد ذلك باستخدام `{ "android-arm64-v8a": ["libvendor.so"] }`. يمكن استخدام هذا التحديد في المكتبات المعتمدة العادية. يقوم SDK بتخزين نتائج عملية التحقق من صحة البيانات باستخدام تقنية SHA-256 في ملفات القيمة الثابتة. أما برنامج بناء APK، فهو يُوقف عملية البناء إذا وجد أن هناك مكتبات باسم مشابه ولكن محتوياتها مختلفة، وذلك لأن هذه المكتبات تستخدم نفس ABI. [كيفية التعامل مع كلمة “SONAME” باستخدام برنامج “Android Linker”](https://github.com/aosp-mirror/platform_bionic/blob/main/android-changes-for-ndk-developers.md#missing-soname-enforced-for-api-level--23)

## استخدام الإضافة داخل التطبيق فقط

لا حاجة لحفظ البرامج الإضافية كحزم في NPM. يمكن كتابة المسار النسبي إلى مصدر البرنامج في `muon.json` في إعدادات التطبيق. يقوم CLI وVite بتحميل فهرس الدوال بعد بناء المصدر. يتم وضع الناتج في `.muon/plugins/` التطبيق.

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [
      {
        "name": "counter",
        "native": { "source": "native/counter/muon-plugin.build.json" },
        "imports": [{ "sources": ["src/**"], "allow": ["muon.counter.*"] }]
      }
    ]
  }
}
```

```typescript
import { increment } from 'muon:counter';
const value = await increment(41);
```

في الحقل `native.source`، يتم تحديد إعدادات البناء، وفي الحقل `native.manifest`، يتم تحديد الـ `muon-plugin.json` المُعدة مسبقًا، وفي الحقل `native.package`، يتم تحديد اسم حزمة NPM. يجب اختيار أحد هذه الثلاثة خيارات. الحقل `name` يجب أن يتطابق مع اسم الملف الناتج عن العملية. اسم الملف، واسم حزمة NPM، واسم ملف المكتبة هم أسماء مختلفة.

عند بناء المصدر من خلال التطبيق، يمكن تحديد قيم `native.sysroot` و`native.androidSdkPath` أيضًا. إذا كانت شروط التجميع المتقاطع لكل مصدر مختلف، فيمكن للمطور تشغيل `build`، ويمكن للتطبيق الاستعانة بقيم `native.manifest` الخاصة بذلك. أما قيم `signature` و`salt`، فيتم تحديدها لكل هدف على حدة، لذلك لا يتم كتابتها في الحقول التي تحدد قيم `native`.

## البناء باستخدام Make أو CMake أو نظام مخصص

في برنامج Make، يتم تجميع ملف `muon-plugin.build.json`، وذلك في قسم `sources`. يمكن تقديم قيم `CPPFLAGS` و`LDLIBS` وغيرها من القيم في متغير `build.args`. الإصدار الأدنى من SDK يتطلب إعادة تحميل الكود لكل مرة يتم فيها استدعاء البرنامج، لذلك فإن أي تغييرات في الرؤوس أو العلامات الخاصة بالكود تظهر أيضًا في الإصدار الأدنى من SDK. إذا كان من الضروري إنشاء نسخة مُطورة من كل كائن على حدة، فيجب عليك إعداد ملفات Makefile أو CMake بنفسك. يمكن استخدام الحروف الأبجدية الإنجليزية والرموز مثل `_ . / + -` في مسارات Make القياسية. يجب استخدام أداة CMake أو طرق البناء الخاصة لإنشاء الملفات الفارغة أو أي ملفات أخرى.

يتم إنشاء النموذج الأولي لـ CMake على النحو التالي: يتم استخدام `find_package(MuonPlugin CONFIG REQUIRED COMPONENTS Cardio)` و`Muon::Cardio`. أما في النسخة C، فيتم استخدام `find_package(MuonPlugin CONFIG REQUIRED)` و`Muon::Plugin`.

```bash
npx muon-plugin init native/counter --name counter --build-system cmake
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

إذا كنت تريد توصيل SDK بأي مشروع موجود بالفعل، فيمكنك الحصول على البيئة اللازمة لذلك، ثم بناء المشروع. `env --shell` مخصص لاستخدام سطر الأوامر POSIX. كما يمكن استخدام `env` لإرجاع البيانات بصيغة JSON. وإذا كنت تريد تشغيل ملف Makefile المُنتج مباشرة، فيجب أيضًا تهيئة هذه البيئة اللازمة.

```bash
eval "$(npx muon-plugin env --target linux-amd64 --shell)"
pkg-config --cflags --libs muon-plugin-cardio
make -C native/counter
cmake -S native/counter -B .build/counter -DMuonPlugin_DIR="$MUON_SDK/cmake" -DMUON_PLUGIN_TARGET=linux-amd64 -DMUON_PLUGIN_OUTPUT_DIRECTORY="$PWD/.build/plugin" -DMUON_PLUGIN_OUTPUT_NAME=counter
```

يمكن تحديد أي نموذج من النماذج باستخدام القيم `build.system: "custom"` و`commands`. يتم تنفيذ كل الأوامر دون الحاجة إلى استخدام سلاح. يمكن استخدام القيم `{{source}}`، `{{build}}`، `{{output}}`، `{{sdk}}`، `{{target}}` كمسارات للمعاملات والملفات المرتبطة بها. القيمة `build.directory` تمثل المسار النسبي من إعدادات المصدر. يتم وضع الناتج في `{{build}}`، ويتم إخراج البرنامج المكتمل إلى `{{output}}`. يمكن إضافة الأدوات الإضافية إلى `build.tools` لاستخدامها في التشخيص.

```json
{
  "build": {
    "system": "custom",
    "tools": ["ninja"],
    "commands": [
      { "command": "cmake", "args": ["-S", "{{source}}", "-B", "{{build}}", "-G", "Ninja", "-DMuonPlugin_DIR={{sdk}}/cmake", "-DMUON_PLUGIN_TARGET={{target}}"] },
      { "command": "cmake", "args": ["--build", "{{build}}"] }
    ]
  }
}
```

في هذا المثال، يُفترض أن يكون هناك ملف CMakeLists.txt خاص يستخدم المتغيرات البيئية `MUON_OUTPUT` لتحديد الموقع النهائي للنتائج. أما المسارات النسبية مثل `./compile` في `commands[].command` و`tools`، فإنها يتم تحديدها بناءً على `build.directory`. حتى في البناء الخاص، يتم استخدام رؤوس SDK والتعريفات الخاصة بالتجميع، ثم يتم فحص النتائج في النهاية.

## الشيفرة الخارجية والمكتبات المشتركة العادية

يمكن استخدام مصدر الكود الخاص بالموردين أو الوحدات الفرعية في طريقة بناء المشروع. يجب وضع كود الربط وبيانات البناء الخاصة بـ muon في مساحة الإدارة الخاصة بك، ولا يجب كتابة النتائج الناتجة إلى مصادر خارجية أو إلى مجلد node_modules. في [الأمثلة المستقلة](../../sdk/examples/README_ar.md)، يتم استيراد مكتبات اللغة C الموجودة في مجلدات مختلفة باستخدام دالة `add_subdirectory` في CMake، ويتم استدعاء هذه المكتبات من خلال البرامج المخصصة للغة C.

إذا كنت تريد تحديد إعدادات البناء الخاصة بالمصادر الخارجية أو ملفات node_modules مباشرة من خلال CLI، فقم بتحديد الموقع الذي تريد أن يتم إرسال النتائج إليه في `--out`. إذا تم تجاهل هذا الخيار، فسيتم إرسال النتائج إلى الموقع المحدد في `.muon-plugin/`، وهو الموقع الموجود بجانب ملف الإعدادات. أما بالنسبة لـ `native.source`، فهو المكان الذي يحدد فيه التطبيق موقع الإرسال للنتائج.

إذا كان الهدف هو الحفاظ على المكتبات المشتركة، فيجب كتابة المسارات الخاصة بكل مكتبة في `dependencies`. أما المكتبات التي تُستخدم بشكل دوري، فلا حاجة لاستخدام `muon_init_plugin`. أما الملفات التي تُستخدم فقط أثناء عملية التطوير، مثل ملفات استيراد الأدوات في نظام Windows، فيجب تخزينها في `linkLibraries`.

```json
{
  "dependencies": {
    "linux-amd64": ["{{build}}/libexample.so"],
    "windows-amd64": ["{{build}}/example.dll"],
    "android-arm64-v8a": ["{{build}}/libexample.so"]
  },
  "linkLibraries": { "windows-amd64": ["{{build}}/libexample.dll.a"] }
}
```

في عملية فحص النتائج، نقرأ قيم DT_NEEDED في ELF، بالإضافة إلى قيم إدخال PE. نقوم أيضًا بالتأكد من أن جميع العناصر المطلوبة موجودة بشكل صحيح. نرفض استخدام مكتبات ذات أسماء متشابهة، لكن محتوياتها مختلفة، كما نرفض أيضًا استبدال الوقت المخصص للتنفيذ. في Linux، يتم تحديد مسار `$ORIGIN` أو RUNPATH للمرافق التي تستدعيها، وذلك للاتصال بالمرافق الموجودة بجانبها. تم إعداد نماذج عمل لبرنامج SDK وبرنامج CMake بشكل كافٍ. هذا الترتيب يعتمد على قواعد [مواصفات برنامج النقل الديناميكي](https://man7.org/linux/man-pages/man8/ld.so.8.html) و[بحث عن ملفات DLL الخاصة بWindows](https://learn.microsoft.com/en-us/windows/win32/api/libloaderapi/nf-libloaderapi-loadlibraryexw).

## توزيع الإضافة كحزمة npm

عند كتابة القيم الخاصة بإعدادات بناء المصدر في الأعمدة `headers`، `types`، `licenses`، فإنها ستُضاف إلى الملفات الناتجة في الأعمدة `include/`، `types/`، `licenses/`. يتم نسخ كل ملف إلى الدليل المخصص له، مع الحفاظ على اسم الملف الأصلي. يجب تجنب استخدام أسماء ملفات متكررة، ويجب أيضًا تطبيق نفس التنسيق على روابط الـ include الموجودة في الرؤوس العامة. يتم إدارة تعريفات الأنواع وقوائم الدوال من قبل المؤلف.

```bash
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64 --out packages/counter
npx muon-plugin build native/counter/muon-plugin.build.json --target windows-amd64 --out packages/counter
npx muon-plugin verify packages/counter/muon-plugin.json --target linux-amd64
```

قم بوضع ملف package.json في الدليل الذي تم إنشاؤه، ثم استخدم أداة `npm pack` للتحقق من النتائج. يجب أن يُضاف إلى `native` الملفات المُنشأة، بالإضافة إلى الملفات .so/.dll والملفات التي تعتمد عليها تلك الملفات. لا حاجة لعملية التجميع في خيار `postinstall`.

```json
{
  "name": "my-muon-counter",
  "version": "1.0.0",
  "types": "./types/index.d.ts",
  "exports": {
    ".": { "types": "./types/index.d.ts" },
    "./muon-plugin.json": "./muon-plugin.json"
  },
  "files": ["muon-plugin.json", "native", "include", "types", "licenses"]
}
```

```bash
cd packages/counter
npm pack
```

إذا كانت البنية الخاصة بك قد أنتجت بالفعل ملفات .so/.dll، فيمكن تمريرها إلى واجهة Node.js API الخاصة بالمؤشرات `packagePlugin` أو `muon-plugin package <config.json>`. يتم تحديد الإعدادات بنفس الطريقة المذكورة في القيمة `PackagePluginOptions`، حيث يتم تحديد الأسماء مثل `outputDirectory`، `name`، `functions`، `targets`، بالإضافة إلى أي ملفات علنية أخرى. يجب إكمال عملية إزالة البيانات الثنائية وإنشاء العلامات الرقمية قبل عملية التغليف. عند التغليف، يتم إنشاء ملف SHA-256، وبالتالي، فإن أي معالجات تالية ستفشل في التحقق من صحة الملف.

## استخدام حزمة npm

```bash
npm install my-muon-counter
```

سيتم تغيير الإعدادات الموجودة في التطبيق، والتي كانت `native`، إلى الإعدادات الموجودة في `{ "package": "my-muon-counter" }`. يقوم التطبيق باختيار النتائج المراد إنشاؤها، ومن قائمة الدوال، يتم إنشاء الوحدات الافتراضية الخاصة بـ Vite. لا حاجة لتمكين تنفيذ ملفات DLL في نظام Windows على جهاز البيلد. كما يتم مقارنة النتائج التي تم الحصول عليها مع قائمة الدوال أثناء التنفيذ.

يتم تقديم إعلانات النماذج من قبل المؤلف، أو يمكن إدخالها في التطبيقات بالطريقة المذكورة أعلاه. أما نماذج SDK، فهي تقوم بإنشاء واجهات `counterPlugin`.

```typescript
// src/plugins.d.ts
// Keep this file free of top-level imports so this declares an ambient module.
declare module 'muon:counter' {
  export const increment: import('my-muon-counter').counterPlugin['increment'];
}
```

حتى إذا استخدمنا الدالة `native` للاطلاع على المحتويات الموزعة، فإن صلاحيات الوصول إلى لغة JavaScript لن تتحسن. أما الرموز `mode`، `imports`، `allow`، بالإضافة إلى الرمز الخاص بالبرنامج المضمن، وهو `config`، فإنها يتم تحديدها بواسطة التطبيق نفسه. يرجى الرجوع إلى [طريقة استخدام الإضافات](muon-plugins.md).
