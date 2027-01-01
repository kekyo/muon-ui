/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "sqlite/muon_sqlite.h"
#include "sqlite/muon_sqlite_session.h"
#include <cassert>
#include <future>
#include <sys/wait.h>
#include <sqlite3.h>
#include <filesystem>
#include <iostream>
#include <unistd.h>

static const std::string Grants = R"({"notes":"read-write","cache":"read","link":"read-write"})";

static std::string run(MuonSqliteOwner& owner, std::string operation, std::string data,
    std::string error = "", std::shared_ptr<MuonSqliteSignal> signal = {}) {
  auto result = owner.Run({"sqlite." + operation, data, {}}, signal);
  if (result.code != error) {
    std::cerr << operation << " " << data.substr(0, 180) << " expected [" << error
              << "] got [" << result.code << "] " << result.metadata.substr(0, 160) << std::endl;
    std::abort();
  }
  return result.metadata;
}

static std::string open_db(MuonSqliteOwner& owner, std::string options = "{}") {
  auto result = run(owner, "open", R"({"name":"notes","options":)" + options + "}");
  assert(result.starts_with(R"({"db":")"));
  result.pop_back();
  return result;
}

static void basic(const std::filesystem::path& path) {
  MuonSqliteOwner owner(path, "", Grants);
  run(owner, "open", R"({"name":"cache"})", "not-found");
  run(owner, "open", R"({"name":"cache","options":{"readOnly":false}})", "permission-denied");
  run(owner, "open", R"({"name":"logs"})", "permission-denied");
  for (auto name : {"../notes","file:notes",":memory:","nul","com1","a/b"}) {
    run(owner, "open", R"({"name":")" + std::string(name) + R"("})", "invalid-input");
  }
  for (auto options : {R"({"readOnly":true,"create":true})",R"({"busyTimeoutMs":-1})",
      R"({"cacheSizeKiB":0})",R"({"create":1})",R"({"journalMode":"off"})",R"({"integerMode":"double"})",
      R"({"synchronous":"off"})",R"({"foreignKeys":null})"}) {
    run(owner, "open", R"({"name":"notes","options":)" + std::string(options) + "}", "invalid-input");
  }
  run(owner, "open", R"({"name":"notes","options":{"create":false}})", "not-found");
  assert(!std::filesystem::exists(path / "notes.db"));
  auto db = open_db(owner);
  std::filesystem::create_symlink(path / "notes.db", path / "link.db");
  run(owner, "open", R"({"name":"link"})", "permission-denied");
  run(owner, "execute", db + R"sql(,"sql":"CREATE TABLE t(id INTEGER PRIMARY KEY, s, b, n, f, p REFERENCES t(id))"})sql");
  run(owner, "execute", db + R"sql(,"sql":"INSERT INTO t VALUES(1,?,?,?,?,?)","params":["日本語\u0000",{"blob":"00ff"},null,1.25,9]})sql", "constraint");
  const auto result = run(owner, "execute", db + R"sql(,"sql":"INSERT INTO t VALUES(1,?,?,?,?,?)","params":["日本語\u0000",{"blob":"00ff"},null,1.25,null]})sql");
  assert(result == R"({"changes":"1","lastInsertRowId":"1"})");
  for (auto sql : {"ATTACH 'other.db' AS other", "VACUUM INTO 'other.db'", "PRAGMA journal_mode=DELETE",
                   "BEGIN", "SAVEPOINT foo", "COMMIT", "ROLLBACK"}) {
    run(owner, "execute", db + R"(,"sql":")" + sql + R"("})", "permission-denied");
  }
  run(owner,"execute",db + R"(,"sql":"DELETE FROM t; DELETE FROM t"})","invalid-input");
  run(owner,"execute",db + R"(,"sql":"DELETE FROM t RETURNING id"})","invalid-input");
  run(owner,"query",db + R"(,"sql":"DELETE FROM t RETURNING id"})","invalid-input");
  run(owner,"query",db + R"(,"sql":"SELECT 1 AS a, 2 AS a"})","invalid-input");
  run(owner,"query",db + R"(,"sql":"SELECT ?"})","invalid-input");
  run(owner,"query",db + R"(,"sql":"SELECT ?","params":[{"integer":"9223372036854775808"}]})","invalid-input");
  run(owner,"close",db + "}");
  db = open_db(owner, R"({"readOnly":true,"cacheSizeKiB":512,"busyTimeoutMs":0,"synchronous":"normal"})");
  run(owner,"execute",db + R"(,"sql":"DELETE FROM t"})","permission-denied");
  auto row = run(owner,"query",db + R"(,"sql":"SELECT id,s,b,n,f FROM t","first":true})");
  assert(row == R"({"rows":[{"id":{"integer":"1"},"s":"日本語\u0000","b":{"blob":"00ff"},"n":null,"f":1.25}]})");
  // The JSON consumed by native services must keep REAL values numeric,
  // including values with a zero fractional part.
  assert(run(owner,"query",db + R"(,"sql":"SELECT 1.0 AS x, 0.125 AS y"})") ==
      R"({"rows":[{"x":1.0,"y":0.125}]})");
  db = open_db(owner, R"({"integerMode":"number","foreignKeys":false,"create":false})");
  run(owner,"execute",db + R"(,"sql":"UPDATE t SET p=9"})");
  assert(run(owner,"query",db + R"(,"sql":"SELECT id FROM t"})") == R"({"rows":[{"id":1}]})");
  run(owner,"query",db + R"(,"sql":"SELECT 9223372036854775807"})","invalid-input");
}


static void streams(const std::filesystem::path& path) {
  MuonSqliteOwner owner(path, "", Grants);
  auto db = open_db(owner);
  auto sql = db + R"sql(,"sql":"WITH RECURSIVE c(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM c WHERE i < 1000000) SELECT i FROM c"})sql";
  auto page = run(owner, "query", sql);
  assert(page.find(R"("integer":"64")") != std::string::npos && page.find(R"("integer":"65")") == std::string::npos);
  auto cursor = db + page.substr(page.find(R"(,"cursor")"));
  run(owner,"execute",db + R"(,"sql":"DELETE FROM t"})","cursor-active");
  run(owner,"next",cursor);
  run(owner,"release",cursor);
  run(owner,"release",cursor);
  run(owner,"next",cursor,"not-found");
  assert(run(owner,"query",db + R"(,"sql":"SELECT 1 WHERE 0"})") == R"({"rows":[]})");
  auto large = run(owner,"query",db + R"sql(,"sql":"SELECT zeroblob(150000) AS b UNION ALL SELECT x''"})sql");
  assert(large.size() > 300000 && large.find("cursor") != std::string::npos);
  assert(run(owner,"next",db + large.substr(large.find(R"(,"cursor")"))) == R"({"rows":[{"b":{"blob":""}}]})");
  run(owner,"query",db + R"sql(,"sql":"SELECT zeroblob(600000)"})sql","size-limit");
  auto wide = run(owner,"query",db +
      R"sql(,"sql":"SELECT zeroblob(70000) AS b UNION ALL SELECT zeroblob(70000)"})sql");
  assert(wide.size() < 256 * 1024 && wide.find("cursor") != std::string::npos);
  assert(run(owner,"next",db + wide.substr(wide.find(R"(,"cursor")"))).size() > 140000);
  auto update = db + R"(,"statements":[{"sql":"UPDATE t SET s='a'"},{"sql":"UPDATE t SET s='b'"}]})";
  auto select = db + R"(,"sql":"SELECT s FROM t"})";
  run(owner,"transaction",update);
  auto before = run(owner,"query",select);
  assert(before == R"({"rows":[{"s":"b"}]})");
  run(owner,"transaction",db + R"sql(,"statements":[{"sql":"DELETE FROM t"},{"sql":"INSERT INTO t(id,p) VALUES(1,4)"}]})sql","constraint");
  assert(run(owner,"query",select) == before);
  for (auto point : {"progress","commit","committed"}) {
    auto signal = std::make_shared<MuonSqliteSignal>();
    bool reached = false;
    signal->observe = [&](std::string_view event) {
      if (event == point) {
        reached = true;
        signal->Cancel();
      }
    };
    if (std::string_view(point) == "progress") run(owner,"query",sql.substr(0,sql.find("SELECT i FROM")) + R"sql(SELECT sum(i) FROM c"})sql","cancelled",signal);
    else run(owner,"execute",db + R"(,"sql":"UPDATE t SET s='c'"})",std::string_view(point) == "commit" ? "cancelled" : "",signal);
    assert(reached);
    auto current = run(owner,"query",select);
    assert((current == before) == (std::string_view(point) != "committed"));
  }
  MuonSqliteOwner other(path, "", Grants);
  run(other,"query",select,"not-found");
  auto cancelled = std::make_shared<MuonSqliteSignal>();
  cancelled->Cancel();
  run(other,"open",R"({"name":"notes"})","cancelled",cancelled);
  auto both = run(owner, "query", db + R"(,"sql":"SELECT ? AS lo,? AS hi,? AS b,? AS s","params":[{"integer":"-9223372036854775808"},{"integer":"9223372036854775807"},{"blob":""},""]})");
  assert(both == R"({"rows":[{"lo":{"integer":"-9223372036854775808"},"hi":{"integer":"9223372036854775807"},"b":{"blob":""},"s":""}]})");
  std::cout << "First page of 1000000 rows: " << page.size() << " bytes, oversized page: " << large.size() << " bytes\n";
}

