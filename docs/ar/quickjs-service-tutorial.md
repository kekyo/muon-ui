# إنشاء خدمة ملاحظات باستخدام QuickJS

سنحفظ الملاحظة التي تكتبها في الواجهة في ملف خاص بخدمة QuickJS. أعد تحميل الصفحة واضغط على «Load» لاستعادة الملاحظة.

في نظام Linux أو Windows، يجب استخدام التطبيقات التي تم تثبيتها مع إصدار Vite 8 أو أحدث، بالإضافة إلى إضافة Vite Plugin لبرنامج muon. إذا كنت تريد إنشاء تطبيق جديد، فقم باتباع الخطوات المذكورة في [البدء مع muon](getting-started.md) حتى تفتح نافذة التطوير. المسار والأوامر التالية تستند إلى المسار الرئيسي للتطبيق.

## تسجيل الخدمة

```sh
npm install -D muon-plugin-sdk
```

الحالة التالية `muon.json` تشمل جميع الإعدادات اللازمة لاستخدام هذا النظام. يتم تسجيل الخدمة باستخدام الاسم `note`، ويتم السماح بقراءة وكتابة البيانات في المجال المخصص باستخدام الحالة `io.fs.data`، كما يتم السماح باستقبال البيانات من الشاشة باستخدام الحالة `plugin`. بالنسبة للتطبيقات التي تعمل في الوضع simple، يجب إضافة تعريفات الخدمة والإذنات اللازمة للشاشة إلى الإعدادات الحالية.

```json
{
  "services": {
    "note": {
      "runtime": "quickjs",
      "entry": "services/note/service.ts",
      "io": { "fs": { "data": "read-write" } }
    }
  },
  "plugin": {
    "mode": "simple",
    "plugins": [{ "name": "internal", "allow": ["muon.services.*"] }]
  }
}
```

## إنشاء طريقتي القراءة والكتابة

صرّح في `services/note/interface.ts` بالطرق المشتركة بين الواجهة والخدمة. تُعيد `load` سلسلة نصية، وتتلقى `save` سلسلة واحدة. نوع القيمة المُعادة من `save` هو `void`. في الواجهة، استخدم `await` مع `Promise<void>` لانتظار اكتمال الحفظ.

```ts
import { defineServiceInterface } from 'muon-plugin-sdk/services';

export const noteInterface = defineServiceInterface({
  schemaVersion: 1,
  methods: {
    load: { parameters: [], returns: 'string', errors: [] },
    save: { parameters: ['string'], returns: 'void', errors: [] },
  },
  events: {},
});
```

يتم إنشاء الملف `service.ts` في نفس الدليل. في الحالات الأولى، إذا لم يتم العثور على الملف `note.txt`، فإن قيمة الإرجاع من الدالة `load` ستكون سلسلة نصية فارغة. أما أي أخطاء في القراءة، فسيتم إرسالها إلى الشخص الذي استدعى الدالة. أما الدالة `save`، فهي تنتظر حتى يتم كتابة البيانات في الملف قبل أن تكمل العملية.

```ts
import { defineService, isServiceIoError } from 'muon-plugin-sdk/services';
import { noteInterface } from './interface.ts';

export default defineService({
  interface: noteInterface,
  start: (context) => ({
    methods: {
      load: async (call): Promise<string> => {
        try {
          return await context.fs.readText('note.txt', { signal: call.signal });
        } catch (error) {
          if (isServiceIoError(error) && error.code === 'not-found') return '';
          throw error;
        }
      },
      save: async (call, text): Promise<void> => {
        await context.fs.writeText('note.txt', text, { signal: call.signal });
      },
    },
    stop: () => {},
  }),
});
```

## استدعاء الحفظ والتحميل من الواجهة

يجب أن يكون المحتوى الموجود في التطبيق الخاص بالدورات التعليمية هو التالي: `index.html`.

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8">
  <title>Service notes</title>
  <fieldset>
    <legend>Notes</legend>
    <label>Note <textarea></textarea></label>
    <button type="button" value="save">Save</button>
    <button type="button" value="load">Load</button>
    <output></output>
  </fieldset>
  <script type="module" src="/src/note-page.ts"></script>
</html>
```

نقوم بإنشاء `src/note-page.ts`. في كل مرة نضغط على الزر، نحصل على الخدمة المراد استخدامها، ثم نطلقها في `finally`. إذا قمنا بتقديم إعلان حول المشاركة في `bindServiceClient`، فإن نوع النتيجة التي يتم تقديمها في `await note.call('load', [])` سيكون `string`.

```ts
import type {} from 'muon-ui';
import { bindServiceClient } from 'muon-plugin-sdk/services';
import { noteInterface } from '../services/note/interface.ts';

const services = window.muon.services;
if (!services) throw new Error('Service access is not enabled');
const panel = document.querySelector('fieldset')!;
const text = document.querySelector('textarea')!;
const status = document.querySelector('output')!;

for (const button of panel.querySelectorAll('button')) {
  button.onclick = async () => {
    panel.disabled = true;
    try {
      const handle = await services.acquire('note');
      try {
        const note = bindServiceClient(noteInterface, handle);
        if (button.value === 'save') {
          await note.call('save', [text.value]);
          status.value = 'Saved';
        } else {
          text.value = await note.call('load', []);
          status.value = 'Loaded';
        }
      } finally {
        await handle.release();
      }
    } catch (error) {
      status.value = String(error);
    } finally {
      panel.disabled = false;
    }
  };
}
```

## التحقق من الملاحظة المحفوظة

```sh
npx vite dev
```

1. عند الضغط على «Load» لأول مرة في نافذة muon، يكون حقل الإدخال فارغًا وتظهر الرسالة «Loaded».
2. اكتب `قائمة التسوق` واضغط على «Save» وانتظر حتى تظهر «Saved».
3. أعد تحميل الصفحة مع إبقاء أمر التطوير قيد التشغيل. اضغط على «Load» لتظهر `قائمة التسوق` مجددًا.

تُحذف بيانات جلسة التطوير عند إيقاف أمر التطوير. لاختبار بقاء الملاحظة بعد إعادة تشغيل التطبيق الموزع، شغّل التطبيق الذي أنشأته باستخدام [بناء التطبيق للتوزيع](getting-started.md#بناء-التطبيق-للتوزيع)، واضغط على «Save»، ثم أغلق التطبيق وأعد تشغيله واضغط على «Load».
