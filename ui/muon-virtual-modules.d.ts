// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

declare module "muon:share" {
  /** Check sharing support. */
  export const getCapabilities: MuonShareApi["getCapabilities"];
  /** Share plain text and app-local files. */
  export const send: MuonShareApi["send"];
}

declare module "muon:activation" {
  /** Check file and URL handling and launch support. */
  export const getCapabilities: MuonActivationApi["getCapabilities"];
  /** Get pending launch requests. */
  export const getPendingEvents: MuonActivationApi["getPendingEvents"];
  /** Subscribe to launch requests. */
  export const watchEvents: MuonActivationApi["watchEvents"];
  /** Mark a launch request as handled. */
  export const acknowledgeEvent: MuonActivationApi["acknowledgeEvent"];
}

declare module "muon:app" {
  /** Inspect lifecycle notifications. */
  export const getCapabilities: MuonAppApi["getCapabilities"];
  /** Read the current application state. */
  export const getState: MuonAppApi["getState"];
  /** Monitor application state. */
  export const watchState: MuonAppApi["watchState"];
}

declare module "muon:documents" {
  /** Inspect individual document features. */
  export const getCapabilities: MuonDocumentsApi["getCapabilities"];
  /** Pick one file. */
  export const open: MuonDocumentsApi["open"];
  /** Pick one or more files. */
  export const openMultiple: MuonDocumentsApi["openMultiple"];
  /** Pick a directory. */
  export const openDirectory: MuonDocumentsApi["openDirectory"];
  /** Copy a selected document into local storage. */
  export const importFile: MuonDocumentsApi["importFile"];
  /** Save an app file to a selected destination. */
  export const exportFile: MuonDocumentsApi["exportFile"];
}

declare module "muon:launcher" {
  /** Read effective launcher settings. */
  export const getSettings: MuonLauncherApi["getSettings"];
  /** Persist a partial settings change. */
  export const setSettings: MuonLauncherApi["setSettings"];
  /** Request catalog refresh on the next launch. */
  export const triggerUpdate: MuonLauncherApi["triggerUpdate"];
  /** Inspect the current CEF update. */
  export const getCefUpdateState: MuonLauncherApi["getCefUpdateState"];
  /** Observe CEF update changes. */
  export const watchCefUpdate: MuonLauncherApi["watchCefUpdate"];
  /** Check for a candidate. */
  export const checkCefUpdate: MuonLauncherApi["checkCefUpdate"];
  /** Prepare one candidate. */
  export const prepareCefUpdate: MuonLauncherApi["prepareCefUpdate"];
  /** Reserve a prepared candidate. */
  export const scheduleCefUpdate: MuonLauncherApi["scheduleCefUpdate"];
  /** Cancel an active operation. */
  export const cancelCefUpdate: MuonLauncherApi["cancelCefUpdate"];
}

declare module "muon:services" {
  /** Acquire a page-owned reference, starting the configured service when necessary. */
  export const acquire: MuonServicesApi["acquire"];
  /** Observe actual runtime state and desired lifetime without acquiring a reference. */
  export const getState: MuonServicesApi["getState"];
  /** Save the autostart preference while preserving other pages' references. */
  export const setAutostart: MuonServicesApi["setAutostart"];
  /** Request user approval for a single service origin. */
  export const requestHttpOrigin: MuonServicesApi["requestHttpOrigin"];
  export const getApprovedHttpOrigins: MuonServicesApi["getApprovedHttpOrigins"];
  export const revokeHttpOrigin: MuonServicesApi["revokeHttpOrigin"];
  /** Observe initial and changed state without keeping the service running. */
  export const watchState: MuonServicesApi["watchState"];
}

declare module "muon:notifications" {
  /** Post or update a native notification without implicitly requesting permission. */
  export const post: MuonNotificationsApi["post"];
  /** Cancel one app-scoped stable notification ID. */
  export const cancel: MuonNotificationsApi["cancel"];
  /** Read app-wide and optionally category-specific posting state. */
  export const getStatus: MuonNotificationsApi["getStatus"];
  /** Read feature support independently of user permission. */
  export const getCapabilities: MuonNotificationsApi["getCapabilities"];
  /** Read persisted unacknowledged events without consuming them. */
  export const getPendingEvents: MuonNotificationsApi["getPendingEvents"];
  /** Subscribe to new operations in this page context. */
  export const watchEvents: MuonNotificationsApi["watchEvents"];
  /** Acknowledge one event for the application after processing it. */
  export const acknowledgeEvent: MuonNotificationsApi["acknowledgeEvent"];
}

declare module "muon:permissions" {
  /** Check the current OS grant for a declared target. */
  export const getState: MuonPermissionsApi["getState"];
  /** Ask for runtime permissions from the foreground Activity. */
  export const request: MuonPermissionsApi["request"];
}

declare module "muon:android.settings" {
  /** Check whether this app's requested Android settings screen is available. */
  export const isAvailable: MuonAndroidSettingsApi["isAvailable"];
  /** Open the requested screen, with an explicitly permitted fallback. */
  export const open: MuonAndroidSettingsApi["open"];
}

