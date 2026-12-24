cmake_minimum_required(VERSION 3.21)

include("${CMAKE_CURRENT_LIST_DIR}/cef_api_hash.cmake")

# The order of generated #if branches is not part of the CEF API.
set(header "${CMAKE_CURRENT_BINARY_DIR}/test-cef-versions.h")
file(WRITE "${header}" [=[
#if defined(OS_LINUX)
#define CEF_API_HASH_147000 "ffffffffffffffffffffffffffffffffffffffff"
#define CEF_API_HASH_14700 "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
#elif defined(OS_WIN)
#define CEF_API_HASH_14700 "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
#elif defined(OS_MAC)
#define CEF_API_HASH_14700 "cccccccccccccccccccccccccccccccccccccccc"
#endif
]=])

foreach(pair IN ITEMS "linux-amd64;a" "windows-amd64;b" "macos-arm64;c" "macos-amd64;c")
  list(GET pair 0 target)
  list(GET pair 1 digit)
  string(REPEAT "${digit}" 40 expected)
  muon_cef_api_hash("${header}" "${target}" 14700 actual)
  if(NOT actual STREQUAL expected)
    message(FATAL_ERROR "Wrong API hash for ${target}: ${actual}")
  endif()
endforeach()
file(REMOVE "${header}")
