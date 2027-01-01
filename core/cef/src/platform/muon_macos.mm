/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#import <AppKit/AppKit.h>

#include "platform/muon_macos.h"
#include "include/cef_application_mac.h"
#include "include/cef_sandbox_mac.h"
#include "include/wrapper/cef_library_loader.h"

#include <string_view>

@interface MuonApplication : NSApplication <CefAppProtocol>
@property(nonatomic, getter=isHandlingSendEvent) BOOL handlingSendEvent;
@end

@implementation MuonApplication
- (void)sendEvent:(NSEvent*)event {
  CefScopedSendingEvent sendingEvent;
  [super sendEvent:event];
}

// Let the final browser close drive plugin shutdown and CefQuitMessageLoop.
- (void)terminate:(id)sender {
  for (NSWindow* window in self.windows) {
    if (window.isVisible && (window.styleMask & NSWindowStyleMaskClosable)) {
      [window performClose:sender];
    }
  }
}
@end

auto IsMuonMacOSHelper(int argc, char* argv[]) -> bool {
  for (int index = 1; index < argc; ++index) {
    if (std::string_view(argv[index]).starts_with("--type=")) return true;
  }
  return false;
}

auto RunMuonMacOS(int argc, char* argv[], int (*run)(int, char**)) -> int {
  const auto helper = IsMuonMacOSHelper(argc, argv);
  CefScopedSandboxContext sandbox;
  if (helper && !sandbox.Initialize(argc, argv)) return 1;
  CefScopedLibraryLoader loader;
  if (!(helper ? loader.LoadInHelper() : loader.LoadInMain())) return 1;

  @autoreleasepool {
    if (!helper) {
      [MuonApplication sharedApplication];
      [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
      NSMenu* menu = [[NSMenu alloc] init];
      NSMenuItem* root = [menu addItemWithTitle:@"" action:nullptr keyEquivalent:@""];
      root.submenu = [[NSMenu alloc] init];
      [root.submenu addItemWithTitle:@"Quit" action:@selector(terminate:)
                       keyEquivalent:@"q"];
      NSApp.mainMenu = menu;
    }
    return run(argc, argv);
  }
}