static void limits(const std::filesystem::path& path) {
  MuonSqliteOwner owner(path, "", R"({"notes":"read-write","extra":"read-write"})", true);
  auto db = open_db(owner);
  // A small wire request can reference the same body more than once. Cap the
  // bound bytes before SQLite copies them into individual parameters.
  auto duplicate = owner.Run({"sqlite.query",
      db + R"(,"sql":"SELECT ? AS a, ? AS b WHERE 0","params":[{"bytes":[0,600000]},{"bytes":[0,600000]}]})",
      std::vector<uint8_t>(600000)});
  assert(duplicate.code == "size-limit");
  run(owner,"query",db + R"sql(,"sql":"SELECT zeroblob(600000) AS a, zeroblob(600000) AS b"})sql","size-limit");
  assert(run(owner,"query",db + R"(,"sql":"SELECT 1 WHERE 0"})") == R"({"rows":[]})");
  for (int i = 1; i < 64; ++i) open_db(owner);
  run(owner,"open",R"({"name":"extra"})","resource-exhausted");
  assert(!std::filesystem::exists(path / "extra.db"));
}

static void concurrency(const std::filesystem::path& path) {
  int ready[2], finish[2];
  assert(pipe(ready) == 0 && pipe(finish) == 0);
  auto pid = fork();
  assert(pid >= 0);
  char token = '1';
  if (!pid) {
    sqlite3* db = nullptr;
    assert(sqlite3_open((path / "notes.db").c_str(), &db) == SQLITE_OK);
    assert(sqlite3_exec(db,"BEGIN IMMEDIATE; UPDATE t SET s='child'",nullptr,nullptr,nullptr) == SQLITE_OK);
    assert(write(ready[1],&token,1) == 1);
    assert(read(finish[0],&token,1) == 1);
    assert(sqlite3_exec(db,"COMMIT",nullptr,nullptr,nullptr) == SQLITE_OK);
    sqlite3_close(db);
    _exit(0);
  }
  close(ready[1]);
  close(finish[0]);
  assert(read(ready[0],&token,1) == 1);
  MuonSqliteOwner owner(path,"",Grants);
  auto db = open_db(owner, R"({"busyTimeoutMs":0})");
  auto select = db + R"(,"sql":"SELECT s FROM t"})";
  assert(run(owner,"query",select) == R"({"rows":[{"s":"c"}]})");
  auto update = R"(,"sql":"UPDATE t SET s='parent'"})";
  run(owner,"execute",db + update,"busy");
  auto waiting = open_db(owner);
  auto signal = std::make_shared<MuonSqliteSignal>();
  std::promise<void> locked;
  signal->observe = [&](std::string_view event) { if (event == "busy") locked.set_value(); };
  auto job = std::async(std::launch::async,[&]{run(owner,"execute",waiting + update,"cancelled",signal);});
  locked.get_future().wait();
  signal->Cancel();
  job.get();
  assert(write(finish[1],&token,1) == 1);
  int status;
  assert(waitpid(pid,&status,0) == pid && status == 0);
  close(ready[0]);
  close(finish[1]);
  assert(run(owner,"query",select) == R"({"rows":[{"s":"child"}]})");
  run(owner,"execute",waiting + update);
  assert(run(owner,"query",select) == R"({"rows":[{"s":"parent"}]})");
}
static void generations(const std::filesystem::path& path) {
  // Drain the simulated platform executor explicitly so admission, cancellation
  // and shutdown boundaries do not depend on elapsed time.
  std::deque<std::function<void()>> pending;
  auto drain = [&] {
    while (!pending.empty()) {
      auto work = std::move(pending.front());
      pending.pop_front();
      work();
    }
  };
  MuonServiceIoSettings settings;
  settings.policy = R"({"sqlite":{"notes":"read-write"}})";
  settings.submit = [&](std::function<void()> work, std::function<void(std::string)> done) {
    pending.push_back([work = std::move(work), done = std::move(done)] { work(); done(""); });
  };
  ConfigureMuonServiceSqlite(settings, path, "");
  auto first = settings.sqlite();
  auto second = settings.sqlite();
  std::string db;
  first->run({"sqlite.open", R"({"name":"notes"})", {}}, [&](auto reply) {
    assert(reply.code.empty());
    db = reply.metadata.substr(0,reply.metadata.size()-1);
  });
  drain();
  assert(!db.empty());
  int completions = 0;
  auto select = db + R"(,"sql":"SELECT ? AS payload","params":[{"bytes":[0,3]}],"first":true})";
  first->run({"sqlite.query", select, {0,1,255}}, [&](auto reply) {
    assert(reply.code.empty() && reply.body == std::vector<uint8_t>({0,1,255}));
    assert(reply.metadata == R"({"rows":[{"payload":{"bytes":[0,3]}}]})");
    ++completions;
  });
  auto cancel = first->run({"sqlite.execute", db + R"(,"sql":"DELETE FROM t"})", {}}, [&](auto reply) {
    assert(reply.code == "cancelled");
    ++completions;
  });
  cancel();
  assert(completions == 1);
  drain();
  assert(completions == 2);
  first->close([&] { ++completions; });
  second->run({"sqlite.query",select,{}},[&](auto reply) {
    assert(reply.code == "not-found");
    ++completions;
  });
  drain();
  assert(completions == 4);
  first->run({"sqlite.open",R"({"name":"notes"})",{}},[&](auto reply) {
    assert(reply.code == "cancelled");
    ++completions;
  });
  second->close([&] { ++completions; });
  drain();
  assert(completions == 6);
}

