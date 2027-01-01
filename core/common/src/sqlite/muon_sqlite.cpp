/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "sqlite/muon_sqlite.h"
#include <sqlite3.h>
#include <yyjson.h>
#include <algorithm>
#include <charconv>
#include <cmath>
#include <set>
#include <string_view>

using Json = yyjson_val;
using Document = std::unique_ptr<yyjson_doc, decltype(&yyjson_doc_free)>;
using Statement = std::unique_ptr<sqlite3_stmt, decltype(&sqlite3_finalize)>;
static constexpr size_t MaxBytes = 1024 * 1024;
static constexpr sqlite3_int64 SafeInteger = 9007199254740991LL;
static std::atomic_uint64_t next_id{1};

[[noreturn]] static void fail(const char* code = "invalid-input") {
  throw MuonServiceIoReply{"null", {}, code, std::string("SQLite: ") + code};
}

static void check(int rc) {
  switch (rc & 255) {
    case SQLITE_OK: return;
    case SQLITE_AUTH: case SQLITE_READONLY: case SQLITE_PERM: fail("permission-denied");
    case SQLITE_BUSY: case SQLITE_LOCKED: fail("busy");
    case SQLITE_TOOBIG: fail("size-limit");
    case SQLITE_INTERRUPT: fail("cancelled");
    case SQLITE_CONSTRAINT: fail("constraint");
    case SQLITE_NOMEM: fail("resource-exhausted");
    case SQLITE_CANTOPEN: case SQLITE_IOERR: case SQLITE_FULL: case SQLITE_CORRUPT: fail("io-error");
    default: fail("sql-error");
  }
}

static Document parse(const std::string& json) {
  if (json.size() > MaxBytes) fail("size-limit");
  Document doc(yyjson_read(json.data(), json.size(), 0), yyjson_doc_free);
  if (!yyjson_is_obj(yyjson_doc_get_root(doc.get()))) fail();
  return doc;
}

static std::string text(Json* value) {
  if (!yyjson_is_str(value)) fail();
  std::string result(yyjson_get_str(value), yyjson_get_len(value));
  if (result.find('\0') != std::string::npos) fail();
  return result;
}

static std::string field(Json* value, const char* key) {
  return text(yyjson_obj_get(value, key));
}

static bool boolean(Json* value) {
  if (!yyjson_is_bool(value)) fail();
  return yyjson_get_bool(value);
}

static int integer(Json* value, int min) {
  if (!yyjson_is_uint(value) || yyjson_get_uint(value) > INT32_MAX ||
      yyjson_get_uint(value) < static_cast<uint64_t>(min)) fail();
  return static_cast<int>(yyjson_get_uint(value));
}

static std::string normalize(const std::string& name) {
  std::string lower;
  if (name.empty() || name.size() > 64) fail();
  for (auto c : name) {
    if (c >= 'A' && c <= 'Z') c += 'a' - 'A';
    if (!(c >= 'a' && c <= 'z') && !(c >= '0' && c <= '9') && c != '_' && c != '-') fail();
    lower += c;
  }
  if (lower == "con" || lower == "nul" || lower == "prn" || lower == "aux" ||
      (lower.size() == 4 && (lower.starts_with("com") || lower.starts_with("lpt")) &&
       lower[3] >= '0' && lower[3] <= '9')) fail();
  return lower;
}

struct Options {
  bool read_only = false, create = true, foreign_keys = true, normal = false, number = false;
  int timeout = 5000, cache = 0;
};

static Options options(Json* input, bool writable) {
  Options result;
  result.read_only = !writable;
  if (input && !yyjson_is_obj(input)) fail();
  size_t index, count;
  Json *key, *value;
  std::set<std::string> seen;
  yyjson_obj_foreach(input, index, count, key, value) {
    auto name = text(key);
    if (!seen.insert(name).second) fail();
    if (name == "readOnly") result.read_only = boolean(value);
    else if (name == "create") result.create = boolean(value);
    else if (name == "busyTimeoutMs") result.timeout = integer(value, 0);
    else if (name == "foreignKeys") result.foreign_keys = boolean(value);
    else if (name == "cacheSizeKiB") result.cache = integer(value, 1);
    else if (name == "integerMode") {
      result.number = text(value) == "number";
      if (!result.number && text(value) != "bigint") fail();
    } else if (name == "synchronous") {
      result.normal = text(value) == "normal";
      if (!result.normal && text(value) != "full") fail();
    } else fail();
  }
  if (!writable && !result.read_only) fail("permission-denied");
  if (!seen.contains("create")) result.create = !result.read_only;
  if (result.create && result.read_only) fail();
  return result;
}

