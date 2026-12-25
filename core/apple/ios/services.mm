// muon - In-process foreground services share the portable broker and lifecycle.
#import "services.h"
#include "../muon_file_work.h"
#include "services/muon_native_service_host.h"
#include "services/muon_native_service_library.h"
#include "services/muon_quickjs_service_host.h"
#include "services/muon_service_execution_router.h"
#include "services/muon_service_broker.h"
#include "sqlite/muon_sqlite_session.h"
#include <map>
#include <stdexcept>

namespace {
using Task = std::function<void()>;
using Reply = void (^)(id, NSString*);
using namespace std::chrono_literals;

void Post(Task task) {
  dispatch_async(dispatch_get_main_queue(), ^{ task(); });
}

// WebKit and both service runtimes own their connection queues on the main
// thread. Only blocking SQLite work leaves that thread.
static void Submit(Task work, std::function<void(std::string)> complete) {
  SubmitMuonAppleFileWork(std::move(work), [complete = std::move(complete)](std::exception_ptr error) {
    Post([complete, error] { complete(error ? "SQLite worker failed" : ""); });
  });
}

static std::string Json(NSDictionary* value) {
  NSData* data = [NSJSONSerialization dataWithJSONObject:value options:0 error:nil];
  if (!data) throw std::invalid_argument("Invalid SQLite permissions");
  return {static_cast<const char*>(data.bytes), data.length};
}

Task Delay(std::chrono::milliseconds delay, Task task) {
  auto work = std::make_shared<Task>(std::move(task));
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW,delay.count()*NSEC_PER_MSEC),
    dispatch_get_main_queue(), ^{
      auto pending = std::move(*work);
      if (pending) pending();
    });
  return [work] { *work = {}; };
}

void Log(const std::string& name,muon_log_level,const std::string& message) {
  NSLog(@"Service %s: %s",name.c_str(),message.c_str());
}

NSString* Text(const std::string& text) {
  return [NSString stringWithUTF8String:text.c_str()];
}

std::string String(id value) {
  if (![value isKindOfClass:NSString.class] || ![value UTF8String])
    throw std::invalid_argument("Expected service string");
  return [value UTF8String];
}

struct Host {
  std::map<std::string,MuonNativeServiceSpec> native;
  std::map<std::string,MuonQuickJsServiceSpec> scripts;
  std::map<uint64_t,Reply> waiting;
  std::map<std::string,MuonServiceReference> references;
  uint64_t page = 1;
  std::unique_ptr<MuonSqlitePages> sqlite;
  MuonNativeServiceHost library{{LoadMuonNativeServiceFactory,Post,Log,Delay}};
  MuonQuickJsServiceHost quick{{Post,Delay,Log,
    [this](const std::string& id,uint64_t generation,const std::string& error) {
      controller->RuntimeExited(id,generation,error);
    },{64*1024*1024,512*1024,500ms},5s}};
  std::unique_ptr<MuonServiceController> controller;
  std::unique_ptr<MuonServiceBroker> broker;