// Measure a complete scan in a separate process so peak RSS is independent of other cases.
static void measure(const std::filesystem::path& path, size_t count) {
  assert(count > 0);
  MuonSqliteOwner owner(path, "", Grants);
  auto db = open_db(owner);
  auto page = run(owner, "query", db +
      R"sql(,"sql":"WITH RECURSIVE c(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM c WHERE i<?) SELECT '0123456789abcdef' AS payload FROM c","params":[)sql" +
      std::to_string(count) + "]}");
  size_t rows = 0, batches = 0, bytes = 0, peak = 0;
  for (;;) {
    ++batches;
    bytes += page.size();
    peak = std::max(peak, page.size());
    size_t offset = 0, batchRows = 0;
    while ((offset = page.find(R"({"payload":"0123456789abcdef"})", offset)) != std::string::npos) {
      ++batchRows;
      ++offset;
    }
    assert(batchRows <= 64 && page.size() <= 256 * 1024);
    rows += batchRows;
    auto cursor = page.find(R"(,"cursor")");
    if (cursor == std::string::npos) break;
    page = run(owner, "next", db + page.substr(cursor));
  }
  assert(rows == count);
  run(owner, "close", db + "}");
  std::cout << "rows=" << rows << " replies=" << batches << " totalBytes=" << bytes
            << " maxReplyBytes=" << peak << "\n";
}

int main(int argc, char** argv) {
  const auto path = std::filesystem::temp_directory_path() / ("muon-sqlite-" + std::to_string(getpid()));
  if (argc == 2) {
    measure(path, std::stoull(argv[1]));
    std::filesystem::remove_all(path);
    return 0;
  }
  basic(path);
  streams(path);
  limits(path);
  concurrency(path);
  generations(path);
  std::filesystem::remove_all(path);
  std::cout << "SQLite driver passed\n";
}
