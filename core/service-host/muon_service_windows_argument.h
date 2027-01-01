/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once
#include <string>

/** @param argument One Windows program argument. @returns Escaped text for CreateProcessW. */
inline std::wstring QuoteMuonServiceWindowsArgument(const std::wstring& argument) {
  std::wstring result = L"\"";
  size_t backslashes = 0;
  for (const auto character : argument) {
    if (character == L'\\') { ++backslashes; continue; }
    result.append(character == L'"' ? backslashes * 2 + 1 : backslashes, L'\\');
    result.push_back(character);
    backslashes = 0;
  }
  result.append(backslashes * 2, L'\\');
  result.push_back(L'"');
  return result;
}
