# muon 플러그인 개발

muon 플러그인은 C/C++로 구현되었으며, CEF의 Linux, Windows, Android에서 공통된 C ABI를 통해 사용할 수 있습니다. 별도의 프로젝트를 만들거나, 환경을 확인하거나, Make나 CMake를 사용하는 방법, NPM 배포 방법에 대해서는 [SDK 가이드](muon-plugin-sdk.md)을 참조하십시오. 다음에서는 네이티브 API와 호출 규칙에 대해 설명하겠습니다.

## 개요

데스크톱 버전(CEF)을 예로 들어, 플러그인의 초기화와 함수 호출의 과정을 설명하겠습니다.

### 플러그인 초기화 및 연결

`muon.json`에 따라, muon 플러그인이 구현된 so/dll 라이브러리가 로드되고, muon 앱에서 사용할 수 있도록 초기화됩니다.

- 플러그인은 `muon_init_plugin()`이라는 엔트리포인트를 제공합니다. muon 앱이 이를 호출함으로써 초기화가 이루어집니다. 그리고 반환된 정보를 바탕으로 muon 앱 측에 JavaScript 함수들이 제공됩니다.
- 이때, muon 플러그인은 CEF의 “브라우저 프로세스”라는 프로세스에 로드됩니다. CEF는 각 브라우저 윈도우마다 별도의 “렌더링 프로세스”를 가지고 있지만, “브라우저 프로세스”는 이러한 프로세스들과는 별도로 관리되는 프로세스입니다.
  따라서, muon 플러그인은 각 렌더링 프로세스와 직접적으로 상호작용하지 않습니다.
- 플러그인이 반환한 플러그인 함수의 엔트리포인트 메타데이터를 기반으로, muon이 JavaScript 세계와의 IPC 통신을 가능하게 하는 ‘와이어링’을 수행합니다.
  JavaScript의 함수 호출을 브라우저 프로세스로 보내는 프로세스 간 통신(IPC)으로 준비해 자동으로 통신할 수 있게 합니다.
- 마지막으로, 필요한 경우, 플러그인을 통해 커스텀된 JavaScript 코드를 삽입합니다.
  위의 와이어링 절차에서는 인수나 반환값의 표현에 제한이 있습니다. 따라서, JavaScript에서 더 쉽게 처리할 수 있도록 JavaScript 변환 코드를 삽입할 수 있습니다.
  이것은 옵션이기 때문에, 표준 와이어링 규칙만으로도 기능을 구현할 수 있다면, JavaScript 소스 코드를 추가할 필요가 없습니다.

### muon 앱에서 플러그인 함수 호출하기

muon 앱의 JavaScript가 공개된 함수를 호출하면 렌더러 프로세스에서 브라우저 프로세스로 IPC를 통해 요청을 전달합니다.
IPC는 일종의 RPC(원격 함수 호출)로 작동하기 때문에, JavaScript 측에서는 마치 플러그인의 함수를 호출하는 것처럼 보입니다.

브라우저 프로세스로 전송된 요청은 플러그인의 특정 함수를 호출하게 되며, 그 함수는 C나 C++로 구현된 것입니다. 이를 통해 사용자의 네이티브 코드가 실행될 수 있는 기회가 생깁니다.
하지만, 플러그인의 함수들은 항상 `Promise`을 반환한다고 가정하고 작동하므로, 네이티브 코드에서도 비동기적인 처리를 전제로 해야 합니다.

C/C++로 구현할 경우, `Promise`을 대체할 수 있는 표준적인 연속적인 동작 절차가 없기 때문에, 다음과 같은 규칙에 따라 함수의 시그니처를 정의해야 합니다.
예를 들어, JavaScript에서 다음과 같은 함수가 있다고 가정해 봅시다(설명을 위해 TypeScript로 작성해 보겠습니다)

```typescript
// 플러그인이 제공하는 함수들의 시그니처
function plugin_add(a: number, b: number) : Promise<number> { ... };
```

이에 해당하는 C(C++) 코드는 다음과 같습니다

