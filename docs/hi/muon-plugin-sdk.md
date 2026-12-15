# अलग SDK से बाहरी प्लगइन बनाना और npm पर वितरित करना

जब `muon-plugin-sdk` को डेवलपमेंट के लिए आवश्यक घटकों में जोड़ा जाता है, तो muon-ui रिपॉजिटरी को छोड़कर, C/C++ में प्लगइन बनाए जा सकते हैं। CEF के Linux, Windows एवं Android में एक ही C ABI का उपयोग किया जाता है। ऐप में पंजीकरण एवं अनुमतियों का निर्धारण, ऐप के अंतर्गत स्थित `muon.json` फ़ाइल में किया जाता है।

यदि सेवा को लागू करना है, तो `init --kind service` में विशेष कस्टमाइज्ड फ़ॉर्मेट बनाया जा सकता है। QuickJS के लिए TS API, स्क्रीन के साथ संचार, एवं सेवा से नेटिव कॉलिंग संबंधी जानकारी के लिए [बैकग्राउंड सेवाएँ](services.md) देखें।

## आपका पहला प्लगइन

यह कार्य ऐप्लिकेशन के डायरेक्टरी में ही किया जाता है। मानक रूप से, इसके लिए C++20, cardio, एवं Make एवं pkg-config का उपयोग किया जाता है। SDK के लिए, muon-ui वाली संस्करण का ही उपयोग करें।

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

जो `plugin.cpp` उत्पन्न हुआ है, वह `muon.counter.increment` को प्रकट करता है। JavaScript में `Promise<number>` को वापस किया जाता है, एवं cardio के असमकालिक पूरा होने एवं अंतिम कॉलबैक के लिए व्यवस्था की गई है। यदि C99 का उपयोग किया जाता है, तो `init` में `--language c` जोड़ा जाता है। C संस्करण में cardio को लिंक नहीं किया जाता, बल्कि अंतिम कॉलबैक का ही उपयोग किया जाता है। इनिशियलाइज़ेशन, टाइप मेटाडेटा, एवं मानों के स्वामित्व संबंधी जानकारी के लिए [प्लगइन ABI का विवरण/स्पष्टीकरण](muon-plugin-develop.md) देखें।

## ज़रूरी टूल की जाँच और इंस्टॉलेशन

डेवलपिंग होस्ट के लिए मानक सिस्टम Linux है। Windows के लिए मिनजीएम का उपयोग किया जाता है, जबकि Android के लिए एनडीके का उपयोग किया जाता है। `doctor` में चुने गए भाषा एवं बिल्डिंग तरीके से संबंधित आवश्यक टूल्स, एसडीके में उपलब्ध लिंक, सिसरूट, पग-कॉन्फ़िग जैसी जानकारियाँ दी जाती हैं। जिन चीजों की कमी है, उन्हें एक साथ दिखाया जाता है, एवं इन चीजों को इंस्टॉल करने हेतु आवश्यक कमांड/दस्तावेज़ भी दिए जाते हैं। बिल्डिंग शुरू होने पर भी यही जाँच की जाती है।

| जरूरी चीजें/उपकरण/सामग्री | Debian और Ubuntu पर इंस्टॉलेशन का उदाहरण या सेटअप का तरीका |
| --- | --- |
| Node.js | हम, SDK के package.json में दी गई संबंधित संस्करणों का ही उपयोग करते हैं। Node.js 24 का उपयोग किया जा सकता है। |
| Make・pkg-config・GCC | `sudo apt install build-essential pkg-config` |
| C++ एवं cardio नामक Linux-आधारित डेवलपमेंट लैबरेटरी। | `sudo apt install libglib2.0-dev`। GIO 2.74 या उसके बाद का संस्करण चाहिए। |
| अकेले CMake का बिल्डिंग कार्य। | `sudo apt install cmake`। CMake 3.24 या उसके बाद का संस्करण इस्तेमाल करें। |
| Windows i686・amd64 | `sudo apt install mingw-w64` |
| Linux armhf/arm64 का क्रॉसकंपाइलर | `sudo apt install g++-arm-linux-gnueabihf g++-aarch64-linux-gnu` |
| Android | Android command-line tools से `sdkmanager "ndk;29.0.14206865"` चलाएँ और `ANDROID_HOME` सेट करें। |

