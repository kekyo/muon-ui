/* All Muon targets provide these standard headers. Let yyjson select its
 * standard types even when Cppcheck analyzes it without a compiler sysroot. */
#define YYJSON_HAS_STDINT_H 1
#define YYJSON_HAS_STDBOOL_H 1
