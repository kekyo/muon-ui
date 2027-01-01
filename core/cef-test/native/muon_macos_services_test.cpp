/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "services/muon_service_session.h"
#include "plugins/builtin/muon_macos_service_session.h"

#include <filesystem>
#include <fstream>
#include <iostream>
#include <string_view>
#include <thread>
#include <unistd.h>

template<class Session>
static cardio::promise<void> CheckSession(Session& session, bool& passed, bool shutdown) {
  const auto caller = std::this_thread::get_id();
  try {
    // The browser can submit its first acquire while the monitor is connecting.
    auto starting = session.Start();
    auto acquiring = session.Call("page", "acquire", R"({"serviceId":"worker"})");
    co_await starting;
    auto reference = co_await acquiring;
    const auto rpc = [&reference](const std::string& action, const std::string& payload) {
      return reference.substr(0, reference.size() - 1) + R"(,"action":")" + action +
             R"(","payload":)" + payload + "}";
    };
    const auto begin = co_await session.Call(
        "page", "rpc", rpc("begin", R"({"method":"answer","arguments":[]})"));
    const auto result = co_await session.Call("page", "rpc", rpc("result", begin));
    if (result.find(R"("value":42)") == std::string::npos) {
      throw std::runtime_error("Unexpected QuickJS result: " + result);
    }
    co_await session.Call("page", "release", reference);
    reference = co_await session.Call("page", "acquire", R"({"serviceId":"native"})");
    const auto echo = co_await session.Call(
        "page", "rpc", rpc("begin", R"({"method":"echo","arguments":["macOS"]})"));
    const auto value = co_await session.Call("page", "rpc", rpc("result", echo));
    if (value.find(R"("value":"macOS")") == std::string::npos) {
      throw std::runtime_error("Unexpected native result: " + value);
    }
    co_await session.Call("page", "release", reference);
    if (std::this_thread::get_id() != caller) {
      throw std::runtime_error("Service call resumed outside the UI thread");
    }
    session.ReleaseOwner("page");
    passed = true;
  } catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
  }
  try {
    co_await session.Stop(shutdown);
    if (std::this_thread::get_id() != caller) {
      throw std::runtime_error("Service shutdown resumed outside the UI thread");
    }
  } catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    passed = false;
  }
  co_return;
}

static cardio::promise<void> CheckBrowser(MuonMacServiceSession& session, bool& passed,
                                         cardio::dispatcher_group& group) {
  // Closing the last browser window relies on EOF on the bootstrap channel.
  co_await CheckSession(session, passed, false);
#if CARDIO_WITH_CFRUNLOOP
  (void)group;
  CFRunLoopStop(CFRunLoopGetCurrent());
#else
  group.shutdown();
#endif
}

auto main(int argc, char** argv) -> int {
  char directory[] = "/tmp/muon-svc.XXXXXX";
  const bool browser = argc == 4 && std::string_view(argv[3]) == "--browser";
  if ((argc != 3 && !browser) || !mkdtemp(directory)) return 2;
  const auto root = std::filesystem::path(directory);
  const auto resources = root / "Resources";
  const auto libraries = root / "Frameworks" / "Services";
  std::filesystem::create_directory(resources);
  std::filesystem::create_directories(libraries);
  std::filesystem::copy_file(argv[2], libraries / "echo.dylib");
  std::ofstream(resources / "registry.json") << R"({
    "services": {
      "worker": {"runtime":"quickjs","script":"worker.mjs","plugins":[]},
      "native": {"runtime":"native","library":"../Frameworks/Services/echo.dylib"}
    }
  })";
  std::ofstream(resources / "worker.mjs") << R"JS(
    globalThis.__muonServiceInterface = {
      schemaVersion: 1, methods: {answer: {parameters: [], returns: "int32", errors: []}}, events: {}
    };
    globalThis.__muonServiceRuntime = {
      async start() {}, async invoke() {return {status: "ok", value: 42}}, async stop() {}
    };
  )JS";
  MuonServiceProcessOptions options{argv[1], (resources / "registry.json").string(),
                                    (root / "control").string(), (root / "data").string()};
  auto passed = false;
  if (browser) {
    cardio::dispatcher_group group(cardio::exit_condition::exit_by_manual);
#if CARDIO_WITH_CFRUNLOOP
    cardio::dispatcher_host_cfrunloop_auto dispatcher(group);
#else
    cardio::dispatcher_host dispatcher(group);
#endif
    cardio::set_current_dispatcher(&dispatcher);
    MuonMacServiceSession session(std::make_shared<MuonServiceSession>(std::move(options)));
    // Like plugin shutdown, quit the browser loop from inside a completion.
    // The service worker must be gone even if the UI has cleanup work queued.
    cardio::fire_and_forget(CheckBrowser(session, passed, group));
#if CARDIO_WITH_CFRUNLOOP
    CFRunLoopRun();
#else
    dispatcher.park();
#endif
    cardio::set_current_dispatcher(nullptr);
  } else {
    cardio::dispatcher_host dispatcher;
    cardio::set_current_dispatcher(&dispatcher);
    MuonServiceSession session(std::move(options));
    auto pending = CheckSession(session, passed, true);
    dispatcher.park();
    cardio::set_current_dispatcher(nullptr);
  }
  std::filesystem::remove_all(root);
  return passed ? 0 : 1;
}