static void bind_value(sqlite3_stmt* stmt, int index, Json* value, const std::vector<uint8_t>& body,
    size_t& remaining) {
  if (sqlite3_bind_parameter_name(stmt, index)) fail();
  if (yyjson_is_null(value)) check(sqlite3_bind_null(stmt, index));
  else if (yyjson_is_str(value)) {
    check(sqlite3_bind_text(stmt, index, yyjson_get_str(value), static_cast<int>(yyjson_get_len(value)), SQLITE_TRANSIENT));
  } else if (yyjson_is_num(value)) {
    auto number = yyjson_get_num(value);
    if (!std::isfinite(number)) fail();
    if (std::trunc(number) == number) {
      if (std::abs(number) > SafeInteger) fail();
      check(sqlite3_bind_int64(stmt, index, static_cast<sqlite3_int64>(number)));
    } else check(sqlite3_bind_double(stmt, index, number));
  } else if (yyjson_obj_size(value) == 1 && yyjson_obj_get(value, "integer")) {
    auto decimal = field(value, "integer");
    sqlite3_int64 n;
    auto end = decimal.data() + decimal.size();
    auto parsed = std::from_chars(decimal.data(), end, n);
    if (parsed.ec != std::errc{} || parsed.ptr != end) fail();
    check(sqlite3_bind_int64(stmt, index, n));
  } else if (yyjson_obj_size(value) == 1 && yyjson_obj_get(value, "bytes")) {
    auto range = yyjson_obj_get(value, "bytes");
    if (yyjson_arr_size(range) != 2) fail();
    size_t start = integer(yyjson_arr_get(range, 0), 0);
    int size = integer(yyjson_arr_get(range, 1), 0);
    if (start > body.size() || static_cast<size_t>(size) > body.size() - start) fail();
    if (static_cast<size_t>(size) > remaining) fail("size-limit");
    remaining -= size;
    if (size) check(sqlite3_bind_blob(stmt, index, body.data() + start, size, SQLITE_TRANSIENT));
    else check(sqlite3_bind_zeroblob(stmt, index, 0));
  } else if (yyjson_obj_size(value) == 1 && yyjson_obj_get(value, "blob")) {
    auto hex = field(value, "blob");
    if (hex.size() % 2) fail();
    for (size_t i = 0; i < hex.size(); i += 2) {
      unsigned char byte;
      auto start = hex.data() + i;
      auto parsed = std::from_chars(start, start + 2, byte, 16);
      if (parsed.ec != std::errc{} || parsed.ptr != start + 2) fail();
      hex[i / 2] = static_cast<char>(byte);
    }
    check(sqlite3_bind_blob(stmt, index, hex.data(), static_cast<int>(hex.size() / 2), SQLITE_TRANSIENT));
  } else fail();
}

static std::string quote(const char* s, size_t length) {
  if (length > MaxBytes) fail("size-limit");
  if (!s) fail("resource-exhausted");
  std::unique_ptr<yyjson_mut_doc, decltype(&yyjson_mut_doc_free)> doc(yyjson_mut_doc_new(nullptr), yyjson_mut_doc_free);
  auto value = yyjson_mut_strn(doc.get(), s, length);
  std::unique_ptr<char, decltype(&free)> encoded(yyjson_mut_val_write(value, 0, nullptr), free);
  if (!encoded) fail();
  return encoded.get();
}

