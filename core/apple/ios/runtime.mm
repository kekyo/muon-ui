// muon - UIKit entry point, local asset handler and per-document RPC.
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <WebKit/WebKit.h>
#include "config/muon_glob.h"
#import "plugins.h"
#import "services.h"

static BOOL Matches(NSArray* patterns, NSString* target, const char* separator) {
  if (![patterns isKindOfClass:NSArray.class] || !target.UTF8String) return NO;
  for (NSString* pattern in patterns) {
    if (![pattern isKindOfClass:NSString.class]) continue;
    MuonGlob glob;
    std::string error;
    if (CompileMuonGlob(pattern.UTF8String, separator, &glob, &error) &&
        IsMuonGlobMatch(glob, target.UTF8String)) return YES;
  }
  return NO;
}

static BOOL SameOrigin(NSURL* a, NSURL* b) {
  return [a.scheme isEqual:b.scheme] && [a.host isEqual:b.host] &&
         a.port.integerValue == b.port.integerValue && !a.user && !a.password;
}

static NSString* Resources() {
  return [NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"MuonResources"];
}

static NSString* Mime(NSString* path) {
  NSString* ext = path.pathExtension.lowercaseString;
  if ([ext isEqual:@"js"] || [ext isEqual:@"mjs"]) return @"text/javascript";
  if ([ext isEqual:@"wasm"]) return @"application/wasm";
  return [UTType typeWithFilenameExtension:ext].preferredMIMEType ?: @"application/octet-stream";
}

typedef void (^Reply)(id, NSString*);

@interface MuonBridge : NSObject <WKURLSchemeHandler, WKScriptMessageHandlerWithReply, WKNavigationDelegate>
@property (nonatomic, strong) NSURL* start;
@property (nonatomic, strong) NSDictionary* plugin;
@property (nonatomic) NSUInteger generation;
@property (nonatomic) BOOL suspended;
@property (nonatomic, strong) MuonNativePlugins* native;
@property (nonatomic, strong) MuonServices* services;
@property (nonatomic, strong) dispatch_queue_t io;
@end

@implementation MuonBridge
- (void)webView:(WKWebView*)view startURLSchemeTask:(id<WKURLSchemeTask>)task {
  NSURL* url = task.request.URL;
  NSString* root = [Resources() stringByAppendingString:@"/assets/main/"];
  NSString* path = [root stringByAppendingPathComponent:url.path ?: @""];
  if ([path hasSuffix:@"/"]) path = [path stringByAppendingString:@"index.html"];
  path = path.stringByStandardizingPath;
  NSData* bytes = nil;
  if ([url.host isEqual:@"main"] && !url.port && [path hasPrefix:root] &&
      [task.request.HTTPMethod isEqual:@"GET"]) {
    bytes = [NSData dataWithContentsOfFile:path options:NSDataReadingMappedIfSafe error:nil];
  }
  if (!bytes) {
    [task didFailWithError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorFileDoesNotExist userInfo:nil]];
    return;
  }
  [task didReceiveResponse:[[NSHTTPURLResponse alloc] initWithURL:url statusCode:200
      HTTPVersion:@"HTTP/1.1" headerFields:@{@"Content-Type":Mime(path),@"Access-Control-Allow-Origin":@"*"}]];
  [task didReceiveData:bytes];
  [task didFinish];
}

- (void)webView:(WKWebView*)view stopURLSchemeTask:(id<WKURLSchemeTask>)task {
  // Asset reads complete synchronously before returning to WebKit.
}

- (void)webView:(WKWebView*)view decidePolicyForNavigationAction:(WKNavigationAction*)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
  decision(action.targetFrame.mainFrame && SameOrigin(action.request.URL,self.start)
    ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView*)view didStartProvisionalNavigation:(WKNavigation*)navigation {
  [self releasePage];
}
- (void)releasePage {
  [self.services releasePage];
  [self.native releasePage];
  ++self.generation;
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView*)view {
  [self releasePage];
}
- (BOOL)permits:(WKScriptMessage*)message call:(NSDictionary*)call {
  WKSecurityOrigin* origin = message.frameInfo.securityOrigin;
  NSURL* url = message.frameInfo.request.URL;
  NSString* path = call[@"functionPath"];
  if (self.suspended || !message.frameInfo.mainFrame || !SameOrigin(url,self.start) ||
      ![origin.protocol isEqual:self.start.scheme] || ![origin.host isEqual:self.start.host] ||
      origin.port != self.start.port.integerValue || ![path isKindOfClass:NSString.class] ||
      !Matches(self.plugin[@"pages"] ?: @[@"asset://main/**"],url.absoluteString,"/")) return NO;
  BOOL granted = NO;
  for (NSDictionary* entry in self.plugin[@"plugins"]) {
    if ([path isEqual:@"muon.sqlite.open"] && ![entry[@"name"] isEqual:@"internal"]) continue;
    if (Matches(entry[@"allow"],path,".") &&
        ([entry[@"name"] isEqual:@"internal"] || [entry[@"expectedFunctions"] containsObject:path])) granted = YES;
  }
  if (!granted) return NO;
  if ([self.plugin[@"mode"] isEqual:@"simple"]) return YES;
  for (NSDictionary* entry in self.plugin[@"capabilities"]) {
    if ([entry[@"id"] isEqual:call[@"capabilityId"]] && Matches(entry[@"allow"],path,".")) return YES;
  }
  return NO;
}

