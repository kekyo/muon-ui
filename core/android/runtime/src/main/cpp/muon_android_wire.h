/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once

#include "muon_json_helpers.h"
#include "rpc/muon_rpc.h"
#include <functional>
#include <map>
#include <optional>
#include <span>

/** MRPC fixed header, including the message and attachment identifiers. */
inline constexpr size_t kMuonAndroidWireHeaderSize = 16;

enum class MuonAndroidWireKind { Call, RendererResult, Cancel, ReleaseProxy, Release };

/** A complete WebView envelope. The document owns the strings and argument nodes until dispatch. */
struct MuonAndroidWireMessage {
  MuonAndroidWireKind kind = MuonAndroidWireKind::Call;
  uint32_t call_id = 0;
  muon_internal::MuonJsonDocument document;
  std::vector<MuonRpcBinary> attachments;
  std::string error;
};

/** Collects the two inbound MRPC frame types for one WebView document. */
class MuonAndroidWireInbox {
 public:
  /** Parses a text envelope and returns it once all required attachments are available. */
  std::optional<MuonAndroidWireMessage> Text(std::string_view input);
  /** Accepts a frame and copies its payload directly into owned RPC storage after checking its header. */
  std::optional<MuonAndroidWireMessage> Binary(std::span<const uint8_t, kMuonAndroidWireHeaderSize> header,
                                               size_t payload_size,
                                               const std::function<bool(void*)>& read_payload);
  /** Drops partial calls and callback results when the document's owner is released. */
  void Clear();

 private:
  struct Pending {
    MuonAndroidWireMessage message;
    size_t remaining;
  };
  std::map<std::pair<MuonAndroidWireKind, uint32_t>, Pending> pending_;
};

/** Returns the UTF-8 bytes of a string member, or an empty string for other JSON values. */
std::string MuonAndroidWireString(yyjson_val* object, const char* key);
/** Returns a positive signed-32-bit protocol identifier, or zero for an invalid member. */
uint32_t MuonAndroidWireId(yyjson_val* object, const char* key);

/** Decodes a plugin argument or callback result against its registered ABI type and current owner. */
bool MuonAndroidDecodeWireValue(yyjson_val* node, const MuonTypeMetadata& type,
                                const MuonRpcOwner& owner, const std::vector<MuonRpcBinary>& attachments,
                                MuonRpcValue& value);