[Node.js का उपयोग](https://nodejs.org/en/download), [GLib के बिल्डिंग शर्तें/आवश्यकताएँ](https://docs.gtk.org/glib/building.html), [CMake](https://cmake.org/download/), [MinGW-w64](https://www.mingw-w64.org/getting-started/), [NDK का उपयोग/विकास](https://developer.android.com/studio/projects/install-ndk) में विस्तार से जानकारी दी गई है। डायग्नोस्टिक कमांड, इंस्टॉलेशन या लाइसेंस संबंधी विवरणों को स्वीकार नहीं करता।

```bash
npx muon-plugin doctor --target windows-amd64 --language c
npx muon-plugin doctor --target android-arm64-v8a --android-sdk-path "$ANDROID_HOME"
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64 --json
```

क्रॉसबिल्ड में, होस्ट के लिए उपयोग होने वाली GLib जैसी लाइब्रेरियों को ऑब्जेक्ट-आधारित लाइब्रेरियों के रूप में नहीं माना जाता। CPU के लिए विकसित किए गए लाइब्रेरियों को तैयार करें, एवं `--sysroot` या `--pkg-config-directories` के द्वारा उन लाइब्रेरियों का स्थान निर्दिष्ट करें। यदि आवश्यक हो, तो `--cc` एवं `--cxx` का उपयोग करके कंपाइलर को निर्दिष्ट किया जा सकता है। कंपाइलर के आदेशों को इन विकल्पों में शामिल नहीं किया गया है।

```bash
npx muon-plugin doctor --target linux-arm64 --sysroot /opt/sysroots/arm64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-arm64 --sysroot /opt/sysroots/arm64
```

यदि बाहरी लाइब्रेरियों को भी डायग्नोसिस में शामिल किया जाना है, तो बिल्ड सेटिंग्स में `packages` में pkg-config का उपयोग एवं उसका स्थानीयकरण का तरीका व्यवस्थित किया जाना चाहिए। लाइब्रेरी के निर्माता को उस लाइब्रेरी को संबंधित वातावरण में स्थानीकृत करने का तरीका निर्दिष्ट करना होगा। यह तो केवल एक जाँच-पड़ताल ही है; वास्तविक स्थानीकरण का तरीका Make/CMake आदि के द्वारा अलग से व्यवस्थित किया जाना चाहिए।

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

केवल “बिल्डेड एनपीएम प्लगइन” का उपयोग करने वाले ऐप्स के लिए, प्लगइन के लिए आवश्यक SDK, कंपाइलर एवं NDK की आवश्यकता नहीं होती। Android एपीके बनाने हेतु, muon-ui द्वारा निर्दिष्ट JDK एवं Android SDK जैसे [ऐप के लिए आवश्यक वातावरण/स्थितियाँ](android.md) भी आवश्यक हैं।

## लक्षित प्लेटफ़ॉर्म चुनना

| संसाधन | एसडीके का लक्षित नाम/टारगेट नाम |
| --- | --- |
| CEF / Linux | `linux-amd64`, `linux-armhf`, `linux-arm64` |
| CEF / Windows | `windows-i686`, `windows-amd64` |
| Android | `android-arm64-v8a`, `android-x86_64` |

प्लगइन के `targets` में, जिन वस्तुओं को प्रदान किया जाना है, उनका वर्णन किया जाता है। यदि ऐप्लिकेशन के बिल्डिंग के दौरान मांगी गई वस्तुएँ उत्पादों के रूप में प्राप्त नहीं होतीं, तो यह एक त्रुटि होगी। एक ही आउटपुट डायरेक्टरी में, विभिन्न वस्तुओं के लिए `build` का उपयोग करके, उत्पादों को एक ही `muon-plugin.json` में एकत्र किया जा सकता है। यदि नाम या फ़ंक्शनों में परिवर्तन किया गया है, तो नए आउटपुट स्थान का उपयोग करें।

C++ में, उसी cardio हेडर/डिफ़ॉर्मेशन/कॉमन लाइब्रेरी का उपयोग किया जाता है। SDK में दी गई cardio लिंक, ऐप में muon लाइनर का उपयोग करने हेतु है। अलग-अलग cardio या C++ लाइनर को प्लगइन के रूप में न डालें। SDK, ABI एवं cardio हेडर को आपस में मैच करता है; लेकिन किसी भी कंपाइलर या भविष्य के SDK के साथ बाइनरी अनुकूलता की गारंटी नहीं है।

Android का मानक न्यूनतम स्तर API 24 है। नए NDK API का उपयोग करने वाले प्लगइन या नेटिव सेवाओं में, बिल्ड सेटिंग्स में `androidApi` के रूप में आवश्यक API लेवल को निर्दिष्ट किया जाता है। उदाहरण के लिए, यदि 33 निर्दिष्ट किया जाता है, तो SDK, API 33 के लिए उस मान को कंपाइल करता है, एवं उस मान को डिस्ट्रीब्यूशन मैनिफेस्ट में दर्ज कर देता है। जिस ऐप को इंस्टॉल किया जाना है, उसके लिए `android.minSdk` में उसी मान या उससे अधिक मान निर्दिष्ट करें। C++ रनटाइम, `c++_shared` का उपयोग करता है; साथ ही, जिन क्लासिफाइड लाइब्रेरियों पर यह निर्भर है, उन्हें भी 16 KiB पेजों के रूप में ही संसाधित किया जाता है। [NDK के Android प्लेटफॉर्म सेटिंग्स](https://developer.android.com/ndk/guides/cmake#android_platform) [Android का C++ रनटाइम](https://developer.android.com/ndk/guides/cpp-support) [पृष्ठ के आकार के अनुसार व्यवस्था/व्यवस्था करना](https://developer.android.com/guide/practices/page-sizes)

Android पर पहले से बनी साझा लाइब्रेरी साथ भेजने के लिए `dependencies` में वही फ़ाइल नाम दें जो ELF में SONAME के तौर पर दर्ज है। किसी बाहरी लाइब्रेरी में SONAME न हो तो हर ABI के लिए बिल्ड सेटिंग के `androidDependenciesWithoutSoname` में भी उसका फ़ाइल नाम दें। उदाहरण के लिए `{ "android-arm64-v8a": ["libvendor.so"] }`। यह सेटिंग सामान्य निर्भर लाइब्रेरी के लिए इस्तेमाल कर सकते हैं। SDK, मूल बाइनरी फ़ाइलों को SHA-256 एन्क्रिप्शन के साथ डेटा फ़ाइलों में संग्रहीत करता है। जब एपीके बिल्डर को कोई ऐसा लाइब्रेरी मिलता है, जिसका नाम वही है, लेकिन वहाँ रहने वाली सामग्री अलग है, तो एपीके बिल्डर वह बिल्डिंग बंद कर देता है। [Android लिंकर द्वारा SONAME का उपयोग](https://github.com/aosp-mirror/platform_bionic/blob/main/android-changes-for-ndk-developers.md#missing-soname-enforced-for-api-level--23)

## केवल ऐप के अंदर प्लगइन का उपयोग

प्लगइन को NPM पैकेज में रखने की आवश्यकता नहीं है। ऐप्लिकेशन के `muon.json` में सोर्स कोड के लिए आनुपातिक पथ लिखा जाता है। CLI एवं Vite, सोर्स कोड को बिल्ड करने के बाद ही फ़ंक्शन कैटलॉग को पढ़ते हैं। उत्पादित फ़ाइलें ऐप्लिकेशन के `.muon/plugins/` में रखी जाती हैं।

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

`native.source` में बिल्ड सेटिंग्स दर्ज करें, `native.manifest` में पहले से तैयार किए गए `muon-plugin.json` को दर्ज करें, और `native.package` में NPM पैकेजों के नाम दर्ज करें। इन तीन में से किसी एक को चुनें। `name` में उत्पादों का नाम दर्ज करें। रजिस्ट्रेशन नाम, NPM पैकेजों के नाम, एवं लाइब्रेरी फ़ाइलों के नाम अलग-अलग होते हैं।

अगर ऐप्लिकेशन से सोर्स को बिल्ड किया जाता है, तो `native.sysroot` एवं `native.androidSdkPath` को भी निर्दिष्ट किया जा सकता है। यदि प्रत्येक सोर्स के लिए अलग-अलग क्रॉस-कंपाइलिंग शर्तें हैं, तो लेखक द्वारा `build` को निष्पादित किया जा सकता है, और ऐप्लिकेशन उस `native.manifest` को ही ध्यान में रखकर कार्य करेगा। `signature` एवं `salt` को उत्पादों के आधार पर निर्धारित किया जाता है; इसलिए `native` को निर्दिष्ट करने वाले विवरणों को यहाँ नहीं दिया गया है।

## Make, CMake और कस्टम बिल्ड

“Make” में, `muon-plugin.build.json` के `sources` को कंपाइल किया जाता है। `build.args` में `CPPFLAGS` या `LDLIBS` जैसे डेटा भी दिए जा सकते हैं। SDK का न्यूनतम बिल्ड, प्रत्येक कॉल के साथ पुनः कंपाइल होता है; इसलिए हेडर एवं फ्लैगों में होने वाले परिवर्तन भी प्रभावित होते हैं। यदि अलग-अलग ऑब्जेक्टों के लिए अलग-अलग बिल्डिंग की आवश्यकता हो, तो Makefile या CMake को स्वयं तैयार करना होगा। मानक Make के लिए, अंक एवं `_ . / + -` का उपयोग किया जा सकता है। खाली स्थानों वाले पासों के लिए, CMake या अलग-अलग बिल्डिंग का उपयोग किया जाना चाहिए।

केमी के मॉडल को निम्नलिखित तरीके से बनाया जाता है। इसमें `find_package(MuonPlugin CONFIG REQUIRED COMPONENTS Cardio)` एवं `Muon::Cardio` का उपयोग किया जाता है। सी-संस्करण में इनके स्थान पर `find_package(MuonPlugin CONFIG REQUIRED)` एवं `Muon::Plugin` का उपयोग किया जाता है।

```bash
npx muon-plugin init native/counter --name counter --build-system cmake
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

यदि केवल SDK को मौजूदा प्रोजेक्टों से जोड़ना है, तो पहले वातावरण प्राप्त करने के बाद ही बिल्ड करना संभव है। `env --shell` का उपयोग POSIX शेल के लिए किया जा सकता है। `env` का उपयोग JSON फ़ाइलों को वापस करने हेतु भी किया जा सकता है। यदि बनाई गई Makefile को सीधे ही चलाना है, तो भी इसी वातावरण का उपयोग करना आवश्यक है।

```bash
eval "$(npx muon-plugin env --target linux-amd64 --shell)"
pkg-config --cflags --libs muon-plugin-cardio
make -C native/counter
cmake -S native/counter -B .build/counter -DMuonPlugin_DIR="$MUON_SDK/cmake" -DMUON_PLUGIN_TARGET=linux-amd64 -DMUON_PLUGIN_OUTPUT_DIRECTORY="$PWD/.build/plugin" -DMUON_PLUGIN_OUTPUT_NAME=counter
```

कोई भी बिल्ड, `build.system: "custom"` एवं `commands` द्वारा निर्दिष्ट किया जा सकता है। प्रत्येक कमांड, शेल के माध्यम से नहीं, बल्कि सीधे ही निष्पादित होती है। आर्ग्यूमेंट्स एवं डिपेंडेंट फाइलों के पास, funcity के `{{source}}`, `{{build}}`, `{{output}}`, `{{sdk}}`, `{{target}}` का उपयोग किया जा सकता है। `build.directory`, सोर्स सेटिंग से प्राप्त अपरंपरागत पास है। उत्पाद को `{{build}}` में रखा जाता है, और पूरी हुई प्लगइन को `{{output}}` में आउटपुट किया जाता है। अतिरिक्त टूल्स को `build.tools` में डिटेक्टिव ऑब्जेक्ट में जोड़ा जाता है।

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

इस उदाहरण में, एक अलग CMakeLists.txt फ़ाइल है; यह फ़ाइल, पर्यावरण वेरिएबल `MUON_OUTPUT` का उपयोग करके अंतिम आउटपुट का निर्धारण करती है। `commands[].command` एवं `tools` के `./compile` जैसे रिलेटिव पास, `build.directory` को आधार बनाकर निर्धारित किए जाते हैं। स्वतंत्र बिल्ड में भी, SDK के ओपन हेडर एवं कंपाइल डेफिनिशन का उपयोग किया जाता है; अंत में, वही परिणाम प्राप्त होता है।

## बाहरी सोर्स कोड और सामान्य साझा लाइब्रेरी

वेंडरों एवं सबमॉड्यूलों के स्रोत को, उस प्रोजेक्ट के बिल्ड मोड का उपयोग करके प्राप्त किया जा सकता है। muon के लिए आवश्यक कनेक्शन कोड एवं बिल्ड सेटिंगों को अपने नियंत्रण वाले डायरेक्टरी में रखा जाता है; बाहरी स्रोतों या node_modules में उत्पादों को रखना आवश्यक नहीं है। [स्वतंत्र उदाहरण](../../sdk/examples/README_hi.md) में, अलग डायरेक्टरी में रखे गए C लाइब्रेरियों को CMake के `add_subdirectory` में लोड किया जाता है, एवं C प्लगइन से उन लाइब्रेरियों का उपयोग किया जाता है।

यदि बाहरी स्रोतों या node_modules में मौजूद बिल्ड सेटिंगों को CLI के माध्यम से सीधे निर्दिष्ट करना है, तो `--out` में अपने द्वारा नियंत्रित आउटपुट स्थान को निर्दिष्ट करें। यदि इसे छोड़ दिया जाए, तो आउटपुट स्थान सेटिंग फ़ाइल के बगल में दिए गए `.muon-plugin/` पर होगा। ऐप्लिकेशन के `native.source` में, ऐप्लिकेशन द्वारा ही आउटपुट स्थान निर्दिष्ट किया जाता है।

यदि साझा लाइब्रेरी को बरकरार रखना है, तो `dependencies` में संबंधित फ़ाइलों के लिए विशेष पास दर्ज करें। सामान्य निर्भर लाइब्रेरियों के लिए `muon_init_plugin` की आवश्यकता नहीं है। Windows इम्पोर्ट लाइब्रेरी जैसी फ़ाइलें, जो केवल विकास के दौरान ही आवश्यक हैं, `linkLibraries` में रखी जाएं।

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

उत्पादों की जाँच में, ELF में दिए गए DT_NEEDED एवं PE इम्पोर्ट को पढ़ा जाता है; ताकि यह सुनिश्चित किया जा सके कि सभी आवश्यक डेटा उपलब्ध हैं। समान नाम वाली, लेकिन अलग-अलग सामग्री वाली लाइब्रेरियों को अस्वीकार कर दिया जाता है। Linux में, बगल में रखी गई लाइब्रेरियों के लिए `$ORIGIN` के RPATH या RUNPATH का उपयोग किया जाता है। SDK के Make एवं CMake में यह सेटिंग पहले से ही की गई है। [डायनामिक लिंकर की विशेषताएँ/विनिर्देश](https://man7.org/linux/man-pages/man8/ld.so.8.html) एवं [Windows में DLL फ़ाइलों की खोज करना](https://learn.microsoft.com/en-us/windows/win32/api/libloaderapi/nf-libloaderapi-loadlibraryexw) के आधार पर ही लाइब्रेरियों का विन्यास किया जाता है।

## npm पैकेज के रूप में वितरित करना

जब सोर्स कोड में `headers`, `types`, `licenses` जैसे विवरण दिए जाते हैं, तो वे आउटपुट फ़ाइलों में `include/`, `types/`, `licenses/` नामक फ़ाइलों में संग्रहीत हो जाते हैं। प्रत्येक फ़ाइल का नाम वैसा ही रहता है, और वह फ़ाइल उस डायरेक्टरी में ही कॉपी हो जाती है। ऐसी फ़ाइलों के नामों में कोई दोहराव नहीं होना चाहिए। प्रकाशन हेडर में उपयोग होने वाले “include” भी इसी व्यवस्था के अनुसार ही रखे जाते हैं। टाइप घोषणाएँ एवं फ़ंक्शनों की सूची का प्रबंधन लेखक ही करता है।

```bash
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64 --out packages/counter
npx muon-plugin build native/counter/muon-plugin.build.json --target windows-amd64 --out packages/counter
npx muon-plugin verify packages/counter/muon-plugin.json --target linux-amd64
```

अब, पूरा हुए डायरेक्टरी में package.json फ़ाइल रखें। इसकी जाँच `npm pack` से की जा सकती है। `native` में, बिल्ड हुए .so/.dll फ़ाइलों एवं आवश्यक डेटा/फ़ाइलों को शामिल करें। `postinstall` में कंपाइल करने की आवश्यकता नहीं है।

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

यदि आपका बिल्ड पहले से ही.so/.dll फ़ाइलें उत्पन्न कर रहा है, तो आप इन्हें Node.js API के `packagePlugin` या `muon-plugin package <config.json>` में भेज सकते हैं। सेटिंग्स `PackagePluginOptions` प्रकार के ही होती हैं; इसमें `outputDirectory`, `name`, `functions`, `targets` एवं कोई भी पब्लिक फ़ाइल निर्दिष्ट करनी होती है। बाइनरी फ़ाइलों से स्ट्रिप एवं साइनिंग को पैकेजिंग से पहले ही हटा देना आवश्यक है। पैकेजिंग के दौरान SHA-256 मान उत्पन्न होता है; इसलिए बाद की प्रक्रियाओं में इसकी जाँच नहीं की जा सकती।

## npm पैकेज का उपयोग

```bash
npm install my-muon-counter
```

ऊपर बताए गए ऐप्लिकेशन सेटिंगों में, `native` को `{ "package": "my-muon-counter" }` में बदल दिया जाएगा। ऐप्लिकेशन, बिल्ड होने वाले आउटपुटों का चयन करेगा, एवं फ़ंक्शन कैटलॉग से Vite के वर्चुअल मॉड्यूलों को उत्पन्न करेगा। बिल्ड प्रक्रिया के दौरान, Windows DLL जैसी चीजों को चलाने की आवश्यकता नहीं है। निष्पादन के दौरान, वास्तविक रिकॉर्डों एवं कैटलॉग की जाँच भी की जाएगी।

“टाइप घोषणा” का अर्थ है, लेखक द्वारा वर्चुअल मॉड्यूलों के लिए आवश्यक घोषणाएँ प्रदान की जाती हैं; या फिर ऐप्लिकेशन में इन घोषणाओं को जोड़ा जाता है। SDK के मॉडल में `counterPlugin` इंटरफ़ेस बनाया जाता है।

```typescript
// src/plugins.d.ts
// Keep this file free of top-level imports so this declares an ambient module.
declare module 'muon:counter' {
  export const increment: import('my-muon-counter').counterPlugin['increment'];
}
```

`native` का उपयोग करके भी, वितरित सामग्री को देखने हेतु JavaScript की अनुमतियाँ नहीं बढ़ती हैं। `mode`, `imports`, `allow`, एवं प्लगइन-विशिष्ट `config` फील्डों का निर्धारण अप्लिकेशन द्वारा ही किया जाता है। कृपया [प्लगइन का उपयोग कैसे किया जाए?](muon-plugins.md) को देखें।