static std::string column_value(sqlite3_stmt* stmt, int index, bool number, std::vector<uint8_t>* body) {
  switch (sqlite3_column_type(stmt, index)) {
    case SQLITE_NULL: return "null";
    case SQLITE_INTEGER: {
      auto n = sqlite3_column_int64(stmt, index);
      if (!number) return R"({"integer":")" + std::to_string(n) + R"("})";
      if (n > SafeInteger || n < -SafeInteger) fail();
      return std::to_string(n);
    }
    case SQLITE_FLOAT: {
      auto n = sqlite3_column_double(stmt, index);
      if (!std::isfinite(n)) fail();
      // Floating-point std::to_chars is unavailable on the minimum Apple
      // deployment targets. Use the JSON writer's round-trip format everywhere.
      yyjson_mut_val number_value{};
      yyjson_mut_set_real(&number_value, n);
      char buffer[40];
      auto end = yyjson_mut_write_number(&number_value, buffer);
      if (!end) fail();
      return {buffer, end};
    }
    case SQLITE_TEXT: {
      auto s = sqlite3_column_text(stmt, index);
      return quote(reinterpret_cast<const char*>(s), sqlite3_column_bytes(stmt, index));
    }
    default: {
      const auto data = static_cast<const uint8_t*>(sqlite3_column_blob(stmt, index));
      const auto size = sqlite3_column_bytes(stmt, index);
      if (size && !data) fail("resource-exhausted");
      if (body) {
        auto offset = body->size();
        if (size) body->insert(body->end(), data, data + size);
        return R"({"bytes":[)" + std::to_string(offset) + "," + std::to_string(size) + "]}";
      }
      if (size > static_cast<int>(MaxBytes / 2)) fail("size-limit");
      std::string hex = R"({"blob":")";
      static constexpr auto digits = "0123456789abcdef";
      for (int i = 0; i < size; ++i) {
        hex += digits[data[i] >> 4];
        hex += digits[data[i] & 15];
      }
      return hex + R"("})";
    }
  }
}

void MuonSqliteSignal::Cancel() {
  std::lock_guard lock(mutex_);
  cancelled_ = true;
  if (active_) sqlite3_interrupt(active_);
  wake_.notify_all();
}

void MuonSqliteSignal::Check() const {
  if (cancelled_) fail("cancelled");
}

struct MuonSqliteConnection {
  sqlite3* db = nullptr;
  std::mutex mutex;
  bool read_only = false, number = false, internal = false, ddl = false;
  bool binary = false;
  Statement cursor{nullptr, sqlite3_finalize};
  std::string cursor_id;
  bool pending_row = false, broken = false;
  int timeout = 0;
  std::chrono::steady_clock::time_point deadline;
  MuonSqliteSignal* signal = nullptr;
  ~MuonSqliteConnection() {
    cursor.reset();
    if (db) sqlite3_close(db);
  }

  void observe([[maybe_unused]] const char* event) const {
#ifdef MUON_SQLITE_TEST
    if (signal && signal->observe) signal->observe(event);
#endif
  }

  static int progress(void* self) {
    auto& c = *static_cast<MuonSqliteConnection*>(self);
    c.observe("progress");
    return c.signal && c.signal->cancelled_;
  }

  static int busy(void* self, int count) {
    using namespace std::chrono;
    auto& c = *static_cast<MuonSqliteConnection*>(self);
    auto now = steady_clock::now();
    if (count == 0) c.deadline = now + milliseconds(c.timeout);
    if (now >= c.deadline) return 0;
    auto until = std::min(c.deadline, now + milliseconds(std::min(50, 1 + count * 2)));
    if (!c.signal) return 0;
    auto& s = *c.signal;
    if (count == 0) c.observe("busy");
    std::unique_lock lock(s.mutex_);
    return !s.wake_.wait_until(lock, until, [&s] { return s.cancelled_.load(); });
  }

  void attach(MuonSqliteSignal& s) {
    std::lock_guard lock(s.mutex_);
    s.Check();
    signal = &s;
    s.active_ = db;
  }

  bool detach() {
    if (!signal) return false;
    std::lock_guard lock(signal->mutex_);
    bool cancelled = signal->cancelled_;
    signal->active_ = nullptr;
    signal = nullptr;
    return cancelled;
  }

  static int authorize(void* self, int action, const char*, const char*, const char*, const char*) {
    auto& c = *static_cast<MuonSqliteConnection*>(self);
    switch (action) {
      case SQLITE_ATTACH: case SQLITE_DETACH: case SQLITE_SAVEPOINT: case SQLITE_PRAGMA:
      case SQLITE_CREATE_VTABLE: case SQLITE_DROP_VTABLE: return SQLITE_DENY;
      case SQLITE_TRANSACTION: return c.internal ? SQLITE_OK : SQLITE_DENY;
      case SQLITE_SELECT: case SQLITE_READ: case SQLITE_FUNCTION: case SQLITE_RECURSIVE: return SQLITE_OK;
      case SQLITE_INSERT: case SQLITE_UPDATE: case SQLITE_DELETE: break;
      default: c.ddl = true; break;
    }
    return c.read_only ? SQLITE_DENY : SQLITE_OK;
  }