  Host(NSString* resources, NSDictionary* databases) {
    NSURL* support = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory
                                                         inDomains:NSUserDomainMask].firstObject;
    const auto directory = std::filesystem::path(String(support.path)) / "muon-sqlite";
    NSMutableDictionary* grants = [NSMutableDictionary dictionary];
    for (NSString* name in databases) {
      NSString* mode = databases[name][@"pageAccess"];
      if (mode) grants[name] = mode;
    }
    sqlite = std::make_unique<MuonSqlitePages>(directory, "", Json(grants), Submit);
    NSData* bytes = [NSData dataWithContentsOfFile:[resources stringByAppendingString:@"/muon-services.json"]];
    NSDictionary* registry = bytes ? [NSJSONSerialization JSONObjectWithData:bytes options:0 error:nil] : nil;
    std::vector<MuonServiceDefinition> definitions;
    for (NSString* name in registry[@"services"]) {
      NSDictionary* entry = registry[@"services"][name];
      auto identity = String(name);
      definitions.push_back({identity,false,std::nullopt});
      NSURL* data = [[support URLByAppendingPathComponent:@"muon-services"] URLByAppendingPathComponent:name];
      if (![NSFileManager.defaultManager createDirectoryAtURL:data withIntermediateDirectories:YES attributes:nil error:nil])
        throw std::runtime_error("Cannot create service data directory");
      std::vector<std::pair<std::string,std::string>> settings;
      for (NSString* key in entry[@"config"]) settings.emplace_back(String(key),String(entry[@"config"][key]));
      MuonServiceIoSettings io;
      NSDictionary* permissions = entry[@"io"][@"sqlite"];
      if (permissions) {
        io.policy = Json(@{@"sqlite":permissions});
        io.submit = Submit;
        ConfigureMuonServiceSqlite(io, directory, "");
      }
      if ([entry[@"runtime"] isEqual:@"native"]) {
        NSString* file = entry[@"library"];
        NSString* path = [NSString stringWithFormat:@"%@/%@.framework/%@",NSBundle.mainBundle.privateFrameworksPath,file,file];
        native[identity] = {identity,String(path),String(data.path),settings};
        native[identity].io = std::move(io);
      } else {
        NSString* path = [resources stringByAppendingPathComponent:entry[@"script"]];
        NSData* source = [NSData dataWithContentsOfFile:path];
        if (!source.length) throw std::runtime_error("Missing QuickJS module");
        scripts[identity] = {identity,String(path.lastPathComponent),
            std::string(static_cast<const char*>(source.bytes),source.length),String(data.path),settings};
        scripts[identity].io = std::move(io);
      }
    }
    MuonServiceBackend backend;
    backend.post = Post;
    backend.notify = [this](const MuonServiceEvent& event){ Notify(event); };
    backend.start = [this](const MuonServiceSnapshot& state,auto done) {
      if (native.count(state.id)) library.Start(MuonServiceSpecForGeneration(native.at(state.id),state),state.generation,std::move(done));
      else quick.Start(MuonServiceSpecForGeneration(scripts.at(state.id),state),state.generation,std::move(done));
    };
    backend.stop = [this](const MuonServiceSnapshot& state,auto done) {
      if (native.count(state.id)) library.Stop(state.id,state.generation,std::move(done),state.stop);
      else quick.Stop(state.id,state.generation,std::move(done),state.stop);
    };
    backend.save_autostart = [](const auto&,bool,auto done){ done("Autostart is unavailable on iOS"); };
    controller = std::make_unique<MuonServiceController>(definitions,std::move(backend));
    auto execution = RouteMuonServiceExecutions({library.Execution(),quick.Execution()},
      [this](const auto& id){return native.count(id)?0u:1u;});
    broker = std::make_unique<MuonServiceBroker>(*controller,std::move(execution));
    controller->Activate();
  }

  void Notify(const MuonServiceEvent& event) {
    if (!event.reference) return;
    const auto& ref = *event.reference;
    auto key = std::to_string(ref.id);
    if (event.kind == MuonServiceEventKind::Invalidated) {
      broker->Release(ref);
      references.erase(key);
    }
    auto it = waiting.find(ref.id);
    if (it == waiting.end()) return;
    if (event.kind != MuonServiceEventKind::Acquired && event.kind != MuonServiceEventKind::AcquireFailed) return;
    Reply reply = it->second;
    waiting.erase(it);
    if (event.kind == MuonServiceEventKind::AcquireFailed) {reply(nil,Text(event.error));return;}
    references.emplace(key,ref);
    NSDictionary* fields = @{@"serviceId":Text(ref.service_id),@"refId":Text(key),
                             @"generation":Text(std::to_string(ref.generation))};
    reply([[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:fields options:0 error:nil]
        encoding:NSUTF8StringEncoding],nil);
  }

  void Close() {
    const auto owner = std::to_string(page++);
    sqlite->Release(owner);
    broker->CloseOwner(owner);
    controller->ReleaseOwner(owner);
    for (const auto& entry:waiting) entry.second(nil,@"Service owner closed");
    waiting.clear();
    references.clear();
  }

  void Invoke(NSString* method,NSDictionary* request,Reply reply) {
    auto id = String(request[@"serviceId"]);
    if ([method isEqual:@"muon.services.acquire"]) {
      auto ref = controller->Acquire(id,std::to_string(page));
      if (!ref) throw std::invalid_argument("Service unavailable");
      waiting.emplace(ref->id,[reply copy]);
      return;
    }
    auto key = String(request[@"refId"]);
    auto ref = references.at(key);
    if (id != ref.service_id || String(request[@"generation"]) != std::to_string(ref.generation))
      throw std::invalid_argument("Stale service reference");
    if ([method isEqual:@"muon.services.release"]) {
      broker->Release(ref);
      controller->Release(ref);
      references.erase(key);
      reply(@"null",nil);
      return;
    }
    if (![method isEqual:@"muon.services.rpc"] || ![request[@"payload"] isKindOfClass:NSDictionary.class])
      throw std::invalid_argument("Unsupported service operation");
    NSData* payload = [NSJSONSerialization dataWithJSONObject:request[@"payload"] options:0 error:nil];
    broker->Request(ref,String(request[@"action"]),
      std::string(static_cast<const char*>(payload.bytes),payload.length),
      [reply](const std::string& value) { reply(Text(value),nil); });
  }
};
}

@implementation MuonServices {
  std::shared_ptr<Host> _host;
}
- (instancetype)initWithResources:(NSString*)resources databases:(NSDictionary*)databases {
  self = [super init];
  if (self) {
    try { _host = std::make_shared<Host>(resources, databases); }
    catch (const std::exception& error) { NSLog(@"Service startup: %s",error.what()); return nil; }
  }
  return self;
}
- (void)invoke:(NSString*)method json:(NSString*)json completion:(Reply)reply {
  if (![json isKindOfClass:NSString.class]) {reply(nil,@"Expected service JSON"); return;}
  if ([method isEqual:@"muon.sqlite.open"]) {
    // Only the native document lifecycle can supply or advance the owner ID.
    const auto page = _host->page;
    NSData* data = [json dataUsingEncoding:NSUTF8StringEncoding];
    if (!data.length) { reply(nil,@"Invalid SQLite request"); return; }
    _host->sqlite->Run(std::to_string(page), {static_cast<const char*>(data.bytes),data.length},
        [host = std::weak_ptr<Host>(_host), page, reply](std::string value) {
          if (auto current = host.lock(); current && current->page == page) reply(Text(value),nil);
          else reply(nil,@"Expired document");
        });
    return;
  }
  NSDictionary* request = [NSJSONSerialization JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
  if (![request isKindOfClass:NSDictionary.class]) {reply(nil,@"Invalid service request");return;}
  try { _host->Invoke(method,request,reply); }
  catch (const std::exception& error) { reply(nil,[NSString stringWithUTF8String:error.what()]); }
}
- (void)releasePage { _host->Close(); }
@end
