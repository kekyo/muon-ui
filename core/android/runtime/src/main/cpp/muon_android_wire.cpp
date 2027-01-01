/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include "muon_android_wire.h"

#include <charconv>
#include <cmath>
#include <cstring>
#include <limits>

static constexpr size_t maximum_attachments = 1024;
static constexpr size_t maximum_bytes = 64 * 1024 * 1024;

static int32_t NonnegativeInteger(yyjson_val* value) {
  if (!yyjson_is_num(value)) return -1;
  const auto number = yyjson_get_num(value);
  return number >= 0 && number <= std::numeric_limits<int32_t>::max() && number == std::trunc(number)
      ? static_cast<int32_t>(number) : -1;
}

uint32_t MuonAndroidWireId(yyjson_val* object, const char* key) {
  const auto id = NonnegativeInteger(yyjson_obj_get(object, key));
  return id > 0 ? static_cast<uint32_t>(id) : 0;
}

std::string MuonAndroidWireString(yyjson_val* object, const char* key) {
  const auto value = yyjson_obj_get(object, key);
  return yyjson_is_str(value) ? muon_internal::ReadJsonString(value) : std::string{};
}

static bool HasString(yyjson_val* object, const char* key) {
  auto value = yyjson_obj_get(object, key);
  return yyjson_is_str(value) && yyjson_get_len(value) != 0;
}

static bool CollectAttachments(yyjson_val* root, MuonAndroidWireMessage& message) {
  std::map<uint32_t, size_t> lengths;
  std::vector<yyjson_val*> todo{root};
  size_t total = 0;
  while (!todo.empty()) {
    auto node = todo.back();
    todo.pop_back();
    size_t index, count;
    yyjson_val *key, *value;
    if (yyjson_is_arr(node)) {
      yyjson_arr_foreach(node, index, count, value) { todo.push_back(value); }
    } else if (yyjson_is_obj(node)) {
      if (!yyjson_equals_str(yyjson_obj_get(node, "type"), "binary")) {
        yyjson_obj_foreach(node, index, count, key, value) { todo.push_back(value); }
        continue;
      }
      const auto attachment = NonnegativeInteger(yyjson_obj_get(node, "attachment"));
      const auto size = NonnegativeInteger(yyjson_obj_get(node, "byteLength"));
      if (yyjson_obj_size(node) != 3 || attachment < 0 || size < 0 ||
          static_cast<size_t>(size) > maximum_bytes || !lengths.emplace(attachment, size).second) {
        message.error = "Invalid Android RPC binary descriptor";
        return false;
      }
      if (lengths.size() > maximum_attachments) {
        message.error = "Too many Android RPC binary attachments";
        return false;
      }
      total += static_cast<size_t>(size);
      if (total > maximum_bytes) {
        message.error = "Android RPC binary attachments exceed the size limit";
        return false;
      }
    }
  }
  for (const auto& [index, size] : lengths) {
    if (index != message.attachments.size()) {
      message.error = "Android RPC binary attachments are not contiguous";
      return false;
    }
    message.attachments.push_back({nullptr, 0, size});
  }
  return true;
}

