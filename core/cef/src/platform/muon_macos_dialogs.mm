/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#import <AppKit/AppKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

#include "ui/muon_ui_fs_dialogs.h"

#include <memory>
#include <set>
#include <vector>

struct muon_ui_fs_dialog_operation {
  NSSavePanel* panel;
  int owner;
};

static std::set<muon_ui_fs_dialog_operation_handle> active;

auto muon_ui_fs_dialogs_initialize() -> int { return 0; }

static void CancelDialogs(int owner) {
  // The completion handler may remove an entry while cancellation is running.
  const std::vector<muon_ui_fs_dialog_operation_handle> pending(active.begin(), active.end());
  for (auto* operation : pending) {
    if (active.contains(operation) && (owner == 0 || operation->owner == owner)) {
      [operation->panel cancel:nil];
    }
  }
}

void muon_ui_fs_dialogs_shutdown() { CancelDialogs(0); }

void muon_ui_fs_dialogs_cancel(muon_ui_fs_dialog_operation_handle operation) {
  if (active.contains(operation)) [operation->panel cancel:nil];
}

void muon_ui_fs_dialogs_cancel_owner_browser(int owner) { CancelDialogs(owner); }

auto muon_ui_fs_dialogs_present_owner_browser(int owner, uint32_t) -> int {
  for (auto* operation : active) {
    if (operation->owner == owner && operation->panel.visible) {
      [operation->panel makeKeyAndOrderFront:nil];
      return 1;
    }
  }
  return 0;
}

static void ConfigurePanel(NSSavePanel* panel, NSDictionary* options) {
  if (options[@"title"]) panel.title = options[@"title"];
  if (options[@"buttonLabel"]) panel.prompt = options[@"buttonLabel"];
  if (options[@"defaultName"]) panel.nameFieldStringValue = options[@"defaultName"];
  if (options[@"defaultPath"]) {
    panel.directoryURL = [NSURL fileURLWithPath:options[@"defaultPath"] isDirectory:YES];
  }
  panel.showsHiddenFiles = [options[@"showHidden"] boolValue];
  NSMutableArray<UTType*>* types = [NSMutableArray array];
  for (NSDictionary* filter in options[@"filters"]) {
    for (NSString* extension in filter[@"extensions"]) {
      if ([extension isEqualToString:@"*"]) return;
      UTType* type = [UTType typeWithFilenameExtension:extension];
      if (type) [types addObject:type];
    }
  }
  if (types.count > 0) panel.allowedContentTypes = types;
}

auto muon_ui_fs_dialogs_run(
    muon_ui_fs_dialog_kind kind, const char* options_json, int owner,
    muon_ui_fs_dialog_completion completion, void* user_data,
    muon_ui_fs_dialog_operation_handle* out_operation) -> int {
  if (!completion || !out_operation || !options_json) return 1;
  NSData* json = [[NSString stringWithUTF8String:options_json]
      dataUsingEncoding:NSUTF8StringEncoding];
  if (!json) return 1;
  NSDictionary* options = [NSJSONSerialization JSONObjectWithData:json options:0 error:nil];
  if (![options isKindOfClass:NSDictionary.class]) return 1;

  NSSavePanel* panel;
  if (kind == MUON_UI_FS_DIALOG_SELECT_SAVE_FILE) {
    panel = [NSSavePanel savePanel];
  } else {
    NSOpenPanel* open = [NSOpenPanel openPanel];
    open.canChooseDirectories = kind == MUON_UI_FS_DIALOG_SELECT_DIRECTORY ||
                                kind == MUON_UI_FS_DIALOG_SELECT_DIRECTORIES;
    open.canChooseFiles = !open.canChooseDirectories;
    open.allowsMultipleSelection = kind == MUON_UI_FS_DIALOG_SELECT_FILES ||
                                   kind == MUON_UI_FS_DIALOG_SELECT_DIRECTORIES;
    panel = open;
  }
  ConfigurePanel(panel, options);
  auto* operation = new muon_ui_fs_dialog_operation{panel, owner};
  active.insert(operation);
  *out_operation = operation;
  auto finished = ^(NSModalResponse response) {
    active.erase(operation);
    std::unique_ptr<muon_ui_fs_dialog_operation> guard(operation);
    NSMutableArray<NSString*>* paths = [NSMutableArray array];
    if (response == NSModalResponseOK) {
      if (kind == MUON_UI_FS_DIALOG_SELECT_SAVE_FILE) {
        if (guard->panel.URL.path) [paths addObject:guard->panel.URL.path];
      } else {
        for (NSURL* url in [(NSOpenPanel*)guard->panel URLs]) {
          if (url.path) [paths addObject:url.path];
        }
      }
    }
    NSData* bytes = [NSJSONSerialization dataWithJSONObject:paths options:0 error:nil];
    NSString* result = [[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding];
    completion(user_data, result.UTF8String, result ? nullptr : "Cannot encode file paths");
  };
  if ([options[@"modal"] boolValue] && NSApp.keyWindow) {
    [panel beginSheetModalForWindow:NSApp.keyWindow completionHandler:finished];
  } else {
    [panel beginWithCompletionHandler:finished];
  }
  return 0;
}
