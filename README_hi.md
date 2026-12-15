# muon

वेब तकनीकों से कई प्लेटफ़ॉर्म के लिए नेटिव ऐप्लिकेशन बनाने का फ़्रेमवर्क

![muon](./images/muon-120.png)

[![Project Status: WIP – Initial development is in progress, but there has not yet been a stable, usable release suitable for the public.](https://www.repostatus.org/badges/latest/wip.svg)](https://www.repostatus.org/#wip)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/muon-ui.svg)](https://www.npmjs.com/package/muon-ui)

---

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · हिन्दी · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

> यह [मूल जापानी दस्तावेज़](./README_ja.md) का मशीन अनुवाद है। इसमें त्रुटियाँ हो सकती हैं। सुधार के लिए पुल रिक्वेस्ट का स्वागत है।

## muon क्या है?

क्या आपने कभी किसी पुराने नेटिव GUI ऐप्लिकेशन को आधुनिक रूप देने के बारे में सोचा है?
पूरे ऐप्लिकेशन को बदलना एक जटिल काम है, जो हमेशा से हमारे लिए चुनौती रहा है।

इसकी कई अलग-अलग वजहें हैं, इसलिए कोई एक तरीका हर समस्या को आसानी से हल नहीं कर सकता।
फिर भी हम सभी चाहते हैं कि अपने ऐप्लिकेशन को कम से कम खर्च में आधुनिक बना सकें।

muon (/ˈmjuːɒn/) कई प्लेटफ़ॉर्म के लिए ग्राफ़िकल इंटरफ़ेस वाले ऐप्लिकेशन बनाने का फ़्रेमवर्क है। यह Linux और Windows पर CEF (Chromium Embedded Framework) और Android पर WebView का इस्तेमाल करता है।
आपने शायद [Electron](https://www.electronjs.org/) जैसे दूसरे प्रोजेक्ट के बारे में सुना होगा।

मोटे तौर पर muon भी उसी तरह का फ़्रेमवर्क है।
इससे आप अपने कंप्यूटर पर चलने वाले GUI ऐप्लिकेशन को वेब ऐप्लिकेशन की तरह बना सकते हैं।

इस तरह आप React और Vue जैसे परिपक्व और लोकप्रिय वेब UI फ़्रेमवर्क से नेटिव ऐप्लिकेशन बना सकते हैं।

![vscode](./images/vscode.png)

तो फिर muon की खासियत क्या है?

muon स्थानीय रूप से चलने वाले GUI ऐप्लिकेशन बनाने के लिए तैयार किया गया है।
डेस्कटॉप पर अनुमत संसाधनों की सूची तय करती है कि ऐप्लिकेशन किन बाहरी वेब संसाधनों तक पहुँच सकता है।

आपको लग सकता है कि अगर दुनिया भर की वेबसाइटों तक खुली पहुँच नहीं है तो CEF इस्तेमाल करने का क्या फ़ायदा है।
हमारे अनुभव में इसी खुली पहुँच की वजह से मौजूदा समाधानों का इस्तेमाल इतना जटिल और मुश्किल हो गया है।

> Android पर WebView के बाहरी कनेक्शन Android की अनुमतियों और ऐप्लिकेशन की नेटवर्क सुरक्षा सेटिंग के अधीन होते हैं। [Android की सीमाएँ](./docs/hi/limitation.md#android-webview-बैकएंड)

muon में नेटिव लाइब्रेरी के साथ काम करने के लिए पूरी तरह एसिंक्रोनस प्लगइन सिस्टम भी है।
सिर्फ़ वही सुविधाएँ उपलब्ध होती हैं जिन्हें आपने सेटिंग में पहले से चालू किया है। जिनकी ज़रूरत नहीं है वे बंद रहती हैं।

WebGL, WebGPU, WebAssembly, Web Workers और लोकल स्टोरेज जैसी सुविधाएँ CEF और WebView में उम्मीद के मुताबिक काम करती हैं।
डेस्कटॉप पर आप DevTools खोल सकते हैं। CDP (Chrome DevTools Protocol) भी उपलब्ध है, इसलिए आप VS Code में ऐप्लिकेशन डीबग कर सकते हैं या Playwright से उसे नियंत्रित कर सकते हैं।
Chromium या Chrome में `chrome://inspect/` खोलकर आप दूर से भी DevTools इस्तेमाल कर सकते हैं।

इस तरह GTK, Qt या Windows के नेटिव ऐप्लिकेशन को वेब पर लाने में आने वाली एक बड़ी बाधा दूर होती है। आप वेब के टूल और लाइब्रेरी से आधुनिक स्थानीय GUI ऐप्लिकेशन बना सकते हैं।

हमने muon से पहला ऐप्लिकेशन बनाने के लिए ज़रूरी चरण भी कम रखे हैं।
डेस्कटॉप पर सबसे सरल सेटअप के लिए एक npm पैकेज इंस्टॉल करके कॉन्फ़िगरेशन फ़ाइल में एक लाइन जोड़ना काफ़ी है।

आप ऐप्लिकेशन को Linux, Windows और Android के लिए जारी कर सकते हैं।

![android](./images/get-started-android.png)

> Android बिल्ड फ़िलहाल प्रायोगिक है। हम इसे पूरा करने पर काम कर रहे हैं।

Linux के लिए deb पैकेज, AppImage या tar आर्काइव बना सकते हैं। Windows के लिए NSIS (Nullsoft Scriptable Install System) से इंस्टॉलर या ZIP फ़ाइल बना सकते हैं।

### सुविधाएँ

- डेस्कटॉप पर आप अनुमत संसाधनों की सूची से बाहरी वेब संसाधनों का ऐक्सेस सीमित कर सकते हैं।
- npm पैकेज से आप बिना किसी जटिल सेटअप या बड़े बदलाव के अपने वेब प्रोजेक्ट को नेटिव GUI ऐप्लिकेशन में बदल सकते हैं।
- रेंडरिंग के लिए Linux और Windows पर CEF और Android पर WebView इस्तेमाल होता है।
- Vite प्लगइन उपलब्ध है। डेस्कटॉप पर डेवलपमेंट के दौरान Vite का हॉट मॉड्यूल रिप्लेसमेंट (HMR) बदलावों को तुरंत प्रीव्यू में दिखाता है।
- आप Linux (deb, AppImage) और Windows (NSIS) के लिए पैकेज बना सकते हैं या ऐप्लिकेशन को पोर्टेबल रूप में चला सकते हैं।
- Android ऐप्लिकेशन भी बनाए जा सकते हैं। यह सुविधा अभी प्रायोगिक है।
- डेस्कटॉप पर आप DevTools खोल सकते हैं और CDP से रिमोट डीबगिंग कर सकते हैं।
- प्लगइन सिस्टम में आप अनुमत फ़ंक्शन की सूची से उपलब्ध सुविधाएँ सीमित कर सकते हैं।
- अलग SDK से C/C++ प्लगइन बनाएँ और उन्हें पहले से तैयार npm पैकेज के रूप में वितरित और इस्तेमाल करें।
- बिल्ट-इन प्लगइन से आप स्थानीय फ़ाइलें ऐक्सेस कर सकते हैं। डेस्कटॉप पर फ़ाइल चुनने का डायलॉग खोलना, चाइल्ड प्रोसेस शुरू करना और विंडो का स्थान व आकार बदलना भी संभव है।

### सिस्टम की ज़रूरतें

- समर्थित आर्किटेक्चर
  - Linux: amd64, armhf, arm64
  - Windows: i686, amd64
  - Android: arm64-v8a, x86_64
- बिल्ड का परिवेश
  - Node.js 20 या इसके बाद का वर्शन
  - Vite 5 या इसके बाद का वर्शन

---

## muon के साथ तुरंत शुरुआत करें

इस अनुभाग के निर्देश Linux और Windows के लिए हैं।
Android के लिए SDK और JDK तैयार करने, Vite सेट करने, APK बनाने और उस पर हस्ताक्षर करने के लिए [Android ऐप्लिकेशन बनाना और वितरित करना](./docs/hi/android.md) देखें।

आइए, muon से अपना पहला ऐप्लिकेशन बनाएँ।
हमेशा की तरह [Vite टेम्प्लेट](https://vite.dev/guide/) से “my-muon-app” प्रोजेक्ट बनाएँ।

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

इस उदाहरण में हमने React और TypeScript चुने हैं। आप कोई और टेम्प्लेट भी चुन सकते हैं, लेकिन TypeScript ज़रूर चालू करें।
डिपेंडेंसी इंस्टॉल करें और डेवलपमेंट सर्वर शुरू करें।

```bash
cd my-muon-app
npm install
npm run dev
```

Vite का डेवलपमेंट सर्वर शुरू होने पर दिखने वाले लिंक पर क्लिक करके ब्राउज़र में पेज खोलें।

अब इस प्रोजेक्ट में muon इंस्टॉल करें।

```bash
npm install -D muon-ui
```

npm पैकेज में CEF की बाइनरी फ़ाइलें शामिल नहीं हैं। ज़रूरत पड़ने पर muon इन्हें आधिकारिक CDN से डाउनलोड करता है।

Vite से muon ऐप्लिकेशन बनाने के लिए `vite.config.ts` में muon प्लगइन जोड़ें।

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // React प्लगइन
    muon(),   // muon प्लगइन जोड़ें
  ],
})
```

सेटअप पूरा हो गया है। अब muon शुरू करें।

```bash
npm run dev
```

muon की विंडो खुलेगी और उसमें Vite टेम्प्लेट प्रोजेक्ट का पेज दिखेगा।

![Get started](./images/get-started.png)

“Explore Vite” जैसे बटन पर क्लिक करने पर एक नई विंडो खुलेगी। उसमें दिखने वाला यह पेज शायद आपको निराश करे।

![Forbidden](./images/forbidden.png)

इस पेज से पता चलता है कि muon का नेटवर्क फ़िल्टर काम कर रहा है। अनुमत साइटों की सूची ने दूसरी साइट का कॉन्टेंट लोड होने से रोक दिया है।

muon DevTools खोलने के लिए `F12` दबाएँ।

![muon DevTools](./images/devtools.png)

CDP (Chrome DevTools Protocol) भी चालू है, इसलिए आप Playwright से ऐप्लिकेशन चला सकते हैं या VS Code में उसे डीबग कर सकते हैं। ज़्यादा जानकारी के लिए DevTools का अध्याय देखें।

muon ऐप्लिकेशन का पैकेज बनाने के लिए यह कमांड चलाएँ।

```bash
npx muon pack
```

Linux और Windows की वितरण फ़ाइलें `artifacts/` में बनती हैं। Linux के लिए हर CPU आर्किटेक्चर की एक ही AppImage फ़ाइल वितरित कर सकते हैं। इसे बनाने का तरीका और चलाने की ज़रूरतें जानने के लिए [muon CLI](./docs/hi/muon-cli-advanced-topics.md#appimage-बनाना-और-चलाना) देखें।

---

## दस्तावेज़

muon के बारे में ज़्यादा जानने के लिए ये गाइड देखें।

### उपयोगकर्ता गाइड

- [muon का इस्तेमाल शुरू करें](./docs/hi/getting-started.md)
- [Android ऐप्लिकेशन बनाना और वितरित करना](./docs/hi/android.md)
- [CEF को डाउनलोड और अपडेट करना](./docs/hi/cef-download-and-update.md)
- [muon DevTools](./docs/hi/muon-devtools.md)
- [स्थानीय एसेट का कॉन्फ़िगरेशन](./docs/hi/local-assets.md)
- [muon प्लगइन का इस्तेमाल](./docs/hi/muon-plugins.md)
- [बैकग्राउंड सेवाएँ](./docs/hi/services.md)
- [QuickJS से नोट्स की सेवा बनाना](./docs/hi/quickjs-service-tutorial.md)
- [स्थानीय HTTP और WebSocket सर्वर](./docs/hi/local-server.md)
- [बाहरी नेटवर्क का ऐक्सेस](./docs/hi/external-network.md)

### उन्नत विषय

- [muon CLI](./docs/hi/muon-cli-advanced-topics.md)
- [पैकेज की इंस्टॉलेशन डायरेक्टरी](./docs/hi/package-install-location-advanced-topics.md)
- [CEF और CEF API के वर्शन](./docs/hi/cef-version-and-cef-api-version-advanced-topics.md)
- [CEF बाइनरी के अपडेट का विवरण](./docs/hi/cef-binary-update-details-advanced-topics.md)
- [विंडो के बीच संचार की सीमाएँ](./docs/hi/window-communication-limitations-advanced-topics.md)
- [स्थानीय एसेट की अनुमतियाँ](./docs/hi/local-asset-permissions-advanced-topics.md)
- [स्थानीय एसेट की पैकेजिंग](./docs/hi/local-asset-packing-advanced-topics.md)
- [ऑरिजिन के आधार पर ऐक्सेस की अनुमतियाँ](./docs/hi/origin-based-permissions-advanced-topics.md)

### संदर्भ

- [muon.json संदर्भ](./docs/hi/muon-json-reference.md)
- [Vite के लिए muon प्लगइन का संदर्भ](./docs/hi/muon-vite-plugin-reference.md)
- [muon के बिल्ट-इन प्लगइन का संदर्भ](./docs/hi/muon-built-in-plugin-reference.md)

### muon प्लगइन बनाना

- [muon प्लगइन का विकास](./docs/hi/muon-plugin-develop.md)
- [अलग SDK से बाहरी प्लगइन बनाना और npm पर वितरित करना](./docs/hi/muon-plugin-sdk.md)

### अन्य विषय

- [सोर्स कोड से muon-ui बनाना](./docs/hi/muon-ui-self-build-advanced-topic.md)
- [सीमाएँ](./docs/hi/limitation.md)

---

## लाइसेंस

यह प्रोजेक्ट MIT लाइसेंस के तहत उपलब्ध है।
