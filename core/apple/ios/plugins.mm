// muon - registered frameworks run on the main CFRunLoop.
#import "plugins.h"
#include "plugins/muon_plugin_runtime.h"
#include <cardio.h>
#include <dlfcn.h>
#include <cmath>
#include <cstring>
#include <limits>

static std::vector<std::string> Strings(NSArray* values) {
  std::vector<std::string> result;
  for (NSString* value in values) result.emplace_back(value.UTF8String);
  return result;
}

static bool Decode(id arg, MuonRpcValue& out) {
  if (out.type.type == MUON_TYPE_STRING) {
    if (![arg isKindOfClass:NSString.class]) return false;
    out.string_value = [arg UTF8String];
    return out.string_value.size() == [arg lengthOfBytesUsingEncoding:NSUTF8StringEncoding];
  }
  if (out.type.type == MUON_TYPE_BUFFER_VIEW) {
    if (![arg isKindOfClass:NSDictionary.class] || ![arg[@"bytes"] isKindOfClass:NSString.class]) return false;
    NSData* data = [[NSData alloc] initWithBase64EncodedString:arg[@"bytes"] options:0];
    if (!data) return false;
    out.binary = {CreateMuonRpcOwnedBuffer(data.length),0,data.length};
    if (data.length) std::memcpy(GetMuonRpcBinaryData(out.binary), data.bytes, data.length);
    return true;
  }
  if (![arg isKindOfClass:NSNumber.class]) return false;
  const auto number = [arg doubleValue];
  if (!std::isfinite(number)) return false;
  switch (out.type.type) {
    case MUON_TYPE_BOOL: out.bool_value = [arg boolValue]; return true;
    case MUON_TYPE_I32:
      if (number < INT32_MIN || number > INT32_MAX || std::trunc(number) != number) return false;
      out.i32_value = [arg intValue]; return true;
    case MUON_TYPE_U32:
      if (number < 0 || number > UINT32_MAX || std::trunc(number) != number) return false;
      out.u32_value = [arg unsignedIntValue]; return true;
    case MUON_TYPE_F64: out.f64_value = number; return true;
    default: return false;
  }
}

static id Encode(const MuonRpcValue& value) {
  switch (value.type.type) {
    case MUON_TYPE_VOID: return NSNull.null;
    case MUON_TYPE_BOOL: return @(value.bool_value);
    case MUON_TYPE_I32: return @(value.i32_value);
    case MUON_TYPE_U32: return @(value.u32_value);
    case MUON_TYPE_F64: return @(value.f64_value);
    case MUON_TYPE_STRING: return [NSString stringWithUTF8String:value.string_value.c_str()];
    case MUON_TYPE_BUFFER_VIEW: {
      NSData* data = [NSData dataWithBytes:GetMuonRpcBinaryData(value.binary) length:value.binary.size];
      return @{@"bytes":[data base64EncodedStringWithOptions:0]};
    }
    default: return nil;
  }
}

