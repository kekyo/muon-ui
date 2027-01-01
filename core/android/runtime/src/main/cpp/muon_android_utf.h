/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once
#include <string>
#include <string_view>

/**
 * Encodes Java UTF-16 code units as standard, length-preserving UTF-8.
 * @param value UTF-16 input, including embedded NUL.
 * @returns Standard UTF-8 rather than JNI Modified UTF-8.
 * @throws std::invalid_argument For unpaired surrogates.
 */
std::string MuonAndroidEncodeUtf8(std::u16string_view value);

/**
 * Decodes standard UTF-8 for a Java string.
 * @param value Length-delimited UTF-8 input, including embedded NUL.
 * @returns UTF-16 code units with surrogate pairs for supplementary characters.
 * @throws std::invalid_argument For malformed or noncanonical UTF-8.
 */
std::u16string MuonAndroidDecodeUtf8(std::string_view value);

/** Validates standard UTF-8 without allocating a UTF-16 representation.
 * @param value Length-delimited bytes, including embedded NUL.
 * @throws std::invalid_argument For malformed or noncanonical UTF-8. */
void MuonAndroidValidateUtf8(std::string_view value);
