/* C99 counterpart to sqlite.ts. The host copies every request before returning. */
#include "muon_service_api.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct notes {
  const muon_service_io* io;
  char db[32];
  const muon_service_signal* signal;
  muon_service_start_completion started;
  muon_service_stop_completion stopped;
  void* data;
} notes;

typedef struct invocation {
  int reading;
  muon_service_result_completion complete;
  void* data;
} invocation;

static void closed(void* data, const muon_service_io_result* result) {
  notes* state = data;
  (void)result;
  state->stopped(state->data);
  free(state);
}

static void stop(void* data, const muon_service_stop_info* info, muon_service_stop_completion complete, void* target) {
  notes* state = data;
  state->stopped = complete;
  state->data = target;
  char json[64];
  snprintf(json, sizeof(json), "{\"db\":\"%s\"}", state->db);
  const muon_service_io_request request = {MUON_SERVICE_ABI_VERSION, sizeof(request), MUON_SERVICE_SQLITE_CLOSE,
      json, NULL, 0, info->signal};
  state->io->request(state->io->user_data, &request, closed, state);
}

static void returned(void* data, const muon_service_io_result* result) {
  invocation* call = data;
  if (result->code) {
    const muon_service_error error = {result->code, result->message};
    call->complete(call->data, NULL, &error);
  } else {
    muon_service_value value = {0};
    if (call->reading) {
      /* This SELECT returns exactly one BLOB and no other binary columns. */
      value.kind = MUON_SERVICE_VALUE_BYTES;
      value.data.bytes_value = (muon_service_bytes){result->body, result->body_size};
    }
    call->complete(call->data, &value, NULL);
  }
  free(call);
}

static void invoke(void* data, const muon_service_call_context* context, const char* method,
    const muon_service_value* args, size_t count, muon_service_result_completion complete, void* target) {
  (void)count;
  notes* state = data;
  invocation* call = malloc(sizeof(*call));
  if (!call) {
    const muon_service_error error = {"resource-exhausted", "Allocation failed"};
    complete(target, NULL, &error);
    return;
  }
  call->reading = strcmp(method, "get") == 0;
  call->complete = complete;
  call->data = target;
  char json[256];
  muon_service_bytes bytes = {NULL, 0};
  if (call->reading) {
    snprintf(json, sizeof(json), "{\"db\":\"%s\",\"sql\":\"SELECT payload FROM notes WHERE id=1\",\"first\":true}", state->db);
  } else {
    bytes = args[0].data.bytes_value;
    snprintf(json, sizeof(json), "{\"db\":\"%s\",\"sql\":\"INSERT OR REPLACE INTO notes VALUES(1,?)\","
        "\"params\":[{\"bytes\":[0,%zu]}]}", state->db, bytes.size);
  }
  const muon_service_io_request request = {MUON_SERVICE_ABI_VERSION, sizeof(request),
      call->reading ? MUON_SERVICE_SQLITE_QUERY : MUON_SERVICE_SQLITE_EXECUTE, json, bytes.data, bytes.size, context->signal};
  state->io->request(state->io->user_data, &request, returned, call);
}

static void cancel(void* state, uint64_t id) { (void)state; (void)id; }

static void initialized(void* data, const muon_service_io_result* result) {
  notes* state = data;
  if (result->code) {
    state->started(state->data, NULL, result->message);
    free(state);
    return;
  }
  const muon_service_instance instance = {state, stop, invoke, cancel};
  state->started(state->data, &instance, NULL);
}

static void opened(void* data, const muon_service_io_result* result) {
  notes* state = data;
  const char* db = result->code ? NULL : result->string_field(result->fields, "db");
  if (!db || strlen(db) >= sizeof(state->db)) {
    state->started(state->data, NULL, result->code ? result->message : "Missing connection");
    free(state);
    return;
  }
  /* Copy borrowed metadata before leaving the callback. */
  memcpy(state->db, db, strlen(db) + 1);
  char json[256];
  snprintf(json, sizeof(json), "{\"db\":\"%s\",\"sql\":\"CREATE TABLE IF NOT EXISTS notes("
      "id INTEGER PRIMARY KEY, payload BLOB NOT NULL)\"}", state->db);
  const muon_service_io_request request = {MUON_SERVICE_ABI_VERSION, sizeof(request),
      MUON_SERVICE_SQLITE_EXECUTE, json, NULL, 0, state->signal};
  state->io->request(state->io->user_data, &request, initialized, state);
}

static void start(const muon_service_context* context, muon_service_start_completion complete, void* data) {
  notes* state = calloc(1, sizeof(*state));
  if (!state) { complete(data, NULL, "Allocation failed"); return; }
  state->io = context->io;
  state->signal = context->signal;
  state->started = complete;
  state->data = data;
  const muon_service_io_request request = {MUON_SERVICE_ABI_VERSION, sizeof(request),
      MUON_SERVICE_SQLITE_OPEN, "{\"name\":\"notes\"}", NULL, 0, context->signal};
  state->io->request(state->io->user_data, &request, opened, state);
}

/** @return The generation-independent service descriptor. */
MUON_PLUGIN_EXPORT const muon_service_factory* muon_get_service_factory(void) {
  static const muon_service_factory factory = {MUON_SERVICE_ABI_VERSION, start,
      "{\"schemaVersion\":1,\"methods\":{\"get\":{\"parameters\":[],\"returns\":\"bytes\",\"errors\":[]},"
      "\"set\":{\"parameters\":[\"bytes\"],\"returns\":\"void\",\"errors\":[]}},\"events\":{}}"};
  return &factory;
}
