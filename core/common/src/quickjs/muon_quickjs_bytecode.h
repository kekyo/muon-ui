/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once
#include <stddef.h>
#include <stdint.h>

/* The supported desktop and Android ABIs are little-endian. The ASCII prefix
 * identifies the container and the exact engine, followed by a 32-bit checksum
 * and one JS_WriteObject module. This only detects accidental corruption.
 * QuickJS bytecode must always come from a trusted application build. */
#define MUON_QBC_PREFIX "muon-qbc-1:" MUON_QUICKJS_VERSION "\n"
#define MUON_QBC_PREFIX_SIZE (sizeof(MUON_QBC_PREFIX) - 1)
#define MUON_QBC_HEADER_SIZE (MUON_QBC_PREFIX_SIZE + sizeof(uint32_t))
#define MUON_QBC_LIMIT (8u * 1024u * 1024u)

/** Computes the FNV-1a checksum of the serialized module payload. */
static inline uint32_t muon_qbc_checksum(const uint8_t* bytes, size_t length) {
  uint32_t result = UINT32_C(2166136261);
  for (size_t i = 0; i < length; ++i)
    result = (result ^ bytes[i]) * UINT32_C(16777619);
  return result;
}
