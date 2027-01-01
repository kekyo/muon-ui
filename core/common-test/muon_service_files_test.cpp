#include "services/muon_service_io.h"
#include "services/muon_service_http.h"
#include "services/muon_service_files.h"
#include <cassert>
#include <deque>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <random>

int main() {
  const std::string fixed = R"({"http":{"origins":["HTTPS://Example.org:443/"]}})";
  MuonServiceIoCancellation http_cancel;
  int visits = 0;
  const auto transport = [&](const MuonServiceHttpHop& hop, MuonServiceIoCancellation&) {
    ++visits;
    if (hop.target == "/redirect")
      return MuonServiceHttpResult{302, {{"location","https://example.org:8443/denied"}}, {}};
    return MuonServiceHttpResult{200, {}, {1}};
  };
  const auto fetch = [&](const std::string& policy, const std::string& url) {
    try {
      return RunMuonServiceHttp(policy, {"http.request","{\"url\":\""+url+"\"}",{}},
                                transport, http_cancel).code;
    } catch (const MuonServiceIoError& error) { return error.code; }
  };
  assert(fetch(fixed, "https://example.org/a?b=1").empty());
  assert(fetch(fixed, "https://example.org/b").empty());
  assert(fetch(fixed, "https://example.org/redirect") == "permission-denied");
  assert(fetch(fixed, "https://other.example.org/") == "permission-denied");
  assert(fetch(fixed, "https://example.org:444/") == "permission-denied");
  assert(visits == 3);
  const std::string wildcard = R"({"http":{"origins":["https://*.example.org","https://*.other.org:8443"]}})";
  assert(fetch(wildcard, "https://A.example.org:443/api").empty());
  assert(fetch(wildcard, "https://a.other.org:8443").empty());
  for (const auto& destination : {"https://example.org", "https://a.b.example.org",
       "https://a.example.org:8443", "http://a.example.org", "https://.example.org",
       "https://a.example.org.evil.org", "https://a.example.org/redirect"}) {
    assert(fetch(wildcard, destination) == "permission-denied");
  }
  assert(visits == 6);
  const std::string dynamic = R"({"http":{"origins":[],"userApprovedOrigins":{"enabled":true,"httpsOnly":true}}})";
  auto grants = std::make_shared<MuonServiceHttpApprovals>(dynamic);
  const auto allowed = [&](const auto& approvals) {
    try {
      return RunMuonServiceHttp(dynamic, {"http.request",R"({"url":"https://example.org/test"})",{}},
                                transport, http_cancel, approvals).code.empty();
    } catch (const MuonServiceIoError& error) { assert(error.code=="permission-denied"); return false; }
  };
  assert(!allowed(grants));
  assert(grants->Command("checkHttpOrigin", "HTTPS://Example.org:443/") == R"({"origin":"https://example.org"})");
  assert(!allowed(grants));
  grants->Command("approveHttpOrigin", "https://example.org");
  assert(allowed(grants));
  assert(!allowed(std::make_shared<MuonServiceHttpApprovals>(dynamic)));
  for (const auto& value : {"http://example.org", "https://*.example.org", "https://example.org/a",
                            "https://bad@host", "https://example.org?q"}) {
    bool rejected = false;
    try { grants->Command("approveHttpOrigin", value); } catch (const std::exception&) { rejected = true; }
    assert(rejected);
  }
  bool disabled = false;
  try { MuonServiceHttpApprovals(fixed).Command("approveHttpOrigin", "https://example.org"); }
  catch (const std::exception&) { disabled = true; }
  assert(disabled);
  const auto root = std::filesystem::temp_directory_path() / ("muon-files-" + std::to_string(std::random_device{}()));
  std::filesystem::create_directories(root / "data");
  struct Cleanup { std::filesystem::path root; ~Cleanup() { std::filesystem::remove_all(root); } } cleanup{root};
  const auto store = root / "approvals" / "worker";
  grants = std::make_shared<MuonServiceHttpApprovals>(dynamic, store);
  grants->Command("approveHttpOrigin", "https://temporary.example.org");
  grants->Command("persistHttpOrigin", "HTTPS://Example.org:443");
  assert(grants->Command("getApprovedHttpOrigins", "").find(R"("persistent":false)") != std::string::npos);
  grants = std::make_shared<MuonServiceHttpApprovals>(dynamic, store);
  assert(allowed(grants));
  assert(grants->Command("getApprovedHttpOrigins", "") ==
         R"({"origins":[{"origin":"https://example.org","persistent":true}]})");
  assert(!allowed(std::make_shared<MuonServiceHttpApprovals>(dynamic, root / "approvals" / "other")));
  int before_revoke = 0;
  bool blocked = false;
  try {
    RunMuonServiceHttp(dynamic, {"http.request", R"({"url":"https://example.org/start"})", {}},
        [&](const MuonServiceHttpHop&, MuonServiceIoCancellation&) {
          ++before_revoke;
          grants->Command("revokeHttpOrigin", "https://example.org");
          return MuonServiceHttpResult{302, {{"location", "/next"}}, {}};
        }, http_cancel, grants);
  } catch (const MuonServiceIoError& error) { blocked = error.code == "permission-denied"; }
  assert(blocked && before_revoke == 1);
  assert(!allowed(grants));
  assert(!allowed(std::make_shared<MuonServiceHttpApprovals>(dynamic, store)));
  assert(RunMuonServiceHttp(fixed, {"http.request", R"({"url":"https://example.org/start"})", {}},
                            transport, http_cancel, grants).code.empty());
  std::deque<std::function<void()>> tasks;
  const auto post = [&](std::function<void()> task) { tasks.push_back(std::move(task)); };
  const auto pump = [&] {
    while (!tasks.empty()) { auto fn = std::move(tasks.front()); tasks.pop_front(); fn(); }
  };
  MuonServiceIo scope((root / "data").string(), {R"({"fs":{"data":"read-write","assets":{"initial":"AP8="}}})",
      [&](std::function<void()> work, std::function<void(std::string)> done) {
        post([work = std::move(work), done = std::move(done)] { work(); done({}); });
      }}, post);
  const auto request = [&](MuonServiceIoRequest input, bool cancel = false) {
    MuonServiceIoReply result;
    int calls = 0;
    auto stop = scope.Run(std::move(input), [&](MuonServiceIoReply reply) { result = std::move(reply); ++calls; });
    assert(calls == 0);
    if (cancel) stop();
    pump(); assert(calls == 1);
    return result;
  };
  assert(request({"notifications.post", R"({"id":"done","title":"Copy","body":"Done"})", {}}).code ==
         "permission-denied");
  const auto notify = [&](const std::string& policy, const std::string& operation) {
    MuonServiceIoSettings settings;
    settings.policy = policy;
    settings.service_id = "worker";
    settings.notification = [](bool cancel, std::string arguments, auto complete) {
      assert(arguments.find("service:worker:done") != std::string::npos);
      if (cancel) assert(arguments == "service:worker:done");
      complete(MuonServiceIoReply{});
    };
    MuonServiceIo io("", std::move(settings), post);
    MuonServiceIoReply result;
    int completed = 0;
    io.Run({operation, R"({"id":"done","title":"Copy","body":"Done"})", {}},
        [&](auto reply) { ++completed; result = std::move(reply); });
    assert(completed == 0);
    pump();
    assert(completed == 1);
    return result.code;
  };
  const auto grant = R"({"notifications":{"post":true}})";
  assert(notify(grant, "notifications.post").empty());
  assert(notify(grant, "notifications.cancel").empty());
  assert(notify("{}", "notifications.post") == "permission-denied");
  assert(notify("{}", "notifications.cancel") == "permission-denied");
  auto initial = request({"fs.read", R"({"area":"assets","path":"initial"})", {}});
  assert(request({"android.setForegroundServiceTypes", R"({"types":["camera"]})", {}}).code == "permission-denied");
  assert(initial.code.empty() && (initial.body == std::vector<uint8_t>{0, 255}));
  assert(request({"fs.write", R"({"area":"assets","path":"initial"})", {5}}).code == "permission-denied");
  assert(request({"fs.mkdir", R"({"area":"data","path":"nested"})", {}}).code.empty());
  const std::string file = R"({"area":"data","path":"nested/value"})";
  assert(request({"fs.write", file, initial.body}).code.empty());
  assert(request({"fs.write", file, {5}}, true).code == "cancelled");
  assert(request({"fs.read", file, {}}).body == initial.body);
  assert(request({"fs.rename", R"({"area":"data","path":"nested/value","destination":"other"})", {}}).code.empty());
  assert(request({"fs.writeText", R"({"area":"data","path":"other","value":"日本\u0000語"})", {}}).code.empty());
  assert(request({"fs.readText", R"({"area":"data","path":"other"})", {}}).metadata == R"("日本\u0000語")");
  assert(request({"fs.list", R"({"area":"data","path":""})", {}}).metadata == R"(["nested","other"])");
  std::filesystem::create_directory_symlink(root, root / "data" / "outside");
  assert(request({"fs.write", R"({"area":"data","path":"outside/escape"})", {}}).code == "permission-denied");
  assert(!std::filesystem::exists(root / "escape"));
  const std::string large(1024 * 1024 + 17, 'L');
  std::ofstream(root / "data" / "large", std::ios::binary) << large;
  const std::string copy = R"({"area":"data","path":"large","destination":"nested/result"})";
  assert(request({"fs.read", copy, {}}).code == "size-limit");
  assert(request({"fs.copyFile", copy, {}}).code.empty());
  assert(std::filesystem::file_size(root / "data" / "nested" / "result") == large.size());
  assert(request({"fs.stat", copy, {}}).metadata == R"({"directory":false,"size":"1048593"})");
  assert(request({"fs.getSpace", R"({"area":"data","path":""})", {}}).metadata.find("available") != std::string::npos);
  assert(request({"fs.copyFile", copy, {}}, true).code == "cancelled");
  assert(request({"fs.copyFile", R"({"area":"data","path":"large","destination":"outside/result"})", {}}).code == "permission-denied");
  assert(request({"fs.copyFile", R"({"area":"data","path":"large","destination":"other","destinationArea":"assets"})", {}}).code == "permission-denied");
  assert(request({"fs.copyFile", R"({"area":"assets","path":"initial","destination":"asset-copy","destinationArea":"data"})", {}}).code.empty());
  assert(request({"fs.stat", R"({"area":"unconfigured","path":"asset-copy"})", {}}).code == "permission-denied");
  assert(request({"fs.unlink", R"({"area":"assets","path":"initial"})", {}}).code == "permission-denied");
  assert(request({"fs.unlink", R"({"area":"data","path":"nested/result"})", {}}).code.empty());
  assert(!std::filesystem::exists(root / "data" / "nested" / "result"));
  assert(request({"fs.unlink", R"({"area":"data","path":"nested/result"})", {}}).code == "not-found");
  bool drained = false;
  scope.Close([&] { drained = true; });
  assert(drained && request({"fs.write", file, {1}}).code == "cancelled");
  MuonServiceIoSettings android;
  std::vector<std::string> applied;
  android.set_foreground_types = [&](const std::string& parameters) {
    applied.push_back(parameters);
    return MuonServiceIoReply{};
  };
  MuonServiceIo foreground({}, android, post);
  MuonServiceIoReply result;
  const auto apply = [&](const std::string& parameters) {
    return foreground.Run({"android.setForegroundServiceTypes", parameters, {}},
        [&](MuonServiceIoReply reply) { result = std::move(reply); });
  };
  apply(R"({"types":["connectedDevice"]})");
  pump();
  assert(result.code.empty() && applied.size() == 1);
  apply(R"({"types":[]})")();
  pump();
  assert(result.code == "cancelled" && applied.size() == 1);
  foreground.Close([] {});
  apply(R"({"types":["camera"]})");
  pump();
  assert(result.code == "cancelled" && applied.size() == 1);
  std::cout << "Generation-scoped service files, assets, cancellation, and atomic replacement passed\n";
}