- (void)userContentController:(WKUserContentController*)controller
      didReceiveScriptMessage:(WKScriptMessage*)message replyHandler:(Reply)reply {
  NSDictionary* call = message.body;
  if (![call isKindOfClass:NSDictionary.class] || ![call[@"type"] isEqual:@"call"] ||
      ![call[@"version"] isEqual:@1] || ![call[@"arguments"] isKindOfClass:NSArray.class] ||
      ![self permits:message call:call]) {
    NSLog(@"Muon access denied for frame %@ on %@",message.frameInfo.securityOrigin.host,message.frameInfo.request.URL.scheme);
    reply(nil,@"Muon access denied");
    return;
  }
  NSString* method = call[@"functionPath"];
  if ([method isEqual:@"muon.environments.getRuntimeInfo"]) {
    NSDictionary* info = @{@"platform":@"ios", @"appId":NSBundle.mainBundle.bundleIdentifier};
    reply([[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:info options:0 error:nil]
                               encoding:NSUTF8StringEncoding],nil);
    return;
  }
  if ([method hasPrefix:@"muon.services."] || [method isEqual:@"muon.sqlite.open"]) {
    [self.services invoke:method json:[call[@"arguments"] firstObject] completion:reply];
    return;
  }
  if (![method hasPrefix:@"muon.fs."]) {
    NSUInteger page = self.generation;
    [self.native invoke:call completion:^(id value,NSString* error) {
      if (self.generation == page) reply(value,error);
      else reply(nil,@"Expired document");
    }];
    return;
  }
  NSArray* args = call[@"arguments"];
  NSString* name = args.firstObject;
  if (![name isKindOfClass:NSString.class] || !name.length || [name hasPrefix:@"."] ||
      ![name.lastPathComponent isEqual:name] || [name containsString:@"\\"]) {
    reply(nil,@"Expected a file in Documents");
    return;
  }
  NSURL* root = [NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL* file = [root URLByAppendingPathComponent:name isDirectory:NO];
  NSUInteger generation = self.generation;
  dispatch_async(self.io, ^{
    NSError* error = nil;
    id value = nil;
    NSDictionary* attributes = [NSFileManager.defaultManager attributesOfItemAtPath:file.path error:nil];
    if (attributes && (![attributes.fileType isEqual:NSFileTypeRegular] || attributes.fileSize > 67108864)) {
      value = nil;
    } else if ([method isEqual:@"muon.fs.readFile"] || [method isEqual:@"muon.fs.readTextFile"]) {
      NSData* bytes = [NSData dataWithContentsOfURL:file options:0 error:&error];
      if (bytes) {
        if ([method isEqual:@"muon.fs.readFile"]) value = @{@"bytes":[bytes base64EncodedStringWithOptions:0]};
        else value = [[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding];
      }
    } else if (args.count >= 2) {
      NSData* bytes = nil;
      if ([method isEqual:@"muon.fs.writeTextFile"] && [args[1] isKindOfClass:NSString.class])
        bytes = [args[1] dataUsingEncoding:NSUTF8StringEncoding];
      if ([method isEqual:@"muon.fs.writeFile"] && [args[1] isKindOfClass:NSDictionary.class] &&
          [args[1][@"bytes"] isKindOfClass:NSString.class])
        bytes = [[NSData alloc] initWithBase64EncodedString:args[1][@"bytes"] options:0];
      if (bytes && [bytes writeToURL:file options:NSDataWritingAtomic error:&error]) value = NSNull.null;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
      if (generation != self.generation) reply(nil,@"Expired document");
      else if (!value) reply(nil,error.localizedDescription ?: @"Unsupported file operation");
      else reply(value,nil);
    });
  });
}
@end

@interface MuonScene : UIResponder <UIWindowSceneDelegate>
@property(nonatomic,strong) UIWindow* window;
@property(nonatomic,strong) MuonBridge* bridge;
@end
@implementation MuonScene
- (void)sceneDidEnterBackground:(UIScene*)scene { self.bridge.suspended = YES; [self.bridge releasePage]; }
- (void)sceneWillEnterForeground:(UIScene*)scene { self.bridge.suspended = NO; }
- (void)sceneDidDisconnect:(UIScene*)scene { [self.bridge releasePage]; }
- (void)scene:(UIScene*)scene willConnectToSession:(UISceneSession*)session
      options:(UISceneConnectionOptions*)options {
  NSData* data = [NSData dataWithContentsOfFile:[Resources() stringByAppendingString:@"/muon.json"]];
  NSDictionary* config = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
  MuonBridge* bridge = [MuonBridge new];
  self.bridge = bridge;
  bridge.io = dispatch_queue_create("muon.files",DISPATCH_QUEUE_SERIAL);
  bridge.start = [NSURL URLWithString:config[@"browser"][@"startPage"]];
  bridge.plugin = config[@"plugin"];
  bridge.native = [[MuonNativePlugins alloc] initWithEntries:bridge.plugin[@"plugins"]];
  bridge.services = [[MuonServices alloc] initWithResources:Resources() databases:config[@"sqlite"][@"databases"]];
  if (!bridge.services || !bridge.native) { NSLog(@"Failed to start Muon native plugins"); return; }
  WKWebViewConfiguration* web = [WKWebViewConfiguration new];
  [web setURLSchemeHandler:bridge forURLScheme:@"asset"];
  [web.userContentController addScriptMessageHandlerWithReply:bridge contentWorld:WKContentWorld.pageWorld name:@"muon"];
  NSString* js = [NSString stringWithContentsOfFile:[Resources() stringByAppendingString:@"/renderer/bridge.js"]
                                           encoding:NSUTF8StringEncoding error:nil];
  NSString* simple = [bridge.plugin[@"mode"] isEqual:@"simple"] ? @"true" : @"false";
  NSMutableArray* exports = [NSMutableArray array];
  for (NSDictionary* entry in bridge.plugin[@"plugins"]) {
    if (entry[@"framework"]) [exports addObjectsFromArray:entry[@"expectedFunctions"]];
  }
  NSString* paths = [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:exports options:0 error:nil]
                                         encoding:NSUTF8StringEncoding];
  NSString* source = [NSString stringWithFormat:@"{const __muonSimple=%@,__muonFunctions=%@; %@\n}",simple,paths,js];
  [web.userContentController addUserScript:[[WKUserScript alloc] initWithSource:source
                             injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
  self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene*)scene];
  self.window.rootViewController = [UIViewController new];
  [self.window makeKeyAndVisible];
  // Restrict subresources independently of navigation and RPC permissions.
  NSString* allow = @"^asset://main/";
  if (![bridge.start.scheme isEqual:@"asset"]) {
    NSString* prefix = [NSString stringWithFormat:@"%@://%@:%@/",bridge.start.scheme,bridge.start.host,bridge.start.port];
    allow = [@"^" stringByAppendingString:[NSRegularExpression escapedPatternForString:prefix]];
  }
  NSMutableArray* rules = [NSMutableArray arrayWithArray:@[
    @{@"trigger":@{@"url-filter":@".*"},@"action":@{@"type":@"block"}},
    @{@"trigger":@{@"url-filter":allow},@"action":@{@"type":@"ignore-previous-rules"}}
  ]];
  if ([bridge.start.scheme isEqual:@"http"] || [bridge.start.scheme isEqual:@"https"]) {
    NSString* socket = [NSString stringWithFormat:@"%@://%@:%@/",[bridge.start.scheme isEqual:@"https"] ? @"wss" : @"ws",
        bridge.start.host,bridge.start.port];
    NSString* filter = [@"^" stringByAppendingString:[NSRegularExpression escapedPatternForString:socket]];
    [rules addObject:@{@"trigger":@{@"url-filter":filter},@"action":@{@"type":@"ignore-previous-rules"}}];
  }
  NSString* json = [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:rules options:0 error:nil]
                                        encoding:NSUTF8StringEncoding];
  [WKContentRuleListStore.defaultStore compileContentRuleListForIdentifier:@"Muon" encodedContentRuleList:json
    completionHandler:^(WKContentRuleList* list,NSError* error){
      if (!list) { NSLog(@"Muon network rules failed: %@",error); return; }
      [web.userContentController addContentRuleList:list];
      WKWebView* view = [[WKWebView alloc] initWithFrame:CGRectZero configuration:web];
      view.navigationDelegate = bridge;
      self.window.rootViewController.view = view;
      [view loadRequest:[NSURLRequest requestWithURL:bridge.start]];
    }];
}
@end

@interface MuonDelegate : UIResponder <UIApplicationDelegate>
@end
@implementation MuonDelegate
@end

extern "C" int muon_main(int argc,char** argv) {
  @autoreleasepool {
    return UIApplicationMain(argc,argv,nil,NSStringFromClass(MuonDelegate.class));
  }
}
