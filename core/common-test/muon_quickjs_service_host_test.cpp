/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "services/muon_quickjs_service_host.h"
#include <cassert>
#include <deque>
#include <fstream>
#include <iostream>

static std::string ReadFixture(const char* path) {
  std::ifstream file(path, std::ios::binary);
  assert(file);
  return {std::istreambuf_iterator<char>(file), {}};
}

int main() {
  std::deque<std::function<void()>> tasks;
  std::map<uint64_t, std::function<void()>> timers;
  uint64_t next_timer = 0;
  auto failures = std::vector<std::string>{};
  auto native_drains = std::map<uint64_t, std::function<void()>>{};
  auto detached = std::vector<uint64_t>{};
  const auto post = [&](std::function<void()> task) { tasks.push_back(std::move(task)); };
  const auto pump = [&] {
    size_t turns = 0;
    while (!tasks.empty()) {
      assert(++turns < 1000);
      auto task = std::move(tasks.front());
      tasks.pop_front();
      task();
    }
  };
  MuonQuickJsServiceHost host({post,
    [&](std::chrono::milliseconds, std::function<void()> task) {
      const auto id = ++next_timer;
      timers.emplace(id, std::move(task));
      return std::function<void()>([&, id] { timers.erase(id); });
    },
    [](const std::string&, muon_log_level, const std::string&) {},
    [&](const std::string& id, uint64_t, const std::string&) { failures.push_back(id); },
    {64 * 1024 * 1024, 1024 * 1024, std::chrono::milliseconds(100)},
    std::chrono::seconds(5),
    [&](const MuonQuickJsServiceSpec& spec, uint64_t generation,
        MuonQuickJsEngine& engine, std::function<void()>,
        std::function<void(const std::string&)>) {
      if (spec.id != "extended") return MuonQuickJsServiceExtension{};
      auto* context = engine.Context();
      const auto retained = JS_NewObject(context);
      return MuonQuickJsServiceExtension{
        [](JSContext* context, const std::string& name) {
          assert(name == "muon:fixture");
          auto* module = JS_NewCModule(context, name.c_str(), [](JSContext* context, JSModuleDef* module) {
            return JS_SetModuleExport(context, module, "value", JS_NewInt32(context, 47));
          });
          assert(module && JS_AddModuleExport(context, module, "value") == 0);
          return module;
        },
        [&, context, retained, generation] {
          JS_FreeValue(context, retained);
          detached.push_back(generation);
        },
        [&, generation](std::function<void()> complete) {
          assert(detached.back() == generation);
          native_drains.emplace(generation, std::move(complete));
        }};
    }});
  const auto source = R"(
    globalThis.__muonServiceInterface = {schemaVersion:1, methods:{
      echo:{parameters:['string'],returns:'string',errors:[]},
      spin:{parameters:[],returns:'void',errors:[]}
    }, events:{}};
    let identity;
    globalThis.__muonServiceRuntime = {
      async start(input) { identity = input.id; await 0; },
      async invoke(id, method, args) {
        if (method === 'spin') {
          void (async () => { for (;;) {} })();
          return await new Promise(() => {});
        }
        await 0;
        return {status:'ok', value:identity + ':' + args[0]};
      },
      cancel() {},
      async stop() { await 0; }
    };
  )";
  int started = 0;
  for (const auto id : {"first", "second"}) {
    host.Start({id, "fixture.mjs", source, "/private", {}}, 1,
        [&](const std::string& error) { assert(error.empty()); ++started; });
  }
  assert(started == 0);
  pump();
  assert(started == 2 && !host.IsIdle());
  assert(host.Execution().describe("first", 1).methods.size() == 2);
  auto results = std::vector<MuonServiceResult>{};
  const auto collect = [&](MuonServiceResult result) { results.push_back(std::move(result)); };
  host.Execution().invoke("first", 1, "echo", {{std::string("hello\0world", 11)}}, {}, collect);
  host.Execution().invoke("second", 1, "echo", {{std::string("独立😀")}}, {}, collect);
  pump();
  assert(results.size() == 2);
  assert(std::get<std::string>(results[0].value->data) == std::string("first:hello\0world", 17));
  assert(std::get<std::string>(results[1].value->data) == "second:独立😀");
  host.Execution().invoke("first", 1, "spin", {}, {}, collect);
  pump();
  assert(results.size() == 3 && !results.back().value);
  assert(failures == std::vector<std::string>{"first"});
  host.Execution().invoke("second", 1, "echo", {{std::string("still alive")}}, {}, collect);
  pump();
  assert(std::get<std::string>(results.back().value->data) == "second:still alive");
  int stopped = 0;
  host.Stop("first", 1, [&] { ++stopped; });
  host.Stop("second", 1, [&] { ++stopped; });
  pump();
  assert(stopped == 2 && host.IsIdle() && timers.empty());
  const auto caught_interrupt = R"(
    globalThis.__muonServiceInterface = {schemaVersion:1, methods:{
      spin:{parameters:[],returns:'void',errors:[]}
    },events:{}};
    globalThis.__muonServiceRuntime = {
      async start() {},
      async invoke() {
        try { await (async () => { for (;;) {} })(); }
        catch { return {status:'ok', value:null}; }
      },
      cancel() {},
      async stop() {}
    };
  )";
  host.Start({"caught", "caught.mjs", caught_interrupt, "/private", {}}, 1,
      [&](const std::string& error) { assert(error.empty()); });
  pump();
  host.Execution().invoke("caught", 1, "spin", {}, {}, collect);
  pump();
  assert(!results.back().value && failures.back() == "caught" && host.IsIdle());
  auto startup_error = std::string{};
  host.Start({"broken", "broken.mjs", "throw new Error('bad module')", "/private", {}}, 2,
      [&](const std::string& error) { startup_error = error; });
  pump();
  assert(!startup_error.empty() && host.IsIdle() && timers.empty());
  startup_error.clear();
  host.Start({"expired", "expired.mjs", source, "/private", {},
      std::chrono::steady_clock::now() - std::chrono::milliseconds(1)}, 8,
      [&](const std::string& error) { startup_error = error; });
  pump();
  assert(!startup_error.empty() && host.IsIdle() && timers.empty());
  startup_error.clear();
  host.Start({"pending", "pending.mjs", "await new Promise(() => {});", "/private", {}}, 3,
      [&](const std::string& error) { startup_error = error; });
  pump();
  assert(startup_error.empty() && timers.size() == 1);
  auto deadlines = std::move(timers);
  timers.clear();
  for (const auto& [id, expire] : deadlines) { (void)id; expire(); }
  pump();
  assert(!startup_error.empty() && host.IsIdle());
  const auto hanging_stop = R"(
    globalThis.__muonServiceInterface = {schemaVersion:1,methods:{},events:{}};
    globalThis.__muonServiceRuntime = {
      async start() {},
      async stop() { await new Promise(() => {}); }
    };
  )";
  host.Start({"stop-timeout", "stop.mjs", hanging_stop, "/private", {}}, 4,
      [&](const std::string& error) { assert(error.empty()); });
  pump();
  host.Stop("stop-timeout", 4, [&] { ++stopped; });
  pump();
  assert(stopped == 2 && timers.size() == 1);
  deadlines = std::move(timers);
  timers.clear();
  for (const auto& [id, expire] : deadlines) { (void)id; expire(); }
  pump();
  assert(stopped == 3 && host.IsIdle() && failures == (std::vector<std::string>{"first", "caught", "stop-timeout"}));
  const auto invalid_result = R"(
    globalThis.__muonServiceInterface = {schemaVersion:1,methods:{
      invalid:{parameters:[],returns:'string',errors:[]}
    },events:{}};
    globalThis.__muonServiceRuntime = {
      async start() {},
      async invoke() { return {status:'ok', get value() { throw new Error('bad getter'); }}; },
      async stop() {}
    };
  )";
  host.Start({"failed-before-stop", "result.mjs", invalid_result, "/private", {}}, 5,
      [&](const std::string& error) { assert(error.empty()); });
  pump();
  host.Execution().invoke("failed-before-stop", 5, "invalid", {}, {}, collect);
  auto invoke = std::move(tasks.front());
  tasks.pop_front();
  invoke();
  // A runtime fault and a stop can already be queued on the same dispatcher.
  host.Stop("failed-before-stop", 5, [&] { ++stopped; });
  pump();
  assert(stopped == 4 && host.IsIdle() && timers.empty());
  assert(failures.back() == "failed-before-stop");
  const auto boundaries = R"(
    globalThis.__muonServiceInterface = {schemaVersion:1,methods:{
      touch:{parameters:[],returns:'uint32',errors:[]},
      count:{parameters:[],returns:'uint32',errors:[]},
      leak:{parameters:[{callback:{parameters:['string'],returns:'string'}}],returns:'string',errors:[]},
      flood:{parameters:[{callback:{parameters:['string'],returns:'string'}}],returns:'string',errors:[]}
    },events:{}};
    let count = 0;
    globalThis.__muonServiceRuntime = {
      async start() {},
      async invoke(id, method, args) {
        if (method === 'touch') ++count;
        if (method === 'leak') {
          __muonServiceCallback(id, args[0], ['pending']);
          return {status:'ok',value:'parent returned'};
        }
        if (method === 'flood') {
          const pending = [];
          const reentrant = [null];
          Object.defineProperty(reentrant, 0, {get() {
            for (let index = 0; index < 32; ++index)
              pending.push(__muonServiceCallback(id, args[0], ['inner']));
            return 'outer';
          }});
          let outcome = 'accepted';
          try { pending.push(__muonServiceCallback(id, args[0], reentrant)); }
          catch (error) { outcome = error.code; }
          await Promise.all(pending);
          return {status:'ok',value:outcome};
        }
        return {status:'ok',value:count};
      },
      cancel() {},
      async stop() {}
    };
  )";
  host.Start({"boundaries", "boundaries.mjs", boundaries, "/private", {}}, 6,
      [&](const std::string& error) { assert(error.empty()); });
  pump();
  const auto touch = host.Execution().invoke("boundaries", 6, "touch", {}, {}, collect);
  host.Execution().cancel("boundaries", 6, touch);
  pump();
  host.Execution().invoke("boundaries", 6, "count", {}, {}, collect);
  pump();
  assert(std::get<uint32_t>(results.back().value->data) == 0);
  MuonServiceCallCompletion pending_callback;
  host.Execution().invoke("boundaries", 6, "leak", {{MuonServiceCallback{1}}},
      [&](uint64_t, const MuonServiceSignature&, std::vector<MuonServiceValue>, MuonServiceCallCompletion complete) {
        pending_callback = std::move(complete);
      }, collect);
  pump();
  assert(pending_callback && results.back().code == "invalid-result");
  const auto results_before_late_reply = results.size();
  pending_callback({MuonServiceValue{std::string("late")}, {}, {}});
  pump();
  assert(results.size() == results_before_late_reply);
  size_t callback_count = 0;
  host.Execution().invoke("boundaries", 6, "flood", {{MuonServiceCallback{1}}},
      [&](uint64_t, const MuonServiceSignature&, std::vector<MuonServiceValue>, MuonServiceCallCompletion complete) {
        ++callback_count;
        complete({MuonServiceValue{std::string("done")}, {}, {}});
      }, collect);
  pump();
  assert(std::get<std::string>(results.back().value->data) == "resource-exhausted");
  assert(callback_count == 32);
  host.Stop("boundaries", 6, [&] { ++stopped; });
  pump();
  assert(host.IsIdle() && timers.empty());
  startup_error.clear();
  host.Start({"oversized-config", "config.mjs", source, "/private",
      {{"value", std::string(80 * 1024 * 1024, 'x')}}}, 7,
      [&](const std::string& error) { startup_error = error; });
  pump();
  assert(!startup_error.empty() && host.IsIdle() && timers.empty());
  const auto extended_source = std::string("import { value } from 'muon:fixture';\n") + source +
      "\nif (value !== 47) throw new Error('wrong native module');";
  host.Start({"extended", "native.mjs", extended_source, "/private", {}}, 20,
      [&](const std::string& error) { assert(error.empty()); });
  pump();
  int extension_stopped = 0;
  host.Stop("extended", 20, [&] { ++extension_stopped; });
  pump();
  assert(detached == std::vector<uint64_t>{20});
  assert(!host.IsIdle() && extension_stopped == 0);
  // Repeated stop must join the same native drain, even after heap disposal.
  host.Stop("extended", 20, [&] { ++extension_stopped; });
  pump();
  assert(extension_stopped == 0);
  native_drains.at(20)();
  native_drains.erase(20);
  pump();
  assert(extension_stopped == 2 && host.IsIdle());

  host.Start({"extended", "native.mjs", extended_source, "/private", {}}, 21,
      [&](const std::string& error) { assert(error.empty()); });
  pump();
  host.Execution().invoke("extended", 21, "spin", {}, {}, collect);
  pump();
  assert(failures.back() == "extended" && detached.back() == 21 && !host.IsIdle());
  // Faults report promptly while native completion is quarantined by generation.
  host.Start({"extended", "native.mjs", extended_source, "/private", {}}, 22,
      [&](const std::string& error) { assert(error.empty()); });
  pump();
  host.Stop("extended", 21, [&] { ++extension_stopped; });
  native_drains.at(21)();
  native_drains.erase(21);
  pump();
  host.Execution().invoke("extended", 22, "echo", {{std::string("new")}}, {}, collect);
  pump();
  assert(std::get<std::string>(results.back().value->data) == "extended:new");
  host.Stop("extended", 22, [&] { ++extension_stopped; });
  pump();
  native_drains.at(22)();
  native_drains.erase(22);
  pump();
  assert(extension_stopped == 4 && host.IsIdle());

  startup_error.clear();
  host.Start({"extended", "broken.mjs", "throw new Error('failed startup')", "/private", {}}, 23,
      [&](const std::string& error) { startup_error = error; });
  pump();
  assert(!startup_error.empty() && detached.back() == 23 && !host.IsIdle());
  native_drains.at(23)();
  native_drains.erase(23);
  pump();
  assert(host.IsIdle());

  const auto bytecode = ReadFixture(MUON_TEST_DIR "/quickjs-bytecode.qbc");
  assert(bytecode.find("This comment must be stripped") == std::string::npos);
  for (const auto generation : {24u, 25u}) {
    const bool compiled = generation == 25;
    const auto contents = compiled ? bytecode : ReadFixture(MUON_SOURCE_DIR "/quickjs-bytecode.mjs");
    bool ready = false;
    host.Start({"extended", compiled ? "fixture.qbc" : "fixture.mjs", contents, "/private", {}},
        generation, [&](const std::string& error) { assert(error.empty()); ready = true; });
    pump();
    assert(ready);
    host.Execution().invoke("extended", generation, "next", {}, {}, collect);
    pump();
    assert(std::get<int32_t>(results.back().value->data) == 48);
    host.Stop("extended", generation, [&] { ++extension_stopped; });
    pump();
    native_drains.at(generation)();
    native_drains.erase(generation);
    pump();
    assert(host.IsIdle() && timers.empty());
  }
  const auto reject = [&](const std::string& bytes, const std::string& diagnostic) {
    startup_error.clear();
    host.Start({"bad", "bad.qbc", bytes, "/private", {}}, 26,
        [&](const std::string& error) { startup_error = error; });
    pump();
    assert(startup_error.find(diagnostic) != std::string::npos && host.IsIdle());
  };
  reject(bytecode, "unavailable");
  reject(ReadFixture(MUON_TEST_DIR "/quickjs-error.qbc"), "error.mjs:3");
  reject("export default 1", "rebuild");
  auto incompatible = bytecode;
  incompatible.at(incompatible.find('\n') - 1) ^= 1;
  reject(incompatible, "rebuild");
  reject(bytecode.substr(0, bytecode.size() - 1), "rebuild");
  reject(std::string(8 * 1024 * 1024 + 1, 'a'), "8 MiB");
  std::cout << "QuickJS service isolation, typed calls, interruption, and async stop passed\n";
}
