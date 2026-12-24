/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "services/muon_service_session.h"

#include <filesystem>
#include <fstream>
#include <iostream>
#include <unistd.h>

static auto CheckSession(MuonServiceProcessOptions options,
                         bool& passed) -> cardio::promise<void> {
  MuonServiceSession session(std::move(options));
  try {
    co_await session.Start();
    auto reference = co_await session.Call("page", "acquire", R"({"serviceId":"worker"})");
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
    passed = true;
  } catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
  }
  try {
    co_await session.Stop(true);
  } catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    passed = false;
  }
  co_return;
}

auto main(int argc, char** argv) -> int {
  char directory[] = "/tmp/muon-svc.XXXXXX";
  if (argc != 3 || !mkdtemp(directory)) return 2;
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
  auto dispatcher = cardio::dispatcher_host();
  cardio::set_current_dispatcher(&dispatcher);
  auto passed = false;
  auto pending = CheckSession({argv[1], (resources / "registry.json").string(),
                               (root / "control").string(), (root / "data").string()}, passed);
  dispatcher.park();
  cardio::set_current_dispatcher(nullptr);
  std::filesystem::remove_all(root);
  return passed ? 0 : 1;
}
