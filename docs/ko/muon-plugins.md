# muon 플러그인 사용하기

로컬 소스나 미리 빌드된 NPM 플러그인을 사용하는 경우, [외부 플러그인의 도입 및 배포](muon-plugin-sdk.md)을 참조하시기 바랍니다. 아래의 권한 설정은 외부 플러그인에도 적용됩니다.

지금까지 muon 앱을 개발하기 위한 개발 라이프사이클에 대해 설명했습니다. 하지만 muon 앱이 네이티브 애플리케이션으로 작동하려면, 아직 몇 가지 기능이 부족합니다.

예를 들어, muon 창 자체의 세부적인 제어, 로컬 파일의 읽기/쓰기, 프로세스의 환경 정보 조회, 프로세스의 시작 등과 같은 기능들은, 표준 브라우저의 JavaScript 환경에서는 제공되지 않습니다.
muon은 이러한 네이티브 기능에 접근할 수 있도록 해주는 확장 가능한 플러그인 구조를 가지고 있습니다. 이를 “muon 플러그인”이라고 합니다.

> 주의: muon은 Vite 플러그인을 의미하는 것이 아닙니다.

muon 플러그인의 기본 기능들은, muon 내장 플러그인이 제공합니다.
또한, muon 플러그인 API를 구현하여 muon에 로드시키면, 내장된 플러그인과 마찬가지로 기능을 확장할 수 있습니다.