```cpp
#include "muon_plugin_api.h"

// 플러그인 측의 C++ 코드
extern "C" void plugin_add(muon_completion_func comp, int32_t a, int32_t b) {
  const auto result = a + b
  // 반환값을 반환하는 것이 아니라, `comp`을 호출합니다
  comp(&result, nullptr);
}
```

`comp`는 완료 연속 함수를 나타내며, 이 함수를 호출하면 반환값이 주어집니다.
이 형식은 처음에는 이상하게 보일 수도 있습니다. 하지만, 결과를 즉시 반환할 수 있는 경우와, 결과 반환이 지연되는 경우 모두, 동일한 방법으로 결과를 반환할 수 있다는 점이 이 형식의 장점입니다.

함수의 처리 시간이 오래 걸리는 경우, 즉 비동기적인 처리로 처리되어야 하는 경우에는, `comp`을 저장해두고, 처리가 완료된 적절한 시점에 `comp`를 호출함으로써 비동기적으로 처리 완료를 알릴 수 있습니다.
간단히 말해서, 이는 결과를 알려주는 콜백 함수라고 생각할 수 있습니다.

### 비동기 처리 도구

이와 같이, 모든 플러그인 함수들은 비동기 처리를 위한 네이티브 지원을 제공합니다.
반대로 말하자면, 모든 플러그인 함수는 장시간 동안 처리를 중단시켜서는 안 됩니다.
예를 들어, 데스크톱 버전에서는 플러그인 함수를 호출할 때 CEF의 스레드를 사용합니다. 따라서 여기에 처리 과정을 중단시키면 CEF의 작동에 영향을 미칩니다.

CEF는 Chromium의 기반이 되는 엔진을 추출한 것입니다. 이 엔진을 사용함으로써, 사용자들은 Chromium/Chrome과 유사한, 원활한 브라우징 경험을 얻을 수 있습니다.
하지만, 플러그인 함수 내에서 스레드를 차단하면, CEF의 브라우저 창의 동작에 직접적인 영향을 미칠 수 있습니다.

I/O 작업으로 인해 지연이 발생하는 경우, 비동기 I/O 작업을 사용해야 합니다.
만약 CPU에 의존하는 계산 작업이 오랫동안 계속된다면, 작업 스레드를 사용하여 계산을 분산시켜야 합니다. 그리고 계산이 완료된 후에는 `comp`을 호출해야 합니다.

