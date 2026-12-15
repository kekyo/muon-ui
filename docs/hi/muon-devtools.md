# muon DevTools

डेस्कटॉप पर इन चरणों से muon DevTools खोलें। फिर Chromium या Chrome की तरह ऐप डीबग कर सकते हैं और उसका प्रदर्शन माप सकते हैं।
Android पर डीबगिंग के लिए सेट किए गए WebView की जाँच करने के लिए डिवाइस को ADB से जोड़ें और Chrome में `chrome://inspect/` खोलें। [WebView की रिमोट डीबगिंग](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)

यदि `vite dev` में Vite के द्वारा इस ऐप्लिकेशन को शुरू किया जाता है, तो `F12` में muon एवं DevTools संबंधी कीवर्ड, एवं `Ctrl+F12` में रीसाइकलिंग संबंधी कीवर्ड स्वचालित रूप से सक्रिय हो जाते हैं। लेकिन, वितरण प्रक्रिया के बाद muon ऐप्लिकेशन को मूल रूप से muon एवं DevTools के द्वारा नहीं खोला जा सकता।

`muon.json` में निम्नलिखित परिभाषाओं को स्पष्ट रूप से जोड़ने से, बिल्ड होने के बाद भी muon ऐप्लिकेशन में muon DevTools को देखा जा सकता है।

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

यह, `F12` कुंजी को DevTools के दृश्य में प्रदर्शित करने का उदाहरण है। अन्य कुंजियों को निर्दिष्ट करना, या `shift+f12` की तरह उन कुंजियों को एक साथ जोड़ना भी संभव है।

DevTools को अन्य तरीकों से भी देखा जा सकता है।
CDP (Chrome DevTools Protocol) नामक दूरस्थ डेबगिंग सुविधा का उपयोग करके, Chromium या Chrome का उपयोग करके दूरस्थ रूप से DevTools को चलाया जा सकता है।

लेकिन, यह सुविधा भी मूल रूप से अक्षम है। इसी प्रकार, `muon.json` में नीचे दी गई परिभाषाओं को भी जोड़ा जाएगा।

```json
{
  "cdp": {
    "enable": true
  },
}
```

इस विन्यास में, muon ऐप्लिकेशन को चालू करने के बाद, Chromium या Chrome में `chrome://inspect/` पृष्ठ दिखाया जाएगा।

![chrome://inspect/](../../images/inspect.png)

यहाँ, “Remote Target” में दिए गए muon इंस्टेंस के `inspect` लिंक पर क्लिक करने पर, उस muon एवं “CDP” के बीच कनेक्शन स्थापित हो जाएगा, और रिमोट DevTools दिखाई देने लगेगा।

muon के द्वारा अपने आप ही DevTools को देखा जा सकता है। इसलिए, CDP का उपयोग करके रिमोट में DevTools को देखने की आवश्यकता नहीं है। लेकिन, CDP के उपयोग से अन्य डेवलपरों का भी उपयोग किया जा सकता है।

उदाहरण के लिए, VS Code की कंस्ट्रक्ट फ़ाइल में `.vscode/launch.json` नामक फ़ाइल में नीचे दी गई परिभाषाओं को जोड़कर, VS Code में डीबगिंग सेशन शुरू किया जा सकता है।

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

`port` में, `muon.json` के `cdp.port` के समान मान ही निर्दिष्ट किया जाता है। डिफ़ॉल्ट मान `9222` है।
