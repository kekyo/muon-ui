# QuickJS से नोट्स की सेवा बनाना

इंटरफ़ेस में लिखा नोट QuickJS सेवा की एक फ़ाइल में सेव करेंगे। पेज फिर से लोड करके “Load” दबाएँ तो वही नोट वापस मिल जाएगा।

Linux या विंडोस में, “Vite 8” एवं muon के Vite प्लगइन को सेट करके उपयोग में लाया जाने वाला ऐप है। यदि कोई नया ऐप बनाना है, तो [muon का इस्तेमाल शुरू करें](getting-started.md) के निर्देशों का पालन करें। नीचे दिए गए पास एवं कमांड, उस ऐप के रूट पर आधारित हैं।

## सेवा रजिस्टर करना

```sh
npm install -D muon-plugin-sdk
```

अगला `muon.json`, ट्यूटोरियल के लिए आवश्यक सभी सेटिंग्स हैं। `note` नाम से सेवा को रजिस्टर किया जाता है; `io.fs.data` में विशेष क्षेत्रों में डेटा पढ़ने-लिखने की सुविधा दी जाती है; `plugin` में स्क्रीन से सेवा प्राप्त करने की सुविधा दी जाती है। मौजूदा simple मोड वाले ऐप्लिकेशन में, सेवा की परिभाषा एवं स्क्रीन से सेवा प्राप्त करने की सुविधा को मौजूदा सेटिंग्स में जोड़ देना होगा।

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

## पढ़ने और लिखने के मेथड बनाना

`services/note/interface.ts` में इंटरफ़ेस और सेवा के साझा मेथड घोषित करें। `load` एक स्ट्रिंग लौटाता है और `save` एक स्ट्रिंग लेता है। `save` का रिटर्न टाइप `void` है। इंटरफ़ेस में `Promise<void>` के साथ `await` का उपयोग करके सेव पूरा होने की प्रतीक्षा कर सकते हैं।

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

उसी डायरेक्टरी में `service.ts` नामक फ़ाइल भी बनाई जाती है। यदि पहली बार `note.txt` नामक फ़ाइल नहीं मिलती, तो `load` का रिटर्न वैल्यू खाली स्ट्रिंग होगी। अन्य कोई पढ़ने संबंधी त्रुटियाँ, उस व्यक्ति को ही भेजी जाती हैं। `save` नामक फ़ाइल में डेटा लिखने के लिए इंतज़ार करती है।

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

## इंटरफ़ेस से सेव और लोड करना

ट्यूटोरियल ऐप में, `index.html` को निम्नलिखित सामग्री के रूप में प्रदर्शित किया जाएगा।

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

`src/note-page.ts` बनाएँ। बटन दबाने पर हर बार सेवा प्राप्त करें और `finally` में उसका रेफ़रेंस छोड़ें। साझा घोषणा को `bindServiceClient` में देने पर `await note.call('load', [])` के परिणाम का टाइप `string` होता है।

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

## सेव किए गए नोट की जाँच

```sh
npx vite dev
```

1. muon विंडो में पहली बार “Load” दबाने पर इनपुट फ़ील्ड खाली हो जाती है और “Loaded” दिखाई देता है।
2. `खरीदारी की सूची` टाइप करें, “Save” दबाएँ और “Saved” दिखने तक प्रतीक्षा करें।
3. डेवलपमेंट कमांड चलती रहने दें और पेज फिर से लोड करें। “Load” दबाने पर `खरीदारी की सूची` फिर से दिखेगा।

डेवलपमेंट कमांड बंद करने पर उस सत्र का डेटा हट जाता है। वितरित ऐप दोबारा खोलने पर नोट बचा रहता है या नहीं, यह जाँचने के लिए [वितरण के लिए बिल्ड बनाना](getting-started.md#वितरण-के-लिए-बिल्ड-बनाना) से बना ऐप खोलें और “Save” दबाएँ। फिर ऐप बंद करके दोबारा खोलें और “Load” दबाएँ।
