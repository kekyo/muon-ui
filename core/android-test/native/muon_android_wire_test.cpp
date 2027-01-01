/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "muon_android_wire.h"
#include <array>
#include <cassert>
#include <cstdio>
#include <limits>

int main() {
  MuonAndroidWireInbox inbox;
  const auto frame = [&](uint8_t kind, uint8_t index, uint8_t value) {
    const std::array<uint8_t, kMuonAndroidWireHeaderSize> header{'M','R','P','C',1,kind,0,0,0,0,0,9,0,0,0,index};
    return inbox.Binary(header, 1, [value](void* target) {
      *static_cast<uint8_t*>(target) = value;
      return true;
    });
  };
  const std::string call =
      R"({"version":1,"type":"call","callId":9,"functionPath":"sample.read","arguments":[)"
      R"({"type":"binary","attachment":0,"byteLength":1},{"type":"binary","attachment":1,"byteLength":1}]})";
  assert(!inbox.Text(call));
  assert(!frame(1, 1, 22));
  assert(!frame(1, 1, 99));
  const auto complete = frame(1, 0, 11);
  assert(complete && complete->kind == MuonAndroidWireKind::Call);
  assert(complete->attachments.size() == 2);
  assert(*static_cast<uint8_t*>(GetMuonRpcBinaryData(complete->attachments[0])) == 11);
  assert(*static_cast<uint8_t*>(GetMuonRpcBinaryData(complete->attachments[1])) == 22);

  const auto invalid = inbox.Text(R"({"version":1,"type":"call","callId":8,"functionPath":"sample.read",
      "arguments":[{"nested":{"type":"binary","attachment":1,"byteLength":0}}]})");
  assert(invalid && !invalid->error.empty());
  const std::string prefix = R"({"version":1,"type":"call","callId":9,"functionPath":"sample.read","arguments":[)";
  const auto bad = [&](std::string descriptors) {
    const auto message = inbox.Text(prefix + descriptors + "]}");
    return message && !message->error.empty();
  };
  const std::string first = R"({"type":"binary","attachment":0,"byteLength":0})";
  assert(bad(first + "," + first));
  assert(bad(R"({"type":"binary","attachment":0,"byteLength":67108865})"));
  assert(bad(R"({"type":"binary","attachment":0,"byteLength":67108864},{"type":"binary","attachment":1,"byteLength":1})"));
  auto many = first;
  for (int i = 1; i <= 1024; ++i) {
    many += R"(,{"type":"binary","attachment":)" + std::to_string(i) + R"(,"byteLength":0})";
  }
  assert(bad(many));
  assert(!inbox.Text(call));
  assert(inbox.Text(R"({"version":1,"type":"cancel","callId":9})"));
  assert(!frame(1, 0, 22));
  assert(!frame(1, 1, 33));
  assert(!inbox.Text(R"({"version":1,"type":"renderer-function-result","callId":9,"success":true,
      "value":{"type":"binary","attachment":0,"byteLength":1}})"));
  assert(!frame(1, 0, 12));
  const auto callback = frame(4, 0, 12);
  assert(callback && callback->kind == MuonAndroidWireKind::RendererResult);
  assert(!inbox.Text(call));
  assert(inbox.Text(R"({"version":1,"type":"release"})"));
  assert(!frame(1, 0, 22));
  assert(!inbox.Text(call));
  const auto repeated = inbox.Text(call);
  assert(repeated && !repeated->error.empty());
  assert(!frame(1, 0, 11));
  assert(!frame(1, 1, 22));
  const auto callback_text = R"({"version":1,"type":"renderer-function-result","callId":9,"success":true,
      "value":{"type":"binary","attachment":0,"byteLength":1}})";
  assert(!inbox.Text(callback_text));
  const auto repeated_result = inbox.Text(callback_text);
  assert(repeated_result && !repeated_result->error.empty());
  assert(!frame(4, 0, 12));

  const auto typed = inbox.Text(prefix + R"("18446744073709551615",128,{"type":"function","kind":"renderer-source","functionId":2,"rendererContextId":17}]})");
  assert(typed);
  const auto args = yyjson_obj_get(yyjson_doc_get_root(typed->document.get()), "arguments");
  MuonRpcOwner owner;
  owner.browser_id = 17;
  owner.context_id = 27;
  MuonRpcValue large, narrow, callback_ref;
  assert(MuonAndroidDecodeWireValue(yyjson_arr_get(args, 0), CreateMuonPrimitiveType(MUON_TYPE_U64),
                                    owner, {}, large));
  assert(large.u64_value == std::numeric_limits<uint64_t>::max());
  assert(!MuonAndroidDecodeWireValue(yyjson_arr_get(args, 1), CreateMuonPrimitiveType(MUON_TYPE_I8),
                                     owner, {}, narrow));
  assert(MuonAndroidDecodeWireValue(yyjson_arr_get(args, 2), CreateMuonPrimitiveType(MUON_TYPE_FUNCTION),
                                    owner, {}, callback_ref));
  assert(callback_ref.function.renderer_context_id == 27 && callback_ref.function.function_id == 2);
  owner.browser_id = 18;
  assert(!MuonAndroidDecodeWireValue(yyjson_arr_get(args, 2), CreateMuonPrimitiveType(MUON_TYPE_FUNCTION),
                                     owner, {}, callback_ref));
  std::puts("Android RPC wire dispatches complete messages for the current document");
}
