# CEF और CEF API के वर्शन

CEF में, नेटिव API के विभिन्न संस्करण होते हैं। आम तौर पर, इन संस्करणों में “वर्जन विंडो” होती है; इसके कारण CEF के विभिन्न संस्करणों के बीच सुसंगतता बनी रहती है।

इस आरेख में अवधारणा समझाई गई है। muon का डेस्कटॉप संस्करण हर रिलीज़ के लिए CEF API का एक निश्चित वर्शन इस्तेमाल करता है।
और, उस CEF API संस्करण का समर्थन करने वाले कई CEF बाइनरी संस्करण होते हैं; ये ही वे संस्करण हैं जो वर्जन विंडो में दर्शाए जाते हैं।

```mermaid
flowchart LR
  subgraph muon_versions["muon पैकेज"]
    muon_a["muon A<br/>CEF API 13301"]
    muon_b["muon B<br/>CEF API 13301"]
    muon_c["muon C<br/>CEF API 13600"]
  end

  subgraph cef_versions["CEF बाइनरी"]
    cef_133["CEF 133.x<br/>supports API 13301"]
    cef_134["CEF 134.x<br/>supports API 13301"]
    cef_135["CEF 135.x<br/>supports API 13301"]
    cef_136["CEF 136.x<br/>supports API 13600"]
    cef_137["CEF 137.x<br/>supports API 13600"]
  end

  muon_a --> cef_133
  muon_a --> cef_134
  muon_a --> cef_135
  muon_b --> cef_133
  muon_b --> cef_134
  muon_b --> cef_135
  muon_c --> cef_136
  muon_c --> cef_137
```

muon-core एवं ऑपरेटिंग हेल्पर में, muon-core के बिल्डिंग संबंधी जानकारियाँ, एवं muon बाइनरी फ़ाइल द्वारा दर्शाई गई CEF संस्करण संबंधी जानकारियाँ भी शामिल हैं।
`tested` के अलावा, अन्य पॉलिसियों में, `cefReference` एवं कैटलॉग फ़ाइल, साथ ही उपलब्ध archive में मौजूद `include/cef_api_versions.h` फ़ाइल में मौजूद API हश से, उपयोग में आने वाली CEF संस्करणों का निर्धारण किया जाता है।
कार्यान्वयन के दौरान लोड हुई CEF की जानकारी, `muon.environments.getRuntimeInfo()` के `cefRuntime` में देखी जा सकती है।

- ध्यान दें: CEF API का संस्करण, ABI के अनुरूप होने का लक्ष्य रखता है; लेकिन CEF की कार्यप्रणाली के अनुरूप होना आवश्यक नहीं है।
  दूसरे शब्दों में, भले ही API हैश मैच हो, फिर भी CEF के ब्राउज़र फीचरों में कुछ अंतर हो सकता है।
  CEF API के वर्जनिंग संबंधी विवरणों के लिए, कृपया CEF की आधिकारिक वेबसाइट पर दिए गए [API Versioning](https://chromiumembedded.github.io/cef/api_versioning.html) को देखें।

`compat-latest` एवं `same-major-latest` ऐसे हैं जो ABI संगतता की जाँच करते हैं; लेकिन Chromium/CEF जैसे ब्राउज़रों के व्यवहार में होने वाले अंतरों की गारंटी नहीं दी जाती। अतः, ऐप्लिकेशन के द्वारा उस CEF का सत्यापन करने के बाद ही उस ऐप्लिकेशन को वितरित करें।