안드로이드에서도 simple 모드와 validate 모드를 모두 사용할 수 있습니다. 플러그인은 자산 원본의 메인 프레임에서만 호출될 수 있습니다. 외부 플러그인의 경우, ABI별 라이브러리를 APK에 포함시켜야 합니다. 아래의 하위 프로세스 실행 및 플러그인 배치 예시는 데스크톱용입니다. [안드로이드의 설정 및 지원하는 API들](./android.md#설정과-muon-api)

다음 예시에서는, muon에 내장된 플러그인을 사용하여 하위 프로세스를 실행합니다.

```ts
// muon.executor 네임스페이스의 spawn에 대한 참조입니다
import { spawn } from "muon:executor";

// spawn 함수를 사용합니다
const child = await spawn({
  command: "ps",
  args: ["xw"],
});
const result = await child.wait();
```

“확실히 이건 간단하군요. 바로 시도해보겠습니다!”라고 생각하더라도, 그대로 사용하면 작동하지 않습니다.
그 이유는, 모든 muon 플러그인들이 화이트리스트 방식의 필터를 통해 제어되기 때문입니다.

## muon 플러그인 함수 접근 권한

먼저, `muon.json`의 `"plugin"`에서는, 어떤 JavaScript에서 어떤 플러그인 함수를 임포트할 수 있는지를 지정합니다.
muon Vite 플러그인은 이 설정을 읽고 muon 플러그인에 대한 접근을 허용합니다.

```json
{
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["muon.executor.spawn"]
          }
        ],
        "config": {
          "foobar.settings": "John Doe"
        }
      }
    ]
  }
}
```

- `mode`은 플러그인 접근 방식을 결정합니다. 생략할 수도 있지만, 기본값은 `"validate"`입니다.
- 데스크톱 버전의 `pages`은, muon 플러그인에 접근할 수 있도록 허용하는 페이지의 URL 패턴입니다.
  기본적으로, `asset://main/**`에만 접근이 허용됩니다. 그 외의 페이지에서는 muon 플러그인 함수에 접근할 수 없습니다.
- `name`는 플러그인의 이름입니다. 내장된 플러그인에만 특별한 `"internal"`를 사용합니다.
  그 외의 플러그인들은, `plugins/` 디렉터리 내에 위치한 플러그인 파일(`*.so` 또는 `*.dll`)을 읽어들입니다. 하지만 파일 확장자를 제외한 파일명 부분은 `name`에 지정해야 합니다.
  `spawn()`는 `muon.executor`이라는 이름의 네임스페이스에 위치한, muon 내장 플러그인에 의해 제공되는 함수입니다.
  이를 호출할 수 있도록 하려면, `name`에 `"internal"`를, `imports[].allow`에 `"muon.executor.spawn"`를 지정해야 합니다.
- `config`는 해당 플러그인에 초기화 시 전달되는 키-값 조합입니다.
  key와 value는 모두 문자열입니다. value에는 object, array, number, boolean, null과 같은 값을 지정할 수 없습니다.
  지정되지 않은 경우, 그 설정은 비어 있는 것으로 처리됩니다. 값의 의미는 플러그인마다 다릅니다.
- `imports`에서, `sources`에 지정된 경로에 해당하는 소스 파일들만을 대상으로, `allow`에 지정된 muon 플러그인 함수를 임포트할 수 있습니다. (TypeScript/JavaScript의 `import`를 통해 참조됨.)
  `allow`에는 `muon.executor.spawn`와 같은 완전한 함수 경로뿐만 아니라, `muon.executor.*`이나 `muon.**`와 같은 전체 경로도 지정할 수 있습니다.

다음으로, TypeScript 컴파일러가 타입 정의를 참조할 수 있도록 해줍니다.
`tsconfig.json`에서 `compilerOptions.types`에 대해, muon이라는 타입을 명시적으로 추가해 주세요.

```json
{
  "compilerOptions": {
    "types": [
      "vite/client",   // Vite의 타입 정의
      "muon-ui"        // muon에 내장된 플러그인의 타입 정의 (추가하기)
    ]
  }
}
```

이제, muon에 내장된 플러그인을 사용하여 코드를 구현할 수 있게 되었습니다.

위의 방법으로 muon 플러그인을 참조하는 것을 `validate` 모드라고 합니다.
그 외에도 `simple` 모드도 존재합니다.

```json
{
  "plugin": {
    "mode": "simple",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "allow": ["muon.executor.spawn"]
      }
    ]
  }
}
```

`simple` 모드에서는, `window` 객체를 통해 이름 공간 객체로 이동함으로써, muon 플러그인의 함수들을 접근할 수 있습니다.

```javascript
// 자식 프로세스를 실행합니다 (simple 모드)
var child = await window.muon.executor.spawn({
  command: "ps",
  args: ["xw"],
});
var result = await child.wait();
```

이 방법을 사용하면, muon Vite 플러그인을 이용한 빌드 프로세스를 적용할 필요가 없습니다.
muon DevTools을 열어서, 콘솔에서 직접 테스트해 볼 수 있습니다.

![muon API](../../images/muon-api.png)

| 모드 | Vite 플러그인 | 페이지 필터 | 호출 소스 필터 | 세부 정보 |
|:----|:----|:----|:----|:----|
| `validate` | 필요 | 가능 | 가능 | 기본적으로는 이 모드가 사용됩니다. 지정이 생략된 경우에도 이 모드가 적용됩니다. 이 모드를 사용하면, muon 플러그인의 함수들을 임포트할 수 있는 코드를, 명시적으로 지정된 소스 파일이나 NPM 패키지에서 필터링할 수 있습니다. |
| `simple` | 불필요 | 가능 | 불가능 | 이 모드에서는, muon 플러그인의 이름 공간 객체와 함수들을 `window` 객체 아래에 직접 삽입합니다. 간단하지만, `validate` 모드와 마찬가지로, 참조하는 코드에서 접근하여 필터링할 수는 없습니다. |

> 주의: muon에서는 `validate` 모드를 사용하는 것이 강력히 권장됩니다.
> 그 이유는, `validate` 모드일 경우, muon 플러그인 함수에 대한 접근을 화이트리스트 필터를 통해 제한할 수 있기 때문입니다.
> 예를 들어, muon 플러그인의 함수를 호출할 수 있는 것은, 당신이 작성한 `myfoobar.ts` 파일과 `foobar` NPM 패키지뿐입니다. 그렇기 때문에, 다른 JavaScript 코드에서 muon 플러그인의 함수를 호출하는 것은 어려워집니다.
> 이를 통해, NPM의 공급망 공격에 대한 저항력을 높일 수 있습니다.

## muon.json 설정 읽기

플러그인은 `muon_init_plugin()`의 `muon_plugin_init_context`에서 `muon.json`의 `plugins[].config`를 참조할 수 있습니다.
`plugin_name`과 `config_entries`는 `muon_init_plugin()`이 호출되는 동안에만 유효합니다. 초기화된 후에도 사용될 값들은 플러그인 측에서 직접 복사해 주어야 합니다.
헬퍼 테이블은 기존과 같이 `context->helpers`부터 참조할 수 있으며, 플러그인 측에서도 저장할 수 있습니다.

```cpp
extern "C" const muon_plugin_metadata* muon_init_plugin(
    const muon_plugin_init_context* context) {
  const char* mode = muon_plugin_get_config_value(context, "foobar.mode");
  if (mode != NULL && strcmp(mode, "strict") == 0) {
    /* enable strict behavior */
  }
  return &metadata;
}
```

muon은 단순히 `config`을 문자열 배열로 전달할 뿐이며, 그 값의 내용은 무시됩니다.
만약 구분자로서 glob, 정규 표현식, 콤마로 구분하는 방식 등이 필요한 경우, 각 플러그인의 사양에 따라 이를 구현해야 합니다.

## muon 플러그인 함수 시그니처

muon 플러그인에서 제공되는 모든 함수들은, `Promise`을 반환하는 함수로 정의되어 있다는 점에 주의해야 합니다.
일반적으로, `Promise`을 반환하는 비동기 함수의 결과를 얻으려면, `await`를 수행해야 합니다. 이 점을 기억해두면 좋습니다.

muon의 내부 플러그인에서 제공되는 API는, `muon.d.ts`에 의해 정의된 TypeScript의 타입 정의를 포함하고 있습니다.
이는 muon 플러그인을 설치한 이후부터 사용할 수 있는 기능입니다. 따라서 TypeScript를 사용하여 코드를 작성할 경우, `muon:executor`과 같은 가상 모듈을 임포트하거나, `window.muon` 계층에서 형식 검사 기능을 활용할 수 있습니다.

![intellisense](../../images/intellisense.png)

> 참고: 모든 플러그인 함수는, 앞서 설명한 화이트리스트에 명시된 함수들만 사용할 수 있습니다.
> 하지만, `muon.d.ts`의 타입 정의는, 해당 API들이 실제로 존재한다고 가정하여 만들어진 것입니다. 따라서, 화이트리스트에 포함된 항목들이 누락될 경우, 실행 시 오류가 발생할 수 있습니다. 이 점에 유의해야 합니다.

### 플러그인 함수 프록시 해제

네이티브 플러그인 함수가 함수 객체를 반환하는 경우, JavaScript 측에서는
`MuonPluginFunctionProxy<TArgs, TResult>`으로 받아들입니다.
일반적인 플러그인 함수와 마찬가지로, 프록시를 호출할 때도 항상 `Promise`이 반환됩니다.

프록시를 사용한 후에는, `release()`을 호출해 주세요.

```typescript
// 네이티브 플러그인 함수가 함수 객체를 반환했습니다
const proxy = ...;

try {
  const result = await proxy("value");
  console.log(result);
} finally {
  // 불필요한 함수 객체를 해제합니다
  proxy.release();
}
```

프록시는 `Releaseable`을 구현하고 있으며, `release()`와 `[Symbol.dispose]()`은 동일한 해방 처리를 수행합니다.

`release()`을 호출한 후에 프록시를 호출하면, rejected `Promise`가 반환됩니다.
또한, 해방된 프록시를 다른 플러그인 함수의 인자로 전달하면, 그 인자가 유효하지 않은 오류가 발생합니다.
GC를 통해 제공되는 finalizer와, 페이지의 JavaScript 실행 컨텍스트가 종료될 때 발생하는 후처리도 해제를 돕습니다. 하지만 이 모든 것도 단지 대체적인 방법일 뿐이며, 결정적인 해제 대신에만 사용해야 합니다.

각각의 네이티브 함수에서 반환된 프록시 값들은, 같은 네이티브 함수를 나타내더라도, JavaScript 객체로서 동일한지 보장하지 않습니다.

반면, renderer에서 플러그인으로 일반적인 JavaScript 콜백을 인수로 전달하는 경우, 그 콜백에는 `release()`이나 `[Symbol.dispose]()`와 같은 값들이 추가되지 않습니다.
`MuonAdhocLibrary.getFunction()`에서 반환되는 함수도 이 프록시와는 달리, 라이브러리 자체를 `MuonAdhocLibrary.release()`에서 해제합니다.