이 모든 기능들을 C 언어로 구현하는 것도 가능하지만, muon에서는 내부적으로 [`cardio`](https://github.com/kekyo/cardio/)을 사용하고 있기 때문에, 여러분의 플러그인 프로젝트에서도 `cardio`를 사용하면 구현을 훨씬 간단하게 만들 수 있습니다.
`cardio`에서는 C++20 이상에서 사용할 수 있는 `co_await`와 `co_return`이 사용될 수 있습니다. 따라서 콜백을 사용하지 않고도 이해하기 쉬운 코드를 작성할 수 있을 것입니다.
물론, 다른 비동기 처리 기능을 지원하는 라이브러리를 사용할 수도 있습니다.

muon 플러그인의 구현 예시는 [`core/common-test/plugins/`](../../core/common-test/plugins) 디렉터리에 존재하므로, 참고해 주세요.
이것들은 `muon-core`의 테스트를 위해 만들어진 구현체입니다. 하지만 테스트 케이스에 맞게 작성된 소규모의 구현체이기 때문에, 최소한의 구현만으로도 시스템의 작동 방식을 이해할 수 있을 것입니다.

### 시그니처 메타데이터

플러그인 함수의 와이어링은 [`tra-ffic`](https://github.com/kekyo/tra-ffic/)을 사용하여 수행됩니다.
현재의 `tra-ffic`은, 제한된 형식 정의만을 처리할 수 있습니다. 즉, 기본형, 문자열형, 함수형, 그리고 함수형 시그니처를 포함한 내포형만을 처리할 수 있습니다.
이러한 정보들은 JavaScript의 런타임에서도, C/C++의 네이티브 코드 내에서도 “런타임 정보”로 제공되지 않습니다.
따라서, 와이어링을 성공적으로 수행하고 IPC를 구현하기 위해서는, 이러한 메타데이터 정보를 개발자가 플러그인 측에서 제공해야 합니다.

이전 섹션에서 설명한 `plugin_add()`의 메타데이터 정의 예시를 보여드리겠습니다

```cpp
// i32형(int32_t)의 정의
static const muon_type_descriptor type_i32 = {
  MUON_TYPE_I32,
  nullptr,
};

// 매개변수 그룹의 정의
static const muon_type_descriptor plugin_add_args[] = {
  type_i32,   // 매개변수 a의 타입
  type_i32,   // 매개변수 b의 타입
};

// 공개 함수군의 정의
static const muon_plugin_function_metadata plugin_function = {
  "plugin_add",  // 함수의 이름
  reinterpret_cast<muon_native_function>(&plugin_add),  // 함수 엔트리포인트
  {2, plugin_add_args, &type_i32},  // 함수의 시그니처 정의 (인수의 수, 인수의 종류, 반환값의 유형)
  nullptr
};
```

따라서, 플러그인 함수가 어떤 인수와 반환값의 형식을 가져야 하는지, C/C++ 코드로 정의해야 합니다.
이러한 정의들은, 명명된 공간 내에 있는 모든 함수들의 목록으로 정의됩니다. 그리고 최종적으로는 `muon_init_plugin()`이 반환됩니다.

마지막으로, `muon_init_plugin()`의 구현을 보여드리겠습니다

```cpp
// 플러그인 이름 공간 내에 있는 함수들의 목록
static const muon_plugin_function_metadata* const plugin_functions_pointers[] = {
  &plugin_function,
  nullptr
};

// 플러그인 이름 공간의 정의
static const muon_plugin_namespace plugin_namespace = {
  "foobar.baz",               // 명명된 공간의 이름
  nullptr,
  plugin_functions_pointers   // 이 플러그인의 이름 공간 내에 존재하는 함수들의 집합입니다
};

// 네임스페이스의 목록입니다. 하나의 플러그인은 여러 개의 네임스페이스를 지원할 수 있습니다
static const muon_plugin_namespace* const plugin_namespaces_pointers[] = {
  &plugin_namespaces,
  nullptr,
};

// 플러그인 메타데이터의 정의
static const muon_plugin_metadata plugin_metadata = {
  plugin_namespaces_pointers,
};

// 초기화 함수
extern "C" const muon_plugin_metadata* muon_init_plugin(
  const muon_plugin_init_context* context) {

  // 예: muon.json 파일에서 config 키의 값을 참조할 수 있습니다
  const auto* value = muon_plugin_get_config_value(context, "foobar.startAt");

  // 메타데이터를 반환합니다
  return &plugin_metadata;
}
```

### 페이지를 닫을 때 감시 해제하기

만약 여러 페이지가 동일한 플러그인을 사용하여 이벤트를 감시하고 있다면, 닫힌 페이지의 감시만 해제하려면, 등록과 해제를 연결하는 식별자가 필요합니다. 이름 공간에 공개되는 함수의 인수 수를 `MUON_RENDERER_SCOPED_ARGS(n)`으로 지정하면, muon이 호출된 함수의 식별자를 전달합니다.

예를 들어, 인자를 전혀 사용하지 않는 `watch()`을 공개하는 경우, 시그니처는 `{MUON_RENDERER_SCOPED_ARGS(0), nullptr, &type_void}`가 됩니다. 여기서 `type_void`은 `MUON_TYPE_VOID`의 타입 선언자입니다. C++에서는 이를 `void watch(muon_completion_func complete, const char* owner_token)`로 선언합니다. JavaScript에서는 `await watch()`이라고 합니다.

등록할 때, `owner_token`이라는 문자열을 복사하여 모니터링 정보와 함께 저장합니다. 같은 페이지에서 호출될 경우, 동일한 식별자가 사용됩니다. 다시 로드된 페이지에는 새로운 식별자가 부여됩니다. `muon_plugin_metadata`의 `renderer_context_released`에 등록된 함수를 사용하여, 알림을 받은 식별자와 일치하는 모니터링을 해제할 수 있습니다.
