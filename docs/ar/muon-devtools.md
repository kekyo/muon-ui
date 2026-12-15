# muon DevTools

في إصدار سطح المكتب، اتبع الخطوات التالية لفتح muon DevTools وتصحيح الأخطاء وقياس الأداء كما تفعل في Chromium أو Chrome.
لفحص WebView المخصّصة لتصحيح الأخطاء في Android، وصّل الجهاز عبر ADB وافتح `chrome://inspect/` في Chrome. [تصحيح أخطاء WebView عن بُعد](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)

عند التشغيل من Vite باستخدام `vite dev`، يُفعّل تلقائيًا الاختصار `F12` لفتح muon DevTools والاختصار `Ctrl+F12` لإعادة تشغيل muon. ولا يمكن فتح muon DevTools افتراضيًا في التطبيق المبني للتوزيع.

يمكن تحقيق ذلك عن طريق إضافة التعريفات التالية بشكل صريح إلى ملف `muon.json`. وبذلك، يمكن عرض أداة muon DevTools في تطبيق muon بعد عملية البناء.

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

هذا مثال على كيفية تعيين مفتاح `F12` للعرض في برنامج DevTools. يمكن أيضًا تعيين مفاتيح أخرى، أو استخدام مفاتيح متعددة معًا، كما في الحالة المذكورة في `shift+f12`.

يمكن استخدام DevTools بطرق أخرى أيضًا.
باستخدام وظيفة التقويم عن بُعد المسماة CDP (Chrome DevTools Protocol)، يمكن عرض أداة DevTools عن بُعد، باستخدام متصفحات مثل Chromium أو Chrome.

لكن، هذه الوظيفة أيضًا غير مفعلة بشكل افتراضي. سيتم إضافة التعريف التالي إلى `muon.json`

```json
{
  "cdp": {
    "enable": true
  },
}
```

بعد تشغيل تطبيق muon بهذه الطريقة، يمكنك عرض الصفحة `chrome://inspect/` باستخدام متصفح Chromium أو Chrome.

![chrome://inspect/](../../images/inspect.png)

في هذا المكان، يمكنك النقر على الرابط `inspect` الذي يظهر في خانة “Remote Target”، وبذلك يمكنك توصيل ذلك muon مع CDP، واستخدام أداة DevTools عن بُعد.

muon يمكنه عرض أداة DevTools بشكل مستقل، لذلك لا حاجة إلى استخدام أداة CDP لعرض أداة DevTools عن بُعد. لكن باستخدام أداة CDP، يمكن استخدام أدوات اختبار أخرى أيضًا.

على سبيل المثال، يمكن إضافة التعريفات التالية إلى ملف التكوين في VS Code، وهو الملف `.vscode/launch.json`. بهذه الطريقة، يمكن بدء جلسة التصحيح في VS Code.

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "chrome",
      "request": "attach",
      "name": "Attach to muon",
      "port": 9222,
      "webRoot": "${workspaceFolder}"
    }
  ]
}
```

في الحالة `port`، يتم تحديد قيمة مشابهة لقيمة `cdp.port` في الحالة `muon.json`. القيمة الافتراضية هي `9222`.
