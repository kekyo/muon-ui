/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "muon_plugin_api.h"

#include <map>
#include <string>
#include <utility>

// A request and a test observer can arrive in either order on the plugin dispatcher.
struct Pending {
  muon_completion_func completion = nullptr;
  std::string owner;

  void finish(const char* value, const char* error) {
    const auto reply = std::exchange(completion, nullptr);
    owner.clear();
    if (reply) reply(value ? &value : nullptr, error);
  }
};

struct Attachment {
  bool granted = false;
  Pending request;
  Pending observer;
};

static std::map<std::string, Attachment> connections;
static uint64_t next_id = 1;

static Attachment* find_attachment(const char* id, muon_completion_func reply) {
  const auto found = id ? connections.find(id) : connections.end();
  if (found != connections.end()) return &found->second;
  reply(nullptr, "permission_target_gone");
  return nullptr;
}

static void invalidate(Attachment& device) {
  device.request.finish(nullptr, "permission_target_gone");
  device.observer.finish(nullptr, "permission_target_gone");
}

static void reset_connections() {
  for (auto& entry : connections) invalidate(entry.second);
  connections.clear();
  for (int i = 0; i < 2; ++i) {
    connections.try_emplace("attachment-" + std::to_string(next_id++));
  }
}

static void reset(muon_completion_func reply) {
  reset_connections();
  reply(nullptr, nullptr);
}

static void list(muon_completion_func reply) {
  std::string json = "[";
  for (const auto& entry : connections) {
    if (json.size() > 1) json += ',';
    json += '"' + entry.first + '"';
  }
  json += ']';
  const auto* value = json.c_str();
  reply(&value, nullptr);
}

static void get_state(muon_completion_func reply, const char* id) {
  const auto* device = find_attachment(id, reply);
  if (!device) return;
  const char* value = device->granted ? "granted" : "denied";
  reply(&value, nullptr);
}

static void request(muon_completion_func reply, const char* owner, const char* id) {
  auto* device = find_attachment(id, reply);
  if (!device) return;
  if (device->granted) {
    const char* value = "granted";
    reply(&value, nullptr);
  } else if (device->request.completion) {
    reply(nullptr, "permission_request_pending");
  } else {
    device->request = {reply, owner};
    device->observer.finish(nullptr, nullptr);
  }
}

static void wait_for_request(muon_completion_func reply, const char* owner, const char* id) {
  auto* device = find_attachment(id, reply);
  if (!device) return;
  if (device->request.completion) reply(nullptr, nullptr);
  else if (device->observer.completion) reply(nullptr, "observer_pending");
  else device->observer = {reply, owner};
}

static void grant(muon_completion_func reply, const char* id) {
  auto* device = find_attachment(id, reply);
  if (!device) return;
  if (!device->request.completion) {
    reply(nullptr, "no_pending_request");
    return;
  }
  device->granted = true;
  device->request.finish("granted", nullptr);
  reply(nullptr, nullptr);
}

static void detach(muon_completion_func reply, const char* id) {
  if (!find_attachment(id, reply)) return;
  auto device = connections.extract(id);
  invalidate(device.mapped());
  reply(nullptr, nullptr);
}

static void release_page(const char* owner) {
  for (auto& entry : connections) {
    auto& device = entry.second;
    if (device.request.owner == owner) device.request.finish(nullptr, "permission_request_interrupted");
    if (device.observer.owner == owner) device.observer.finish(nullptr, "permission_request_interrupted");
  }
}

static void stop(muon_plugin_stop_completion done, void* user_data) {
  for (auto& entry : connections) invalidate(entry.second);
  connections.clear();
  done(user_data);
}

static const muon_type_descriptor text = {MUON_TYPE_STRING, nullptr};
static const muon_type_descriptor nothing = {MUON_TYPE_VOID, nullptr};
static const muon_plugin_function_metadata state_method = {
    "getState", reinterpret_cast<muon_native_function>(get_state), {1, &text, &text}, nullptr};
static const muon_plugin_function_metadata request_method = {
    "request", reinterpret_cast<muon_native_function>(request), {MUON_RENDERER_SCOPED_ARGS(1), &text, &text}, nullptr};
static const muon_plugin_function_metadata list_method = {
    "list", reinterpret_cast<muon_native_function>(list), {0, nullptr, &text}, nullptr};
static const muon_plugin_function_metadata reset_method = {
    "reset", reinterpret_cast<muon_native_function>(reset), {0, nullptr, &nothing}, nullptr};
static const muon_plugin_function_metadata wait_method = {
    "waitForRequest", reinterpret_cast<muon_native_function>(wait_for_request),
    {MUON_RENDERER_SCOPED_ARGS(1), &text, &nothing}, nullptr};
static const muon_plugin_function_metadata grant_method = {
    "grant", reinterpret_cast<muon_native_function>(grant), {1, &text, &nothing}, nullptr};
static const muon_plugin_function_metadata detach_method = {
    "detach", reinterpret_cast<muon_native_function>(detach), {1, &text, &nothing}, nullptr};
static const muon_plugin_function_metadata* const operations[] = {&state_method, &request_method, nullptr};
static const muon_plugin_function_metadata* const controls[] = {
    &list_method, &reset_method, &wait_method, &grant_method, &detach_method, nullptr};
static const muon_plugin_namespace permissions = {"muon.permissions.attachments", nullptr, operations};
static const muon_plugin_namespace test = {"muon.test.attachments", nullptr, controls};
static const muon_plugin_namespace* const namespaces[] = {&permissions, &test, nullptr};
static const muon_plugin_metadata metadata = {namespaces, stop, release_page};

/** Registers the simulated attachment provider and its test controls. */
extern "C" const muon_plugin_metadata* muon_init_plugin(const muon_plugin_init_context*) {
  reset_connections();
  return &metadata;
}