@implementation MuonNativePlugins {
  std::shared_ptr<cardio::dispatcher_host_cfrunloop_auto> _host;
  std::shared_ptr<MuonPluginRuntime> _runtime;
  int _generation;
}
- (instancetype)initWithEntries:(NSArray*)entries {
  self = [super init];
  if (!self) return nil;
  std::vector<MuonPluginRuntimeLoadEntry> plugins;
  for (NSDictionary* entry in entries) {
    NSString* name = entry[@"framework"];
    if (!name) continue;
    if (![name.lastPathComponent isEqual:name] || [name hasPrefix:@"."]) return nil;
    NSString* path = [NSString stringWithFormat:@"%@/%@.framework/%@",
        NSBundle.mainBundle.privateFrameworksPath,name,name];
    MuonPluginRuntimeLoadEntry item;
    item.plugin = [entry[@"name"] UTF8String];
    item.has_library_locator = true;
    item.library_locator = path.fileSystemRepresentation;
    item.has_expected_function_paths = true;
    item.expected_function_paths = Strings(entry[@"expectedFunctions"]);
    for (NSString* key in entry[@"config"])
      item.config.push_back({key.UTF8String,[entry[@"config"][key] UTF8String]});
    std::string error;
    if (item.expected_function_paths.empty() ||
        !CreateMuonPluginPolicy(Strings(entry[@"allow"]), &item.plugin_policy, &error)) return nil;
    plugins.push_back(std::move(item));
  }
  if (plugins.empty()) return self;
  _generation = 1;
  _host = std::make_shared<cardio::dispatcher_host_cfrunloop_auto>();
  MuonPluginRuntimeServices services;
  services.dispatcher = _host.get();
  services.is_owner_thread = [] { return bool(NSThread.isMainThread); };
  services.post_owner_task = [](std::function<void()> task) {
    dispatch_async(dispatch_get_main_queue(), ^{ task(); });
    return true;
  };
  services.allocate_buffer = [](size_t size, std::string*) {return CreateMuonRpcOwnedBuffer(size);};
  services.is_owner_available = [](const MuonRpcOwner& owner) { return IsValidMuonRpcOwner(owner); };
  services.send_message = [](const MuonRpcMessage&, std::string* error) {
    if (error) *error = "Renderer callbacks unavailable in iOS plugins";
    return false;
  };
  services.emit_log = [](MuonPluginRuntimeLogSource,muon_log_level,const std::string& text) {
    NSLog(@"Muon plugin: %s",text.c_str());
  };
  services.open_library = [](const std::string& path,std::string* error) {
    auto handle = dlopen(path.c_str(),RTLD_NOW | RTLD_LOCAL);
    if (!handle && error) *error = dlerror();
    return handle;
  };
  services.find_symbol = [](void* handle,const char* name) { return dlsym(handle,name); };
  services.close_library = [](void* handle) { dlclose(handle); };
  _runtime = std::make_shared<MuonPluginRuntime>("",std::move(plugins),std::move(services));
  if (!_runtime->GetStartupError().empty()) {
    NSLog(@"Muon framework startup failed: %s",_runtime->GetStartupError().c_str());
    return nil;
  }
  return self;
}
- (void)invoke:(NSDictionary*)call completion:(void (^)(id, NSString*))reply {
  if (!_runtime || ![call[@"callId"] isKindOfClass:NSNumber.class]) {
    reply(nil,@"Unavailable plugin"); return;
  }
  for (const auto& fn : _runtime->GetFunctions()) {
    if (CreateMuonFunctionPublicPath(fn) != [call[@"functionPath"] UTF8String]) continue;
    NSArray* args = call[@"arguments"];
    if (args.count != fn.arg_types.size()) break;
    MuonRpcCallRequest request;
    request.owner = {1,"main",_generation};
    request.call_id = [call[@"callId"] unsignedIntValue];
    request.function_id = fn.id;
    for (NSUInteger i=0;i<args.count;++i) {
      MuonRpcValue arg;
      arg.type = fn.arg_types[i];
      if (!Decode(args[i],arg)) { reply(nil,@"Invalid native argument"); return; }
      request.arguments.push_back(std::move(arg));
    }
    _runtime->Invoke(request,[reply](const MuonRpcCallResult& result) {
      if (!result.success) { reply(nil,[NSString stringWithUTF8String:result.error_message.c_str()]); return; }
      id encoded = Encode(result.value);
      reply(encoded,encoded ? nil : @"Unsupported native result");
    });
    return;
  }
  reply(nil,@"Invalid plugin function or arguments");
}
- (void)releasePage {
  if (_runtime) {
    _runtime->ReleaseFunctionBrowser(1);
    ++_generation;
  }
}
- (void)dealloc {
  if (_runtime) {
    auto runtime = _runtime;
    auto host = _host;
    runtime->Stop([runtime,host] { dispatch_async(dispatch_get_main_queue(), ^{ (void)runtime; (void)host; }); });
  }
}
@end
