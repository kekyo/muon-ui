/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "services/muon_service_http.h"
#include "services/muon_service_files.h"
#include "services/muon_service_interface.h"
#include <yyjson.h>
#include <algorithm>
#include <charconv>
#include <fstream>
#include <set>
#include <string_view>

void MuonServiceIoCancellation::Cancel(bool timeout) {
  std::function<void()> interrupt;
  {
    std::lock_guard lock(mutex_);
    if (cancelled.load()) return;
    timed_out_.store(timeout);
    cancelled.store(true);
    interrupt = std::move(interrupt_);
  }
  if (interrupt) interrupt();
}
void MuonServiceIoCancellation::Bind(std::function<void()> interrupt) {
  {
    std::lock_guard lock(mutex_);
    if (!cancelled.load()) { interrupt_ = std::move(interrupt); return; }
  }
  if (interrupt) interrupt();
}
void MuonServiceIoCancellation::Check() const {
  if (cancelled.load()) throw MuonServiceIoError(timed_out_.load() ? "timeout" : "cancelled", "Service I/O interrupted");
}

static void Invalid() { throw MuonServiceIoError("invalid-input", "Invalid service HTTP request"); }
static std::string Lower(std::string value) {
  for (auto& c : value) if (c >= 'A' && c <= 'Z') c += 'a' - 'A';
  return value;
}
static bool Token(const std::string& value) {
  return !value.empty() && value.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&'*+-.^_`|~") == std::string::npos;
}
static bool SafeField(const std::string& value) {
  return std::all_of(value.begin(), value.end(), [](unsigned char c) { return c == 9 || (c >= 32 && c < 127); });
}
static std::string String(yyjson_val* value) {
  if (!yyjson_is_str(value)) Invalid();
  return {yyjson_get_str(value), yyjson_get_len(value)};
}
static std::string Quote(const std::string& value) {
  return EncodeMuonServiceValue({MUON_SERVICE_VALUE_STRING, {}, {}}, {value});
}
static auto Document(const std::string& json) {
  auto doc = std::unique_ptr<yyjson_doc, decltype(&yyjson_doc_free)>(yyjson_read(json.data(), json.size(), 0), yyjson_doc_free);
  if (!doc || !yyjson_is_obj(yyjson_doc_get_root(doc.get()))) Invalid();
  return doc;
}

// Resolve URI dot segments in the path only. Empty segments and the query retain their
// meaning on the server (RFC 3986 section 5.2.4), including a trailing directory slash.
static std::string NormalizeHttpTarget(std::string target) {
  if (target.find("/.") == std::string::npos) return target;
  const std::string_view original(target);
  const auto path = original.substr(0, original.find('?'));
  std::vector<std::string_view> segments;
  for (size_t start = 1; start <= path.size();) {
    const auto end = path.find('/', start);
    const auto segment = path.substr(start, end - start);
    if (segment == "." || segment == "..") {
      if (segment == ".." && !segments.empty()) segments.pop_back();
      if (end == std::string_view::npos) segments.emplace_back();
    } else {
      segments.push_back(segment);
    }
    if (end == std::string_view::npos) break;
    start = end + 1;
  }
  std::string result;
  result.reserve(target.size());
  for (const auto segment : segments) { result += '/'; result += segment; }
  result += original.substr(path.size());
  return result;
}

