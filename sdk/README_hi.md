# muon-plugin-sdk

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · हिन्दी · [日本語](./README_ja.md) · [한국어](./README_ko.md) · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

इस SDK से आप Linux और Windows पर CEF का इस्तेमाल करने वाले muon-ui ऐप्लिकेशन और Android ऐप्लिकेशन के लिए C/C++ में नेटिव प्लगइन और सेवाएँ बना सकते हैं। इसमें QuickJS सेवाओं के लिए TypeScript API भी है। सार्वजनिक हेडर और हर टारगेट की लिंक लाइब्रेरी इस्तेमाल करने के लिए muon-ui का सोर्स कोड या उसका बिल्ड परिवेश डाउनलोड करने की ज़रूरत नहीं है।

सेवा का टेम्प्लेट बनाने के लिए `npx muon-plugin init native/worker --kind service --name worker` चलाएँ। TypeScript में सेवा परिभाषित करने के लिए `muon-plugin-sdk/services` के `defineService()` का इस्तेमाल करें। रेफ़रेंस पाने और छोड़ने, सेवा अपने आप शुरू करने, पेज से संचार करने और QuickJS से नेटिव कोड कॉल करने की जानकारी के लिए [सेवाओं की गाइड](https://github.com/kekyo/muon-ui/blob/main/docs/hi/services.md) देखें।

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

डिफ़ॉल्ट रूप से SDK में C++20 के साथ cardio, Make और pkg-config का इस्तेमाल होता है। C99 के लिए `--language c` और अपने CMake टेम्प्लेट के लिए `--build-system cmake` चुनें। आप मौजूदा बिल्ड सिस्टम के साथ भी SDK का परिवेश और आउटपुट फ़ॉर्मैट इस्तेमाल कर सकते हैं।

`doctor` ज़रूरी टूल, NDK, टारगेट की लाइब्रेरी और SDK की फ़ाइलों की जाँच करता है। यह बताता है कि कौन सी चीज़ें मौजूद नहीं हैं और उन्हें कैसे इंस्टॉल करें। पहले से तैयार प्लगइन इस्तेमाल करने वाले ऐप्लिकेशन को प्लगइन डेवलपमेंट SDK या नेटिव कंपाइलर की ज़रूरत नहीं होती।

[प्लगइन बनाने, इंस्टॉल करने और npm से वितरित करने की गाइड](https://github.com/kekyo/muon-ui/blob/main/docs/hi/muon-plugin-sdk.md) और [स्वतंत्र उदाहरण](examples/README_hi.md) देखें। SDK और muon-ui एक ही रिलीज़ के होने चाहिए। Linux (amd64, armhf, arm64), Windows (i686, amd64) और Android (arm64-v8a, x86_64) के लिए बिल्ड बनाए जा सकते हैं।
