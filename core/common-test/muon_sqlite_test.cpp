/* muon - Multi-platform GUI application framework that uses CEF as its backend
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "sqlite/muon_sqlite.h"
#include <cassert>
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
  db = open_db(owner, R"({"integerMode":"number","foreignKeys":false,"create":false})");
  run(owner,"execute",db + R"(,"sql":"UPDATE t SET p=9"})");
  assert(run(owner,"query",db + R"(,"sql":"SELECT id FROM t"})") == R"({"rows":[{"id":1}]})");
  run(owner,"query",db + R"(,"sql":"SELECT 9223372036854775807"})","invalid-input");
}

int main() {
  const auto path = std::filesystem::temp_directory_path() / ("muon-sqlite-" + std::to_string(getpid()));
  basic(path);
  std::filesystem::remove_all(path);
  std::cout << "SQLite driver passed\n";
}