MuonServiceHttpHop ParseMuonServiceHttpUrl(const std::string& url) {
  if (url.empty() || url.size() > 8192 || std::any_of(url.begin(), url.end(), [](unsigned char c) {
    return c <= 32 || c >= 127 || c == '\\';
  })) Invalid();
  const auto scheme_end = url.find("://");
  if (scheme_end == std::string::npos) Invalid();
  MuonServiceHttpHop result;
  result.scheme = Lower(url.substr(0, scheme_end));
  if (result.scheme != "http" && result.scheme != "https") Invalid();
  const auto start = scheme_end + 3;
  const auto end = url.find_first_of("/?#", start);
  const auto authority = Lower(url.substr(start, end - start));
  if (authority.empty() || authority.find('@') != std::string::npos) Invalid();
  const bool ipv6 = authority.front() == '[';
  const auto host_end = ipv6 ? authority.find(']') : authority.find(':');
  if (ipv6 && (host_end == std::string::npos || host_end == 1)) Invalid();
  const auto host = authority.substr(0, host_end == std::string::npos ? host_end : host_end + (ipv6 ? 1 : 0));
  result.host = ipv6 ? host.substr(1, host.size() - 2) : host;
  if (result.host.empty() || result.host.find_first_not_of(ipv6 ? "abcdef0123456789:." :
      "abcdefghijklmnopqrstuvwxyz0123456789-.") != std::string::npos) Invalid();
  const unsigned standard = result.scheme == "https" ? 443U : 80U;
  auto port = standard;
  if (host.size() < authority.size()) {
    if (authority[host.size()] != ':') Invalid();
    const auto last = authority.data() + authority.size();
    const auto number = std::from_chars(authority.data() + host.size() + 1, last, port);
    if (number.ec != std::errc{} || number.ptr != last || !port || port > 65535) Invalid();
  }
  result.port = static_cast<uint16_t>(port);
  result.origin = result.scheme + "://" + host + (port == standard ? "" : ":" + std::to_string(port));
  const auto hash = url.find('#', start);
  result.target = end == std::string::npos ? "/" : url.substr(end, hash - end);
  if (result.target.empty() || result.target.front() == '?') result.target.insert(0, "/");
  result.target = NormalizeHttpTarget(std::move(result.target));
  return result;
}

void AddMuonServiceHttpHeader(MuonServiceHttpResult& result, std::string name, std::string value) {
  if (!Token(name) || !SafeField(value)) throw MuonServiceIoError("network-error", "Invalid HTTP response header");
  auto [it, inserted] = result.headers.try_emplace(Lower(std::move(name)), value);
  if (!inserted) it->second += ", " + value;
}
int MuonServiceHttpTimeout(const std::string& parameters) {
  const auto doc = Document(parameters);
  const auto value = yyjson_obj_get(yyjson_doc_get_root(doc.get()), "timeoutMs");
  if (!value) return 30000;
  if (!yyjson_is_uint(value) || !yyjson_get_uint(value) || yyjson_get_uint(value) > 120000) Invalid();
  return static_cast<int>(yyjson_get_uint(value));
}
static std::string Redirect(const MuonServiceHttpHop& hop, const std::string& location) {
  const auto delimiter = location.find_first_of("/?#");
  if (location.substr(0, delimiter).find(':') != std::string::npos) return location;
  if (location.starts_with("//")) return hop.scheme + ":" + location;
  const auto path = hop.target.substr(0, hop.target.find('?'));
  if (location.starts_with('/')) return hop.origin + location;
  if (location.starts_with('?')) return hop.origin + path + location;
  if (location.empty() || location.starts_with('#')) return hop.origin + hop.target;
  return hop.origin + path.substr(0, path.rfind('/') + 1) + location;
}
static std::string NormalizeOrigin(const std::string& value) {
  const auto origin = ParseMuonServiceHttpUrl(value);
  const auto delimiter = value.find_first_of("/?#", value.find("://") + 3);
  if (delimiter != std::string::npos && value.substr(delimiter) != "/") Invalid();
  return origin.origin;
}

MuonServiceHttpApprovals::MuonServiceHttpApprovals(const std::string& policy, std::filesystem::path store)
    : store_(std::move(store)) {
  const auto permissions = Document(policy);
  const auto http = yyjson_obj_get(yyjson_doc_get_root(permissions.get()), "http");
  const auto user = yyjson_obj_get(http, "userApprovedOrigins");
  enabled_ = yyjson_is_true(yyjson_obj_get(user, "enabled")) &&
             yyjson_is_true(yyjson_obj_get(user, "httpsOnly"));
}

static std::string ApprovedOrigin(const std::string& value) {
  auto origin = NormalizeOrigin(value);
  if (!origin.starts_with("https://") || origin.size() > 270) Invalid();
  return origin;
}

void MuonServiceHttpApprovals::Load() {
  if (loaded_) return;
  if (!store_.empty() && std::filesystem::exists(store_)) {
    std::set<std::string> saved;
    if (std::filesystem::file_size(store_) > 128 * 271) Invalid();
    std::ifstream file(store_, std::ios::binary);
    file.exceptions(std::ios::badbit);
    std::string line;
    while (std::getline(file, line)) {
      if (line != ApprovedOrigin(line) || saved.size() == 128 || !saved.insert(line).second) Invalid();
    }
    if (!file.eof()) throw MuonServiceIoError("io-error", "Cannot read service approvals");
    persistent_ = std::move(saved);
    session_ = persistent_;
  }
  loaded_ = true;
}