std::optional<MuonAndroidWireMessage> MuonAndroidWireInbox::Text(std::string_view input) {
  MuonAndroidWireMessage message;
  message.document.reset(yyjson_read(input.data(), input.size(), YYJSON_READ_NOFLAG));
  auto root = yyjson_doc_get_root(message.document.get());
  if (MuonAndroidWireId(root, "version") != 1) return {};
  message.call_id = MuonAndroidWireId(root, "callId");
  auto type = yyjson_obj_get(root, "type");
  yyjson_val* values = nullptr;
  if (yyjson_equals_str(type, "call")) {
    values = yyjson_obj_get(root, "arguments");
    if (!message.call_id || !yyjson_is_arr(values)) return {};
    if (yyjson_equals_str(yyjson_obj_get(root, "callKind"), "plugin-proxy")) {
      if (!MuonAndroidWireId(root, "proxyId") || !HasString(root, "leaseToken")) return {};
    } else if (!HasString(root, "functionPath")) return {};
  } else if (yyjson_equals_str(type, "renderer-function-result")) {
    message.kind = MuonAndroidWireKind::RendererResult;
    auto success = yyjson_obj_get(root, "success");
    if (!message.call_id || !yyjson_is_bool(success)) return {};
    if (!yyjson_get_bool(success)) {
      pending_.erase({message.kind, message.call_id});
      message.error = MuonAndroidWireString(root, "error");
      if (message.error.empty()) message.error = "Renderer function failed";
      return message;
    }
    // An omitted value represents undefined for a void renderer callback.
    values = yyjson_obj_get(root, "value");
  } else if (yyjson_equals_str(type, "cancel") && message.call_id) {
    message.kind = MuonAndroidWireKind::Cancel;
    pending_.erase({MuonAndroidWireKind::Call, message.call_id});
    return message;
  } else if (yyjson_equals_str(type, "plugin-proxy-release") && MuonAndroidWireId(root, "proxyId") &&
             HasString(root, "leaseToken")) {
    message.kind = MuonAndroidWireKind::ReleaseProxy;
    return message;
  } else if (yyjson_equals_str(type, "release")) {
    message.kind = MuonAndroidWireKind::Release;
    Clear();
    return message;
  } else return {};

  const auto key = std::make_pair(message.kind, message.call_id);
  // A failed ID must not dispatch later when the original attachments arrive.
  if (pending_.erase(key)) {
    message.error = "Duplicate Android RPC call id";
    return message;
  }
  if (!CollectAttachments(values, message) || message.attachments.empty()) return message;
  const auto remaining = message.attachments.size();
  pending_.emplace(key, Pending{std::move(message), remaining});
  return {};
}

static uint32_t ReadBigEndian32(const uint8_t* bytes) {
  return (static_cast<uint32_t>(bytes[0]) << 24) | (static_cast<uint32_t>(bytes[1]) << 16) |
         (static_cast<uint32_t>(bytes[2]) << 8) | bytes[3];
}

std::optional<MuonAndroidWireMessage> MuonAndroidWireInbox::Binary(
    std::span<const uint8_t, kMuonAndroidWireHeaderSize> frame, size_t payload_size,
    const std::function<bool(void*)>& read_payload) {
  if (std::memcmp(frame.data(), "MRPC", 4) ||
      frame[4] != 1 || (frame[5] != 1 && frame[5] != 4) || frame[6] || frame[7]) return {};
  const auto kind = frame[5] == 1 ? MuonAndroidWireKind::Call : MuonAndroidWireKind::RendererResult;
  const auto found = pending_.find({kind, ReadBigEndian32(frame.data() + 8)});
  if (found == pending_.end()) return {};
  auto& pending = found->second;
  const auto index = ReadBigEndian32(frame.data() + 12);
  if (index >= pending.message.attachments.size()) return {};
  auto& part = pending.message.attachments[index];
  if (part.storage || part.size != payload_size) return {};
  auto storage = CreateMuonRpcOwnedBuffer(part.size);
  if (part.size && !read_payload(storage->GetData())) return {};
  part.storage = std::move(storage);
  if (--pending.remaining != 0) return {};
  auto message = std::move(pending.message);
  pending_.erase(found);
  return message;
}

void MuonAndroidWireInbox::Clear() { pending_.clear(); }

template<class Integer>
static bool ReadInteger(yyjson_val* node, Integer& value) {
  const auto number = yyjson_get_num(node);
  if (!yyjson_is_num(node) || !std::isfinite(number) || std::trunc(number) != number ||
      number < std::numeric_limits<Integer>::lowest() || number > std::numeric_limits<Integer>::max()) return false;
  value = static_cast<Integer>(number);
  return true;
}

template<class Integer>
static bool ReadDecimalString(yyjson_val* node, Integer& value) {
  const auto start = yyjson_get_str(node);
  if (!start || !yyjson_get_len(node)) return false;
  const auto end = start + yyjson_get_len(node);
  auto result = std::from_chars(start, end, value);
  return result.ec == std::errc{} && result.ptr == end;
}

