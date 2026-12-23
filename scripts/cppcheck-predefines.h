/* All Muon targets provide these standard headers. Let yyjson select its
 * standard types even when Cppcheck analyzes it without a compiler sysroot. */
#define YYJSON_HAS_STDINT_H 1
#define YYJSON_HAS_STDBOOL_H 1

/* Actual builds supply the QuickJS profile version and absolute fixture paths.
 * Cppcheck only needs the string literal types for adjacent string tokens. */
#define MUON_QUICKJS_VERSION "YYYY-MM-DD"
#define MUON_TEST_DIR "."
#define MUON_SOURCE_DIR "."