  void control(const std::string& sql) {
    internal = true;
    auto rc = sqlite3_exec(db, sql.c_str(), nullptr, nullptr, nullptr);
    internal = false;
    check(rc);
  }

  bool wal(const char* pragma) {
    sqlite3_stmt* raw = nullptr;
    check(sqlite3_prepare_v2(db, pragma, -1, &raw, nullptr));
    Statement stmt(raw, sqlite3_finalize);
    auto rc = sqlite3_step(raw);
    if (rc != SQLITE_ROW) check(rc);
    auto mode = sqlite3_column_text(raw, 0);
    return mode && std::string_view(reinterpret_cast<const char*>(mode)) == "wal";
  }

  void Open(const std::filesystem::path& path, Options opts, MuonSqliteSignal& s) {
    read_only = opts.read_only;
    number = opts.number;
    const int flags = (read_only ? SQLITE_OPEN_READONLY : SQLITE_OPEN_READWRITE) |
        (opts.create ? SQLITE_OPEN_CREATE : 0) | SQLITE_OPEN_NOFOLLOW;
    const auto filename = path.u8string();
    check(sqlite3_open_v2(reinterpret_cast<const char*>(filename.c_str()), &db, flags, nullptr));
    if (!read_only && sqlite3_db_readonly(db, "main") != 0) fail("permission-denied");
    sqlite3_limit(db, SQLITE_LIMIT_LENGTH, MaxBytes);
    attach(s);
    timeout = opts.timeout;
    check(sqlite3_busy_handler(db, busy, this));
    sqlite3_progress_handler(db, 1000, progress, this);
    if (!wal("PRAGMA journal_mode")) {
      if (read_only) fail("io-error");
      try {
        if (!wal("PRAGMA journal_mode=WAL")) fail("io-error");
      } catch (const MuonServiceIoReply& error) {
        if (error.code != "busy" || !wal("PRAGMA journal_mode")) throw;
      }
    }
    control(opts.foreign_keys ? "PRAGMA foreign_keys=ON" : "PRAGMA foreign_keys=OFF");
    control(opts.normal ? "PRAGMA synchronous=NORMAL" : "PRAGMA synchronous=FULL");
    if (opts.cache) control("PRAGMA cache_size=-" + std::to_string(opts.cache));
    check(sqlite3_set_authorizer(db, authorize, this));
  }

  Statement Prepare(Json* input, bool query, const std::vector<uint8_t>& body) {
    ddl = false;
    auto sql = field(input, "sql");
    sqlite3_stmt* raw = nullptr;
    const char* tail = nullptr;
    check(sqlite3_prepare_v2(db, sql.c_str(), -1, &raw, &tail));
    Statement stmt(raw, sqlite3_finalize);
    if (!raw || std::string_view(tail).find_first_not_of(" \t\r\n") != std::string_view::npos) fail();
    // VACUUM opens its destination during step. Never step it as a read or outside our transaction.
    if (query && !sqlite3_stmt_readonly(raw)) fail();
    if (query != (sqlite3_column_count(raw) > 0)) fail();
    auto params = yyjson_obj_get(input, "params");
    if (params && !yyjson_is_arr(params)) fail();
    if (yyjson_arr_size(params) != static_cast<size_t>(sqlite3_bind_parameter_count(raw))) fail();
    size_t index, count;
    Json* param;
    size_t remaining = MaxBytes;
    yyjson_arr_foreach(params, index, count, param) {
      bind_value(raw, static_cast<int>(index + 1), param, body, remaining);
    }
    return stmt;
  }