bool MuonAndroidDecodeWireValue(yyjson_val* node, const MuonTypeMetadata& type,
                                const MuonRpcOwner& owner, const std::vector<MuonRpcBinary>& attachments,
                                MuonRpcValue& value) {
  value.type = type;
  if (!node || yyjson_is_null(node)) {
    value.is_null = type.type == MUON_TYPE_STRING || type.type == MUON_TYPE_FUNCTION;
    return value.is_null || type.type == MUON_TYPE_VOID || type.type == MUON_TYPE_POINTER;
  }
  const auto number = yyjson_get_num(node);
  switch (type.type) {
    case MUON_TYPE_BOOL:
      value.bool_value = yyjson_get_bool(node);
      return yyjson_is_bool(node);
    case MUON_TYPE_I8: return ReadInteger(node, value.i8_value);
    case MUON_TYPE_U8: return ReadInteger(node, value.u8_value);
    case MUON_TYPE_I16: return ReadInteger(node, value.i16_value);
    case MUON_TYPE_U16: return ReadInteger(node, value.u16_value);
    case MUON_TYPE_I32: return ReadInteger(node, value.i32_value);
    case MUON_TYPE_U32: return ReadInteger(node, value.u32_value);
    case MUON_TYPE_I64: return ReadDecimalString(node, value.i64_value);
    case MUON_TYPE_U64: return ReadDecimalString(node, value.u64_value);
    case MUON_TYPE_F32:
      if (!yyjson_is_num(node) || !std::isfinite(number) || std::abs(number) > std::numeric_limits<float>::max())
        return false;
      value.f32_value = static_cast<float>(number);
      return true;
    case MUON_TYPE_F64:
      value.f64_value = number;
      return yyjson_is_num(node) && std::isfinite(number);
    case MUON_TYPE_POINTER:
      if (!yyjson_is_num(node) || number < 0 || std::trunc(number) != number ||
          number >= std::ldexp(1.0, std::numeric_limits<uintptr_t>::digits)) return false;
      value.pointer_value = static_cast<uintptr_t>(number);
      return true;
    case MUON_TYPE_STRING:
      if (!yyjson_is_str(node)) return false;
      value.string_value = muon_internal::ReadJsonString(node);
      return value.string_value.find('\0') == std::string::npos;
    case MUON_TYPE_BUFFER_VIEW: {
      if (!yyjson_equals_str(yyjson_obj_get(node, "type"), "binary")) return false;
      const auto index = NonnegativeInteger(yyjson_obj_get(node, "attachment"));
      if (index < 0 || static_cast<size_t>(index) >= attachments.size()) return false;
      value.binary = attachments[index];
      return IsValidMuonRpcBinary(value.binary);
    }
    case MUON_TYPE_FUNCTION: {
      if (!yyjson_equals_str(yyjson_obj_get(node, "type"), "function")) return false;
      value.function.type = type;
      const auto kind = yyjson_obj_get(node, "kind");
      if (yyjson_equals_str(kind, "renderer-source")) {
        // The bootstrap is installed once per WebView. Bind its callback
        // references to the native owner of the current document.
        value.function.kind = MuonRpcFunctionKind::RendererSource;
        value.function.renderer_context_id = owner.context_id;
        value.function.function_id = MuonAndroidWireId(node, "functionId");
        return static_cast<int32_t>(MuonAndroidWireId(node, "rendererContextId")) == owner.browser_id &&
               value.function.function_id > 0;
      }
      if (!yyjson_equals_str(kind, "plugin-proxy")) return false;
      value.function.kind = MuonRpcFunctionKind::PluginProxy;
      value.function.proxy_id = MuonAndroidWireId(node, "proxyId");
      value.function.lease_token = MuonAndroidWireString(node, "leaseToken");
      return value.function.proxy_id && !value.function.lease_token.empty();
    }
    default: return false;
  }
}