declare module "muon:android.notifications" {
  /** Read Android-only feature support. */
  export const getCapabilities: MuonAndroidNotificationsApi["getCapabilities"];
  /** Register a channel without replacing existing user settings. */
  export const ensureChannel: MuonAndroidNotificationsApi["ensureChannel"];
  /** Read effective settings for an OS channel, or null when absent. */
  export const getChannel: MuonAndroidNotificationsApi["getChannel"];
}

declare module "muon:android.systemBars" {
  /** Update the requested visibility of either Android system bar. */
  export const configure: MuonAndroidSystemBarsApi["configure"];
  /** Read requested and observed Android system bar visibility. */
  export const getState: MuonAndroidSystemBarsApi["getState"];
  /** Read system, cutout, gesture, keyboard and remaining content insets in CSS pixels. */
  export const getInsets: MuonAndroidSystemBarsApi["getInsets"];
  /** Subscribe to initial insets and changes until the returned handle is closed. */
  export const watchInsets: MuonAndroidSystemBarsApi["watchInsets"];
}

declare module "muon:environments" {
  /** Return the merged application configuration from muon config files. */
  export const getConfigValues: () => Promise<Record<string, string>>;
  /** Return the process environment variables. */
  export const getVariables: MuonEnvironmentsApi["getVariables"];
  /** Return the application process ID. */
  export const getProcessId: MuonEnvironmentsApi["getProcessId"];
  /** Return backend and application version information. */
  export const getRuntimeInfo: MuonEnvironmentsApi["getRuntimeInfo"];
}

declare module "muon:fs" {
  /** Read a file as bytes. */
  export const readFile: MuonFsApi["readFile"];
  /** Write bytes to a file. */
  export const writeFile: MuonFsApi["writeFile"];
  /** Read a text file. */
  export const readTextFile: MuonFsApi["readTextFile"];
  /** Write a text file. */
  export const writeTextFile: MuonFsApi["writeTextFile"];
  /** Return metadata for a path, following symbolic links. */
  export const stat: MuonFsApi["stat"];
  /** Return metadata for a path without following symbolic links. */
  export const lstat: MuonFsApi["lstat"];
  /** Check whether a path exists. */
  export const exists: MuonFsApi["exists"];
  /** Check access to a path. */
  export const access: MuonFsApi["access"];
  /** List directory entries. */
  export const readdir: MuonFsApi["readdir"];
  /** Create a directory. */
  export const mkdir: MuonFsApi["mkdir"];
  /** Remove a file or directory. */
  export const rm: MuonFsApi["rm"];
  /** Remove a file. */
  export const unlink: MuonFsApi["unlink"];
  /** Remove a directory. */
  export const rmdir: MuonFsApi["rmdir"];
  /** Rename a path. */
  export const rename: MuonFsApi["rename"];
  /** Copy a file. */
  export const copyFile: MuonFsApi["copyFile"];
  /** Query storage capacity. */
  export const getSpace: MuonFsApi["getSpace"];
  /** Inspect filesystem support. */
  export const getCapabilities: MuonFsApi["getCapabilities"];
  /** Append bytes to a file. */
  export const appendFile: MuonFsApi["appendFile"];
  /** Append text to a file. */
  export const appendTextFile: MuonFsApi["appendTextFile"];
  /** Change a file's length. */
  export const truncate: MuonFsApi["truncate"];
  /** Resolve a canonical path. */
  export const realpath: MuonFsApi["realpath"];
  /** Read a symbolic link target. */
  export const readlink: MuonFsApi["readlink"];
  /** Create a symbolic link. */
  export const symlink: MuonFsApi["symlink"];
  /** Watch a path until the watcher is closed. */
  export const watch: MuonFsApi["watch"];
}