void MuonServiceHttpApprovals::Save(const std::set<std::string>& origins) {
  if (store_.empty()) throw MuonServiceIoError("unsupported", "No permission store");
  std::filesystem::create_directories(store_.parent_path());
  auto temporary = store_;
  temporary += ".tmp";
  std::ofstream file(temporary, std::ios::binary | std::ios::trunc);
  file.exceptions(std::ios::badbit | std::ios::failbit);
  for (const auto& origin : origins) file << origin << '\n';
  file.close();
  std::filesystem::rename(temporary, store_);
}

bool MuonServiceHttpApprovals::Allows(const std::string& origin) {
  if (!enabled_) return false;
  std::lock_guard guard(mutex_);
  Load();
  return session_.contains(origin);
}

std::string MuonServiceHttpApprovals::Command(const std::string& operation, const std::string& value) {
  if (!enabled_) throw MuonServiceIoError("permission-denied", "User approval disabled for this service");
  std::lock_guard guard(mutex_);
  Load();
  if (operation == "getApprovedHttpOrigins") {
    std::string list;
    for (const auto& origin : session_) {
      if (!list.empty()) list += ",";
      list += "{\"origin\":" + Quote(origin) + ",\"persistent\":" +
              (persistent_.contains(origin) ? "true}" : "false}");
    }
    return "{\"origins\":[" + list + "]}";
  }
  const auto origin = ApprovedOrigin(value);
  const auto result = "{\"origin\":" + Quote(origin);
  if (operation == "checkHttpOrigin") return result + "}";
  const bool revoke = operation == "revokeHttpOrigin";
  if (!revoke && operation != "approveHttpOrigin" && operation != "persistHttpOrigin") Invalid();
  if (!revoke && !session_.contains(origin) && session_.size() >= 128)
    throw MuonServiceIoError("resource-exhausted", "Too many approved origins");
  if ((revoke && persistent_.contains(origin)) || operation == "persistHttpOrigin") {
    auto next = persistent_;
    if (revoke) next.erase(origin);
    else next.insert(origin);
    Save(next);
    persistent_ = std::move(next);
  }
  if (revoke) return session_.erase(origin) ? R"({"revoked":true})" : R"({"revoked":false})";
  session_.insert(origin);
  return result + ",\"approved\":true,\"persistent\":" + (persistent_.contains(origin) ? "true}" : "false}");
}

static bool IsDnsLabel(std::string_view label) {
  return !label.empty() && label.size() <= 63 && label.front() != '-' && label.back() != '-' &&
         label.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789-") == std::string_view::npos;
}

static bool IsDnsSuffix(std::string_view host) {
  if (host.size() > 251 || host.find('.') == std::string_view::npos) return false;
  for (;;) {
    const auto dot = host.find('.');
    if (!IsDnsLabel(host.substr(0, dot))) return false;
    if (dot == std::string_view::npos) return host.find_first_not_of("0123456789") != std::string_view::npos;
    host.remove_prefix(dot + 1);
  }
}

class ServiceOrigins {
 public:
  explicit ServiceOrigins(yyjson_val* http) {
    const auto list = yyjson_obj_get(http, "origins");
    if (yyjson_arr_size(list) > 128) Invalid();
    for (size_t i = 0; i < yyjson_arr_size(list); ++i) {
      const auto value = String(yyjson_arr_get(list, i));
      if (value.starts_with("https://*.")) {
        const auto base = NormalizeOrigin("https://" + value.substr(10));
        if (!IsDnsSuffix(ParseMuonServiceHttpUrl(base).host)) Invalid();
        suffixes_.insert(base.substr(8));
      } else {
        fixed_.insert(NormalizeOrigin(value));
      }
    }
  }

  bool Allows(const MuonServiceHttpHop& hop) const {
    if (fixed_.contains(hop.origin)) return true;
    if (suffixes_.empty() || hop.scheme != "https" || hop.host.size() > 253) return false;
    const auto dot = hop.host.find('.');
    return dot != std::string::npos && IsDnsLabel(std::string_view(hop.host).substr(0, dot)) &&
           suffixes_.contains(hop.origin.substr(8 + dot + 1));
  }

 private:
  std::set<std::string> fixed_;
  std::set<std::string> suffixes_;
};