  std::string Execute(Json* input, const std::vector<uint8_t>& body) {
    if (read_only) fail("permission-denied");
    auto stmt = Prepare(input, false, body);
    const auto rc = sqlite3_step(stmt.get());
    if (rc != SQLITE_DONE) {
      if (rc == SQLITE_ERROR && sqlite3_errmsg(db) &&
          std::string_view(sqlite3_errmsg(db)).find("VACUUM") != std::string_view::npos) fail("permission-denied");
      check(rc);
    }
    return R"({"changes":")" + std::to_string(ddl ? 0 : sqlite3_changes64(db)) +
        R"(","lastInsertRowId":")" + std::to_string(sqlite3_last_insert_rowid(db)) + R"("})";
  }

  std::string Row(sqlite3_stmt* stmt, std::vector<uint8_t>& bytes) const {
    std::string row = "{";
    const auto start = bytes.size();
    for (int i = 0; i < sqlite3_column_count(stmt); ++i) {
      auto key = sqlite3_column_name(stmt, i);
      if (!key) fail("resource-exhausted");
      if (i) row += ",";
      row += quote(key, std::char_traits<char>::length(key)) + ":" + column_value(stmt, i, number, binary ? &bytes : nullptr);
      if (row.size() + bytes.size() - start + 65 > MaxBytes) fail("size-limit");
    }
    return row + "}";
  }

  void release() {
    cursor.reset();
    cursor_id.clear();
    pending_row = false;
  }

  std::string Batch(bool first, std::vector<uint8_t>& bytes) {
    std::string json = R"({"rows":[)";
    for (int n = 0; n < 64; ++n) {
      signal->Check();
      int rc = pending_row ? SQLITE_ROW : sqlite3_step(cursor.get());
      pending_row = false;
      if (rc == SQLITE_DONE) {
        release();
        break;
      }
      if (rc != SQLITE_ROW) check(rc);
      auto start = bytes.size();
      auto row = Row(cursor.get(), bytes);
      if (n && json.size() + row.size() + bytes.size() + 40 > 256 * 1024) {
        bytes.resize(start);
        pending_row = true;
        break;
      }
      if (n) json += ",";
      json += row;
      if (first) {
        release();
        break;
      }
      if (json.size() + bytes.size() >= 256 * 1024) break;
    }
    json += "]";
    if (cursor) json += R"(,"cursor":")" + cursor_id + "\"";
    return json + "}";
  }

  std::string Run(const MuonServiceIoRequest& request, Json* input, MuonSqliteSignal& s, std::vector<uint8_t>& bytes) {
    const auto& op = request.operation;
    if (broken) fail("not-found");
    if (op == "sqlite.release") {
      if (cursor && field(input, "cursor") == cursor_id) release();
      return "null";
    }
    if (op == "sqlite.next") {
      if (!cursor || field(input, "cursor") != cursor_id) fail("not-found");
    } else if (cursor) fail("cursor-active");
    try {
      attach(s);
      if (op == "sqlite.query" || op == "sqlite.next") {
        bool first = false;
        if (op == "sqlite.query") {
          if (auto flag = yyjson_obj_get(input, "first")) first = boolean(flag);
          cursor = Prepare(input, true, request.body);
          std::set<std::string> names;
          for (int i = 0; i < sqlite3_column_count(cursor.get()); ++i) {
            auto key = sqlite3_column_name(cursor.get(), i);
            if (!key || !names.insert(key).second) fail();
          }
          cursor_id = std::to_string(next_id++);
        }
        auto result = Batch(first, bytes);
        if (detach()) fail("cancelled");
        return result;
      }
      if (op != "sqlite.execute" && op != "sqlite.transaction") fail();
      if (read_only) fail("permission-denied");
      control("BEGIN IMMEDIATE");
      std::string result;
      if (op == "sqlite.transaction") {
        auto statements = yyjson_obj_get(input, "statements");
        if (!yyjson_is_arr(statements)) fail();
        result = "[";
        size_t index, count;
        Json* item;
        yyjson_arr_foreach(statements, index, count, item) {
          s.Check();
          if (index) result += ",";
          result += Execute(item, request.body);
          if (result.size() >= MaxBytes) fail("size-limit");
        }
        result += "]";
      } else result = Execute(input, request.body);
      observe("commit");
      // The lock in detach linearizes cancellation with entry into COMMIT.
      if (detach()) fail("cancelled");
      control("COMMIT");
#ifdef MUON_SQLITE_TEST
      if (s.observe) s.observe("committed");
#endif
      return result;
    } catch (...) {
      auto cancelled = detach();
      release();
      if (!sqlite3_get_autocommit(db)) {
        try { control("ROLLBACK"); }
        catch (...) { broken = true; throw; }
      }
      if (cancelled) fail("cancelled");
      throw;
    }
  }
};

