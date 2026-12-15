# प्लगइन और ऐप्लिकेशन के स्वतंत्र उदाहरण

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · हिन्दी · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

आप इस डायरेक्टरी को muon-ui रिपॉज़िटरी के बाहर कॉपी करके इस्तेमाल कर सकते हैं। `application` में `npm install` चलाएँ और `npx muon-plugin doctor --target linux-amd64` से जाँचें कि सभी ज़रूरी टूल उपलब्ध हैं। प्रकाशन से पहले SDK और muon-ui आज़माने के लिए `npm install -D /path/to/muon-plugin-sdk.tgz /path/to/muon-ui.tgz` में दोनों पैकेज की tgz फ़ाइलें दें।

| डायरेक्टरी        | उदाहरण का उद्देश्य                                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `local`         | ऐप्लिकेशन के लिए खास तौर पर बनाया गया C++20 और cardio का प्लगइन। इसके लिए मानक Make और pkg-config इस्तेमाल होते हैं।                   |
| `vendor-plugin` | C99 प्लगइन जो CMake की मदद से दूसरी डायरेक्टरी की लाइब्रेरी शामिल करता है।                                                           |
| `vendor-source` | बाहरी लाइब्रेरी की जगह इस्तेमाल होने वाली छोटी, स्वतंत्र C लाइब्रेरी। यह muon या SDK पर निर्भर नहीं है।                                   |
| `application`   | Vite ऐप्लिकेशन जो दोनों प्लगइन के स्थानीय सोर्स कोड का इस्तेमाल करता है और बटन दबाने पर दोनों को कॉल करता है।                             |
| `npm-package`   | npm के ज़रिए `local` के बिल्ड को वितरित करने के लिए package.json फ़ाइल।                                                             |
| `services`      | C99 में इको सेवा, QuickJS में इको, इवेंट और नेटिव प्लगइन कॉल की सेवाएँ, Node.js में फ़ाइलें पढ़ने और लिखने की सेवा और TypeScript के टाइप डिक्लेरेशन। |

सेवा के उदाहरणों के साथ [सेवाओं की गाइड](https://github.com/kekyo/muon-ui/blob/main/docs/hi/services.md) देखें। `init --kind service --language c` से बनी `service.c` फ़ाइल की जगह `native-echo.c` कॉपी करें और सेवा के `entry` में TypeScript फ़ाइल दें। `quickjs-native.ts` के लिए सामान्य `init --name counter` कमांड से बनाए गए प्लगइन का बिल्ड और `muon.counter.increment` को कॉल करने की अनुमति चाहिए।

`node-files.ts`, CEF के लिए Node.js सेवा है। इसे `node-greeting.txt` के साथ ऐसे सेवा प्रोजेक्ट में कॉपी करें जिसमें `package.json` हो। फिर `runtime: "node"`, `project` और `entry` सेट करें। सेवा `greet` के जवाब में एसेट का कॉन्टेंट लौटाती है और एसिंक्रोनस तरीके से बंद होते समय आखिरी नाम अपने निजी डेटा क्षेत्र में सेव करती है।

डेवलपमेंट के लिए ऐप्लिकेशन शुरू करने हेतु `application` में `npm run dev` चलाएँ। Linux के लिए `npm run build`, Windows के लिए `npx muon build --target windows-amd64` और Android के लिए `npx muon build --target android` से बिल्ड बनाएँ। हर प्लेटफ़ॉर्म का ऐप डेवलपमेंट परिवेश भी तैयार रखें।

किसी वास्तविक थर्ड-पार्टी लाइब्रेरी या सबमॉड्यूल का इस्तेमाल करते समय बाहरी प्रोजेक्ट के मुताबिक `vendor-plugin/muon-plugin.build.json` में `VENDOR_SOURCE_DIR` और CMake का लिंक टारगेट सेट करें। बाहरी सोर्स कोड को जस का तस रखें और इंटीग्रेशन कोड `vendor-plugin` में रखें। बिल्ड का आउटपुट SDK की बताई डायरेक्टरी में लिखें।

npm से वितरण आज़माने के लिए `application` से नीचे दिए गए कमांड चलाएँ। पैकेज बनाने से पहले हर ज़रूरी टारगेट के लिए बिल्ड कमांड दोहराएँ।

```bash
npx muon-plugin build ../local/muon-plugin.build.json --target linux-amd64 --out ../npm-package
npx muon-plugin verify ../npm-package/muon-plugin.json --target linux-amd64
cd ../npm-package
npm pack
```

पहले से तैयार npm पैकेज का इस्तेमाल करने के लिए `npm install` से tgz फ़ाइल ऐप्लिकेशन में इंस्टॉल करें और counter का रेफ़रेंस बदलकर `"native": { "package": "muon-example-counter" }` कर दें। आप `vendor_counter` का पैकेज भी इसी तरह बना सकते हैं। अगर सभी प्लगइन पहले से तैयार पैकेज से मिलते हैं, तो SDK को डेवलपमेंट डिपेंडेंसी से हटा सकते हैं।

ज़रूरी .so/.dll लाइब्रेरी और सार्वजनिक टाइप वितरित करने, ऐक्सेस की अनुमतियाँ देने और कस्टम बिल्ड सेट करने के लिए [गाइड](https://github.com/kekyo/muon-ui/blob/main/docs/hi/muon-plugin-sdk.md) देखें।