MuonServiceIoReply RunMuonServiceHttp(const std::string& policy, const MuonServiceIoRequest& request,
    const MuonServiceHttpTransport& transport, MuonServiceIoCancellation& cancel,
    const std::shared_ptr<MuonServiceHttpApprovals>& approvals) {
  const auto permissions = Document(policy);
  const ServiceOrigins origins(yyjson_obj_get(yyjson_doc_get_root(permissions.get()), "http"));
  const auto options = Document(request.parameters);
  const auto root = yyjson_doc_get_root(options.get());
  auto hop = ParseMuonServiceHttpUrl(String(yyjson_obj_get(root, "url")));
  hop.method = yyjson_obj_get(root, "method") ? String(yyjson_obj_get(root, "method")) : "GET";
  if (!Token(hop.method) || hop.method.size() > 32 || Lower(hop.method) == "connect" || Lower(hop.method) == "trace") Invalid();
  const auto representation = yyjson_obj_get(root, "responseType") ? String(yyjson_obj_get(root, "responseType")) : "bytes";
  if (representation != "text" && representation != "bytes") Invalid();
  auto headers = yyjson_obj_get(root, "headers");
  if (headers && !yyjson_is_obj(headers)) Invalid();
  size_t i, max, header_bytes = 0; yyjson_val *key, *value;
  yyjson_obj_foreach(headers, i, max, key, value) {
    const auto name = Lower(String(key));
    const auto field = String(value);
    static const std::set<std::string> forbidden{"host","content-length","connection","transfer-encoding","upgrade","expect","proxy-authorization","proxy-connection","te","trailer"};
    header_bytes += name.size() + field.size() + 4;
    if (!Token(name) || !SafeField(field) || forbidden.contains(name) || !hop.headers.emplace(name, field).second) Invalid();
    if (header_bytes > MuonHttpHeaderLimit || i >= 128) throw MuonServiceIoError("size-limit", "Too many HTTP headers");
  }
  if (const auto text = yyjson_obj_get(root, "text")) {
    if (!request.body.empty()) Invalid();
    const auto content = String(text);
    hop.body.assign(content.begin(), content.end());
  } else hop.body = request.body;
  if (hop.body.size() > MuonHttpBodyLimit) throw MuonServiceIoError("size-limit", "HTTP request exceeds 1 MiB");
  if (!hop.body.empty() && (hop.method == "GET" || hop.method == "HEAD")) Invalid();
  const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(MuonServiceHttpTimeout(request.parameters));
  for (unsigned redirects = 0;; ++redirects) {
    cancel.Check();
    if (!transport || (!origins.Allows(hop) && !(approvals && approvals->Allows(hop.origin))))
      throw MuonServiceIoError("permission-denied", "HTTP destination is not allowed");
    hop.timeout_ms = static_cast<int>(std::chrono::ceil<std::chrono::milliseconds>(deadline - std::chrono::steady_clock::now()).count());
    if (hop.timeout_ms <= 0) throw MuonServiceIoError("timeout", "HTTP deadline expired");
    const auto response = transport(hop, cancel);
    cancel.Bind({});
    cancel.Check();
    if (response.body.size() > MuonHttpBodyLimit) throw MuonServiceIoError("size-limit", "HTTP response exceeds 1 MiB");
    const auto status = response.status;
    const auto location = response.headers.find("location");
    if (location != response.headers.end() && (status == 301 || status == 302 || status == 303 || status == 307 || status == 308)) {
      if (redirects >= 5) throw MuonServiceIoError("redirect-limit", "Too many HTTP redirects");
      auto next = ParseMuonServiceHttpUrl(Redirect(hop, location->second));
      next.headers = std::move(hop.headers);
      if (next.origin != hop.origin) { next.headers.erase("authorization"); next.headers.erase("cookie"); }
      if ((status == 303 && hop.method != "HEAD") || ((status == 301 || status == 302) && hop.method == "POST")) {
        next.method = "GET"; next.headers.erase("content-type");
      } else { next.method = std::move(hop.method); next.body = std::move(hop.body); }
      hop = std::move(next);
      continue;
    }
    MuonServiceIoReply result;
    result.metadata = "{\"status\":" + std::to_string(status) + ",\"headers\":{";
    bool first = true;
    for (const auto& [name, field] : response.headers) {
      if (!first) result.metadata += ',';
      first = false;
      result.metadata += Quote(name) + ':' + Quote(field);
    }
    result.metadata += '}';
    if (representation == "text") result.metadata += ",\"text\":" + Quote({response.body.begin(), response.body.end()});
    else result.body = response.body;
    result.metadata += '}';
    return result;
  }
}