MuonSqliteOwner::MuonSqliteOwner(std::filesystem::path directory, std::string prefix, const std::string& grants, bool binary)
    : directory_(std::move(directory)), prefix_(std::move(prefix)), binary_(binary) {
  std::set<std::string> names;
  try {
    auto doc = parse(grants);
    size_t i, count;
    Json *key, *value;
    yyjson_obj_foreach(yyjson_doc_get_root(doc.get()), i, count, key, value) {
      auto name = text(key);
      if (!names.insert(normalize(name)).second) fail();
      auto mode = text(value);
      if (mode != "read" && mode != "read-write") fail();
      grants_.emplace(name, mode == "read-write");
    }
  } catch (const MuonServiceIoReply&) {
    grants_.clear();
  }
}

MuonServiceIoReply MuonSqliteOwner::Run(MuonServiceIoRequest request, std::shared_ptr<MuonSqliteSignal> signal) {
  try {
    if (!signal) signal = std::make_shared<MuonSqliteSignal>();
    if (request.body.size() > MaxBytes) fail("size-limit");
    auto doc = parse(request.parameters);
    auto input = yyjson_doc_get_root(doc.get());
    const auto& op = request.operation;
    if (op == "sqlite.open") {
      signal->Check();
      auto name = field(input, "name");
      normalize(name);
      auto grant = grants_.find(name);
      if (grant == grants_.end() || !directory_.is_absolute()) fail("permission-denied");
      auto opts = options(yyjson_obj_get(input, "options"), grant->second);
      auto path = directory_ / (prefix_ + name + ".db");
      if (std::filesystem::is_symlink(directory_)) fail("permission-denied");
      for (auto suffix : {"", "-wal", "-shm", "-journal"}) {
        auto entry = path;
        entry += suffix;
        if (std::filesystem::is_symlink(entry)) fail("permission-denied");
      }
      if (!opts.create && !std::filesystem::exists(path)) fail("not-found");
      auto connection = std::make_shared<MuonSqliteConnection>();
      auto id = std::to_string(next_id++);
      {
        // Reserve capacity before creating files. Other opens can proceed while
        // this one waits for a WAL lock, but the handle is not usable yet.
        std::lock_guard lock(mutex_);
        if (handles_.size() >= 64) fail("resource-exhausted");
        handles_.emplace(id, nullptr);
      }
      try {
        signal->Check();
        if (opts.create) std::filesystem::create_directories(directory_);
        connection->binary = binary_;
#if defined(__ANDROID__) || defined(__APPLE__)
        // Android may alias /data/user/0 to /data/data in the app mount namespace.
        // Apple's container and temporary paths can start with /var or /tmp.
        // Resolve the trusted application root only. NOFOLLOW still checks the
        // database directory and the logical file name.
        path = std::filesystem::canonical(directory_.parent_path()) / directory_.filename() / path.filename();
#endif
        connection->Open(path, opts, *signal);
        if (connection->detach()) fail("cancelled");
      } catch (...) {
        std::lock_guard lock(mutex_);
        handles_.erase(id);
        if (connection->detach()) fail("cancelled");
        throw;
      }
      std::lock_guard lock(mutex_);
      handles_.at(id) = std::move(connection);
      return {R"({"db":")" + id + R"("})"};
    }
    auto id = field(input, "db");
    std::shared_ptr<MuonSqliteConnection> connection;
    {
      std::lock_guard lock(mutex_);
      auto it = handles_.find(id);
      if (it == handles_.end() || !it->second) fail("not-found");
      connection = it->second;
      if (op == "sqlite.close") handles_.erase(it);
    }
    std::lock_guard lock(connection->mutex);
    if (op == "sqlite.close") {
      connection->broken = true;
      connection->release();
      return {};
    }
    MuonServiceIoReply reply;
    reply.metadata = connection->Run(request, input, *signal, reply.body);
    return reply;
  } catch (const MuonServiceIoReply& reply) {
    return reply;
  } catch (const std::filesystem::filesystem_error&) {
    return {"null", {}, "io-error", "SQLite filesystem error"};
  } catch (const std::bad_alloc&) {
    return {"null", {}, "resource-exhausted", "SQLite allocation failed"};
  }
}
