/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "quickjs/muon_quickjs_bytecode.h"
#include <quickjs.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

/* Compilation resolves imports but must never load a native library. */
static int placeholder(JSContext* context, JSModuleDef* module) {
  (void)module;
  JS_ThrowInternalError(context, "Unexpected evaluation during compilation");
  return -1;
}

static JSModuleDef* resolve(JSContext* context, const char* name, void* opaque) {
  for (char** allowed = opaque; *allowed; ++allowed) {
    if (strcmp(*allowed, name) == 0)
      return JS_NewCModule(context, name, placeholder);
  }
  JS_ThrowReferenceError(context, "Module '%s' is not allowed", name);
  return NULL;
}

static int report_exception(JSContext* context) {
  JSValue error = JS_GetException(context);
  JSValue stack = JS_GetPropertyStr(context, error, "stack");
  const char* message = JS_ToCString(context, error);
  const char* location = JS_IsString(stack) ? JS_ToCString(context, stack) : NULL;
  fprintf(stderr, "%s\n%s", message ? message : "QuickJS compilation failed", location ? location : "");
  JS_FreeCString(context, location);
  JS_FreeCString(context, message);
  JS_FreeValue(context, stack);
  JS_FreeValue(context, error);
  return EXIT_FAILURE;
}

static int compile(JSContext* context, const char* name, const char* source, size_t length) {
  JSValue module = JS_Eval(context, source, length, name,
      JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
  if (JS_IsException(module)) return report_exception(context);
  size_t size = 0;
  uint8_t* bytes = JS_WriteObject(context, &size, module, JS_WRITE_OBJ_BYTECODE);
  JS_FreeValue(context, module);
  if (!bytes) return report_exception(context);
  int result = EXIT_FAILURE;
  if (size > MUON_QBC_LIMIT - MUON_QBC_HEADER_SIZE) {
    fprintf(stderr, "QuickJS bytecode exceeds 8 MiB\n");
  } else {
    const uint32_t checksum = muon_qbc_checksum(bytes, size);
    if (fwrite(MUON_QBC_PREFIX, 1, MUON_QBC_PREFIX_SIZE, stdout) == MUON_QBC_PREFIX_SIZE &&
        fwrite(&checksum, sizeof(checksum), 1, stdout) == 1 &&
        fwrite(bytes, 1, size, stdout) == size && fflush(stdout) == 0)
      result = EXIT_SUCCESS;
    else
      fprintf(stderr, "Unable to write QuickJS bytecode\n");
  }
  js_free(context, bytes);
  return result;
}

/** Reads a validated ES module from stdin and emits one binary service bundle. */
int main(int argc, char** argv) {
  if (argc < 2) {
    fprintf(stderr, "Usage: muon-quickjs-compiler <filename> [allowed module ...]\n");
    return EXIT_FAILURE;
  }
#ifdef _WIN32
  if (_setmode(_fileno(stdin), _O_BINARY) == -1 || _setmode(_fileno(stdout), _O_BINARY) == -1) {
    fprintf(stderr, "Unable to use binary streams\n");
    return EXIT_FAILURE;
  }
#endif
  char* source = malloc(MUON_QBC_LIMIT + 1);
  if (!source) {
    fprintf(stderr, "Unable to allocate QuickJS input buffer\n");
    return EXIT_FAILURE;
  }
  size_t length = fread(source, 1, MUON_QBC_LIMIT + 1, stdin);
  if (ferror(stdin) || length > MUON_QBC_LIMIT) {
    fprintf(stderr, "Unable to read JavaScript input (limit 8 MiB)\n");
    free(source);
    return EXIT_FAILURE;
  }
  source[length] = '\0';
  JSRuntime* runtime = JS_NewRuntime();
  JSContext* context = runtime ? JS_NewContext(runtime) : NULL;
  int result = EXIT_FAILURE;
  if (context) {
    JS_SetModuleLoaderFunc(runtime, NULL, resolve, argv + 2);
    JS_SetStripInfo(runtime, JS_STRIP_SOURCE);
    result = compile(context, argv[1], source, length);
    JS_FreeContext(context);
  } else {
    fprintf(stderr, "Unable to initialize QuickJS\n");
  }
  if (runtime) JS_FreeRuntime(runtime);
  free(source);
  return result;
}
