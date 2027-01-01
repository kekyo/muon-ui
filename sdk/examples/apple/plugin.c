/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "muon_plugin_api.h"
#include <stddef.h>

#ifdef MUON_SAMPLE_ECHO
#define SAMPLE_NAMESPACE "muon.echo"
#define SAMPLE_FUNCTION "echo"
#else
#define SAMPLE_NAMESPACE "muon.counter"
#define SAMPLE_FUNCTION "increment"
#endif

MUON_PLUGIN_CATALOG(SAMPLE_NAMESPACE "." SAMPLE_FUNCTION);

static void invoke(muon_completion_func completion, int32_t input) {
#ifdef MUON_SAMPLE_ECHO
  const int32_t result = input;
#else
  const int32_t result = input == INT32_MAX ? INT32_MIN : input + 1;
#endif
  completion(&result, NULL);
}

static const muon_type_descriptor i32 = {MUON_TYPE_I32, NULL};
static const muon_plugin_function_metadata method = {
    SAMPLE_FUNCTION, (muon_native_function)invoke, {1, &i32, &i32}, NULL};
static const muon_plugin_function_metadata* const methods[] = {&method, NULL};
static const muon_plugin_namespace entry = {SAMPLE_NAMESPACE, NULL, methods};
static const muon_plugin_namespace* const namespaces[] = {&entry, NULL};
static const muon_plugin_metadata metadata = {namespaces, NULL, NULL};

/** Returns static metadata for one independent sample plugin. */
MUON_PLUGIN_EXPORT const muon_plugin_metadata* muon_init_plugin(
    const muon_plugin_init_context* context) {
  (void)context;
  return &metadata;
}