declare module "muon:browser" {
  /** Inspect inbound and outbound file drag support. */
  export const getFileDragCapabilities: MuonBrowserApi["getFileDragCapabilities"];
  /** Subscribe to confirmed file drops in this view. */
  export const watchFileDrops: MuonBrowserApi["watchFileDrops"];
  /** Reload the current page. */
  export const reload: () => Promise<void>;
  /** Reload the current page while ignoring cached data. */
  export const hardReload: () => Promise<void>;
  /** Toggle fullscreen mode for the current browser window. */
  export const toggleFullscreen: () => Promise<void>;
  /** Enter fullscreen mode for the current browser window. */
  export const enterFullscreen: () => Promise<void>;
  /** Exit fullscreen mode for the current browser window. */
  export const exitFullscreen: () => Promise<void>;
  /** Increase the current page zoom level. */
  export const zoomIn: () => Promise<void>;
  /** Decrease the current page zoom level. */
  export const zoomOut: () => Promise<void>;
  /** Reset the current page zoom level. */
  export const resetZoom: () => Promise<void>;
  /** Show the current browser window. */
  export const show: () => Promise<void>;
  /** Hide the current browser window. */
  export const hide: () => Promise<void>;
  /** Focus and activate the current browser window. */
  export const focus: () => Promise<void>;
  /** Deactivate the current browser window. */
  export const blur: () => Promise<void>;
  /** Minimize the current browser window. */
  export const minimize: () => Promise<void>;
  /** Maximize the current browser window. */
  export const maximize: () => Promise<void>;
  /** Restore the current browser window from minimized or maximized state. */
  export const restore: () => Promise<void>;
  /** Return bounds for the current top-level muon window. */
  export const getWindowBounds: () => Promise<MuonWindowBounds>;
  /** Request new bounds for the current top-level muon window. */
  export const setWindowBounds: (bounds: MuonWindowBounds) => Promise<void>;
  /** Replace the current browser window's custom native context menu items. */
  export const setContextMenuItems: (
    items: readonly MuonBrowserContextMenuItem[],
    handler?: MuonBrowserContextMenuHandler,
  ) => Promise<void>;
  /** Clear custom native context menu items for the current browser window. */
  export const clearContextMenuItems: () => Promise<void>;
  /** Create a browser-owned system tray item. */
  export const createTray: (
    options: MuonBrowserTrayOptions,
    handler?: MuonBrowserTrayEventHandler,
  ) => Promise<string>;
  /** Replace menu items for a browser-owned system tray item. */
  export const setTrayMenu: (
    id: string,
    items: readonly MuonBrowserTrayMenuItem[],
    handler?: MuonBrowserTrayEventHandler,
  ) => Promise<void>;
  /** Replace the icon for a browser-owned system tray item. */
  export const setTrayIcon: (id: string, iconPath: string) => Promise<void>;
  /** Replace or clear the tooltip for a browser-owned system tray item. */
  export const setTrayTooltip: (
    id: string,
    tooltip: string | null,
  ) => Promise<void>;
  /** Remove a browser-owned system tray item. */
  export const removeTray: (id: string) => Promise<void>;
  /** Show or hide the current muon custom title bar. */
  export const setTitleBarVisibility: (visible: boolean) => Promise<void>;
  /** Set or clear the current window title bar icon. */
  export const setTitleBarIcon: (path: string | null) => Promise<void>;
  /** Close the current browser window. */
  export const close: () => Promise<void>;
  /** Shut down the muon process. */
  export const shutdown: (exitCode?: number) => Promise<void>;
  /** Recycle the muon process by requesting an automatic restart. */
  export const recycle: () => Promise<void>;
}

declare module "muon:server" {
  /**
   * Creates a page-owned CEF loopback HTTP server without listening yet.
   * @param options - Unique page-local name, fixed port and loopback address.
   * @returns The server handle to attach, listen and close.
   * @remarks Requires the muon.server.createServer capability. Android is unsupported.
   */
  export const createServer: (
    options: MuonServerOptions,
  ) => Promise<MuonServer>;
}

declare module "muon:executor" {
  /** Native `void` type descriptor. */
  export const voidType: MuonAdhocType<void>;
  /** Native `bool` type descriptor. */
  export const boolType: MuonAdhocType<boolean>;
  /** Native signed 8-bit integer type descriptor. */
  export const int8Type: MuonAdhocType<number>;
  /** Native unsigned 8-bit integer type descriptor. */
  export const uint8Type: MuonAdhocType<number>;
  /** Native signed 16-bit integer type descriptor. */
  export const int16Type: MuonAdhocType<number>;
  /** Native unsigned 16-bit integer type descriptor. */
  export const uint16Type: MuonAdhocType<number>;
  /** Native signed 32-bit integer type descriptor. */
  export const int32Type: MuonAdhocType<number>;
  /** Native unsigned 32-bit integer type descriptor. */
  export const uint32Type: MuonAdhocType<number>;
  /** Native signed 64-bit integer type descriptor. */
  export const int64Type: MuonAdhocType<MuonAdhocIntegerValue>;
  /** Native unsigned 64-bit integer type descriptor. */
  export const uint64Type: MuonAdhocType<MuonAdhocIntegerValue>;
  /** Native 32-bit floating-point type descriptor. */
  export const float32Type: MuonAdhocType<number>;
  /** Native 64-bit floating-point type descriptor. */
  export const float64Type: MuonAdhocType<number>;
  /** Native UTF-8 string pointer type descriptor. */
  export const stringType: MuonAdhocType<string | null>;
  /** Native pointer type descriptor. */
  export const pointerType: MuonAdhocType<MuonNativePointer | null>;
  /** Native mutable byte buffer view type descriptor. */
  export const bufferViewType: MuonAdhocType<Uint8Array>;
  /** Native `size_t` type descriptor. */
  export const usizeType: MuonAdhocType<MuonAdhocIntegerValue>;
  /**
   * Load a native dynamic library for ad-hoc FFI calls.
   *
   * @param path - Path or platform loader name for the library.
   * @returns A promise for the loaded library handle.
   */
  export const loadLibrary: (path: string) => Promise<MuonAdhocLibrary>;
  /**
   * Spawn a child process without invoking a shell.
   *
   * @param options - Process launch options.
   * @returns A promise for the started child process handle.
   */
  export const spawn: (
    options: MuonExecutorSpawnOptions,
  ) => Promise<MuonExecutorProcess>;
}

declare module "muon:sqlite" {
  /** Open a named database granted to the current page. */
  export const open: MuonSqliteApi["open"];
}
