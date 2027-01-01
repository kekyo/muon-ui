/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "app/muon_app_storage.h"
#include "browser/muon_icon.h"

#include "include/cef_client.h"
#include "include/cef_image.h"
#include "include/cef_values.h"
#include "include/views/cef_browser_view.h"
#include "include/views/cef_window.h"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

/**
 * Title bar rendering mode selected by libmuon-ui.
 */
enum class MuonTitleBarMode {
  /**
   * Use the platform native title bar.
   */
  Native,

  /**
   * Use a libmuon-ui provided custom BrowserView title bar.
   */
  Custom,
};

/**
 * Parsed libmuon-ui title bar provider manifest.
 */
struct MuonTitleBarManifest {
  /**
   * Title bar rendering mode.
   */
  MuonTitleBarMode mode = MuonTitleBarMode::Native;

  /**
   * Custom title bar height in DIP.
   */
  int height = 0;

  /**
   * Right-side non-draggable control region width in DIP.
   */
  int controls_width = 0;

  /**
   * Whether muon may handle the standard right-side controls from native input.
   *
   * @remarks This is only set by the built-in muon title bar manifest.
   */
  bool native_window_controls = false;

  /**
   * HTML fragment rendered inside the internal title bar document.
   */
  std::string html;

  /**
   * CSS stylesheet rendered inside the internal title bar document.
   */
  std::string css;

  /**
   * JavaScript executed inside the internal title bar document.
   */
  std::string js;
};

/**
 * Optional explicit title bar background color.
 */
struct MuonTitleBarBackgroundColor {
  /**
   * Whether the explicit color should override the title bar theme.
   */
  bool has_color = false;

  /**
   * Red component for explicit RGB mode.
   */
  uint8_t red = 0;

  /**
   * Green component for explicit RGB mode.
   */
  uint8_t green = 0;

  /**
   * Blue component for explicit RGB mode.
   */
  uint8_t blue = 0;
};

/**
 * Loaded title bar icon data for native and muon title bars.
 */
struct MuonTitleBarIcon {
  /**
   * Decoded PNG bitmap used to create native title/app bar images.
   *
   * @remarks Non-PNG icons used by the muon custom title bar leave this null.
   */
  MuonIconBitmapPtr bitmap;

  /**
   * Image data URL used by the muon custom title bar.
   */
  std::string data_url;
};

/**
 * Native window icon update action.
 */
enum class MuonWindowIconAction {
  /**
   * Keep the current native icon unchanged.
   */
  Keep,

  /**
   * Set the native icon from the loaded CefImage.
   */
  Set,

  /**
   * Clear the native icon by applying an empty CefImage.
   */
  Clear,
};

/**
 * Native title/app icon update behavior derived from loaded icon data.
 */
struct MuonWindowIconUpdateBehavior {
  /**
   * Action for the native title bar icon.
   */
  MuonWindowIconAction window_icon_action = MuonWindowIconAction::Keep;

  /**
   * Action for the app icon shown by platform shell UI.
   */
  MuonWindowIconAction app_icon_action = MuonWindowIconAction::Keep;
};

/**
 * Creates a native title bar manifest used as the safe fallback.
 */
MuonTitleBarManifest CreateNativeMuonTitleBarManifest();

/**
 * Loads a title bar icon from PNG bytes.
 *
 * @param data PNG byte buffer.
 * @param size PNG byte buffer size.
 * @param source Diagnostic source label used in error messages.
 * @param icon Receives the loaded icon.
 * @param error_message Receives a validation diagnostic.
 * @return true when a PNG icon was loaded.
 */
bool LoadMuonTitleBarIconFromPngBytes(const uint8_t* data,
                                      size_t size,
                                      const std::string& source,
                                      MuonTitleBarIcon* icon,
                                      std::string* error_message);

/**
 * Returns PNG scale factors used for title bar icon native images.
 *
 * @param pixel_width PNG image width in pixels.
 * @param pixel_height PNG image height in pixels.
 * @return Ordered scale factors added to the CefImage.
 */
std::vector<float> GetMuonTitleBarIconPngScaleFactors(int pixel_width,
                                                      int pixel_height);

/**
 * Loads a title bar icon from asset storage.
 *
 * @param storage Asset storage backing asset:// resources.
 * @param path Icon asset path. Accepts asset://main/... or main-relative paths.
 * @param icon Receives the loaded icon.
 * @param error_message Receives a validation or loading diagnostic.
 * @return true when a PNG icon was loaded.
 */
bool LoadMuonTitleBarIconFromStorage(std::shared_ptr<MuonAppStorage> storage,
                                     const std::string& path,
                                     MuonTitleBarIcon* icon,
                                     std::string* error_message);

/**
 * Loads a title bar icon from asset storage for the muon custom title bar.
 *
 * @param storage Asset storage backing asset:// resources.
 * @param path Icon asset path. Accepts asset://main/... or main-relative paths.
 * @param icon Receives the loaded icon.
 * @param error_message Receives a validation or loading diagnostic.
 * @return true when an icon data URL was loaded.
 */
bool LoadMuonTitleBarIconDataUrlFromStorage(
    std::shared_ptr<MuonAppStorage> storage,
    const std::string& path,
    MuonTitleBarIcon* icon,
    std::string* error_message);

/**
 * Loads a title bar icon from fetched response bytes.
 *
 * @param data Image byte buffer.
 * @param size Image byte buffer size.
 * @param mime_type Response MIME type.
 * @param source Diagnostic source label used in error messages.
 * @param require_png Whether non-PNG images should be rejected.
 * @param icon Receives the loaded icon.
 * @param error_message Receives a validation diagnostic.
 * @return true when an icon was loaded.
 */
bool LoadMuonTitleBarIconFromImageBytes(const uint8_t* data,
                                        size_t size,
                                        const std::string& mime_type,
                                        const std::string& source,
                                        bool require_png,
                                        MuonTitleBarIcon* icon,
                                        std::string* error_message);

/**
 * Returns the native window icon update behavior for a loaded title bar icon.
 *
 * @param has_native_bitmap Whether the icon has a bitmap usable by native UI.
 * @param icon_data_url Custom title bar icon data URL.
 * @return Native window/app icon update behavior.
 */
MuonWindowIconUpdateBehavior GetMuonWindowIconUpdateBehavior(
    bool has_native_bitmap,
    const std::string& icon_data_url);

/**
 * Returns whether the manifest requests a custom title bar.
 */
bool IsCustomMuonTitleBar(const MuonTitleBarManifest& manifest);

/**
 * Resolves the effective browser id for a title bar controller registration.
 *
 * @param browser_id Browser id observed directly while registering.
 * @param registered_browser_id Browser id previously associated with the same
 * window.
 * @return Effective positive browser id, or 0 when none is available.
 */
int GetMuonResolvedTitleBarBrowserId(int browser_id,
                                     int registered_browser_id);

/**
 * Returns whether a browser-to-window registration should replace an existing
 * registration.
 *
 * @param current_has_controller Whether the currently registered window owns a
 * custom title bar controller.
 * @param candidate_has_controller Whether the candidate window owns a custom
 * title bar controller.
 * @return true when the candidate should replace the current registration.
 */
bool ShouldReplaceRegisteredMuonTitleBarWindowForBrowser(
    bool current_has_controller,
    bool candidate_has_controller);

/**
 * Standard muon title bar control hit-test result.
 */
enum class MuonTitleBarControlAction {
  /**
   * No native title bar control was hit.
   */
  NoControl,

  /**
   * The minimize button was hit.
   */
  Minimize,

  /**
   * The maximize/restore button was hit.
   */
  Maximize,

  /**
   * The close button was hit.
   */
  Close,
};

/**
 * Hit-tests a standard muon title bar control at a window-relative point.
 *
 * @param native_window_controls Whether native controls are enabled.
 * @param title_bar_height Title bar height in DIP.
 * @param controls_width Right-side controls width in DIP.
 * @param window_size Window size in DIP.
 * @param window_point Point relative to the window top-left in DIP.
 * @return Hit title bar control action, or NoControl.
 */
MuonTitleBarControlAction GetMuonTitleBarControlActionAtWindowPoint(
    bool native_window_controls,
    int title_bar_height,
    int controls_width,
    const CefSize& window_size,
    const CefPoint& window_point);

/**
 * Returns whether Linux native window-manager title bar decoration is available.
 *
 * @remarks Non-Linux platforms return true. On Linux, only an explicit or
 * detected X11 backend is treated as native-decoration capable.
 */
bool IsMuonNativeTitleBarSupported(
    const std::vector<std::string>& command_line,
    const char* xdg_session_type,
    const char* wayland_display,
    const char* display);

/**
 * Creates renderer startup metadata marking an internal title bar browser.
 */
CefRefPtr<CefDictionaryValue> CreateMuonTitleBarExtraInfo();

/**
 * Returns whether renderer startup metadata belongs to an internal title bar.
 */
bool IsMuonTitleBarExtraInfo(CefRefPtr<CefDictionaryValue> extra_info);

/**
 * Parses a libmuon-ui title bar manifest JSON string.
 *
 * @remarks Invalid or unsupported manifests fall back to native mode.
 */
MuonTitleBarManifest ParseMuonTitleBarManifest(const char* manifest_json);

/**
 * Browser client and state controller for an internal custom title bar view.
 */
class MuonTitleBarController final : public CefClient,
                                     public CefLifeSpanHandler,
                                     public CefLoadHandler,
                                     public CefRequestHandler {
 public:
  /**
   * Creates a title bar controller from a parsed custom manifest.
   */
  explicit MuonTitleBarController(
      MuonTitleBarManifest manifest,
      MuonTitleBarBackgroundColor background_color = {});

  /**
   * Creates the title bar BrowserView.
   */
  CefRefPtr<CefBrowserView> CreateBrowserView();

  /**
   * Attaches this title bar to the native top-level window.
   */
  void AttachWindow(CefRefPtr<CefWindow> window);

  /**
   * Detaches this title bar from the native top-level window.
   */
  void DetachWindow();

  /**
   * Updates the displayed title text.
   */
  void SetTitle(const std::string& title);

  /**
   * Updates the displayed title bar icon data URL.
   */
  void SetIconDataUrl(const std::string& icon_data_url);

  /**
   * Updates the active/inactive visual state.
   */
  void SetActive(bool active);

  /**
   * Updates the maximized/restore visual state.
   */
  void SetMaximized(bool maximized);

  /**
   * Updates the standard control hover state detected by native input.
   */
  void SetNativeHoveredControl(MuonTitleBarControlAction action);

  /**
   * Updates the standard control pressed state detected by native input.
   */
  void SetNativePressedControl(MuonTitleBarControlAction action);

  /**
   * Updates title bar visibility state used for draggable regions.
   */
  void SetVisible(bool visible);

  /**
   * Recomputes draggable regions from the current or attached window size.
   */
  void UpdateDraggableRegions(CefRefPtr<CefWindow> window = nullptr);

  /**
   * Returns the configured title bar height in DIP.
   */
  int GetHeight() const;

  /**
   * Returns the configured right-side controls width in DIP.
   */
  int GetControlsWidth() const;

  /**
   * Handles an action requested by the internal title bar document.
   */
  void HandleAction(const std::string& action);

  /**
   * Returns whether native input may handle the standard title bar controls.
   */
  bool CanHandleNativeWindowControls() const;

  CefRefPtr<CefLifeSpanHandler> GetLifeSpanHandler() override;
  CefRefPtr<CefLoadHandler> GetLoadHandler() override;
  CefRefPtr<CefRequestHandler> GetRequestHandler() override;

  void OnAfterCreated(CefRefPtr<CefBrowser> browser) override;
  void OnBeforeClose(CefRefPtr<CefBrowser> browser) override;
  void OnLoadEnd(CefRefPtr<CefBrowser> browser,
                 CefRefPtr<CefFrame> frame,
                 int http_status_code) override;
  bool OnBeforeBrowse(CefRefPtr<CefBrowser> browser,
                      CefRefPtr<CefFrame> frame,
                      CefRefPtr<CefRequest> request,
                      bool user_gesture,
                      bool is_redirect) override;

 private:
  void SendState();
  void SendTitle();
  void SendIcon();
  void SendNativeHover();
  void SendNativePressed();
  void ExecuteJavaScript(const std::string& source);
  CefRefPtr<CefBrowserView> ResolveTitleBarView() const;
  CefRefPtr<CefWindow> ResolveWindow() const;

  const MuonTitleBarManifest manifest_;
  const MuonTitleBarBackgroundColor background_color_;
  CefWindowHandle window_handle_ = 0;
  CefRefPtr<CefBrowser> browser_;
  std::string title_ = "muon";
  std::string icon_data_url_;
  bool active_ = true;
  bool maximized_ = false;
  bool visible_ = true;
  bool loaded_ = false;
  MuonTitleBarControlAction native_hovered_control_ =
      MuonTitleBarControlAction::NoControl;
  MuonTitleBarControlAction native_pressed_control_ =
      MuonTitleBarControlAction::NoControl;

  IMPLEMENT_REFCOUNTING(MuonTitleBarController);
  DISALLOW_COPY_AND_ASSIGN(MuonTitleBarController);
};

/**
 * Registers a custom title bar controller for a window.
 */
void RegisterMuonTitleBarController(
    CefRefPtr<CefWindow> window,
    CefRefPtr<MuonTitleBarController> controller,
    int browser_id);

/**
 * Registers the BrowserView used to render a custom title bar.
 */
void RegisterMuonTitleBarView(CefRefPtr<CefWindow> window,
                              CefRefPtr<CefBrowserView> title_bar_view);

/**
 * Associates an internal title bar window with its app BrowserView.
 */
void RegisterMuonTitleBarBrowserView(CefRefPtr<CefWindow> window,
                                     CefRefPtr<CefBrowserView> browser_view);

/**
 * Associates an already registered custom title bar window with a browser id.
 */
void RegisterMuonTitleBarBrowser(CefRefPtr<CefWindow> window, int browser_id);

/**
 * Associates an already registered custom title bar BrowserView with a browser
 * id.
 */
void RegisterMuonTitleBarBrowserViewBrowser(
    CefRefPtr<CefBrowserView> browser_view,
    int browser_id);

/**
 * Returns whether a registered custom title bar controller entry should be
 * removed by an unregister request.
 *
 * @param registered_window Window pointer stored when the controller was
 * registered.
 * @param requested_window Window pointer received by the unregister request.
 * @param registered_controller Controller pointer stored when the controller
 * was registered.
 * @param requested_controller Controller pointer owned by the unregistering
 * window delegate.
 * @return true when the stored registration matches the unregister request.
 */
bool ShouldRemoveRegisteredMuonTitleBarController(
    const CefWindow* registered_window,
    const CefWindow* requested_window,
    const MuonTitleBarController* registered_controller,
    const MuonTitleBarController* requested_controller);

/**
 * Removes a custom title bar controller registration for a window.
 */
void UnregisterMuonTitleBarController(CefRefPtr<CefWindow> window);

/**
 * Removes a custom title bar controller registration by controller identity.
 */
void UnregisterMuonTitleBarController(
    CefRefPtr<MuonTitleBarController> controller);

/**
 * Clears all custom title bar registrations before CEF shutdown.
 */
void ClearMuonTitleBarRegistrations();

/**
 * Reapplies saved draggable regions after modal input blocking changes.
 * @param window Owner window.
 */
void UpdateRegisteredMuonDraggableRegions(CefRefPtr<CefWindow> window);

/**
 * Updates the registered custom title bar, if any.
 */
void SetRegisteredMuonTitleBarTitle(CefRefPtr<CefWindow> window,
                                    const std::string& title);

/**
 * Updates the registered custom title bar for a browser, if any.
 */
void SetRegisteredMuonTitleBarTitleForBrowser(int browser_id,
                                              const std::string& title);

/**
 * Updates the registered custom or native title bar icon, if any.
 */
void SetRegisteredMuonTitleBarIcon(CefRefPtr<CefWindow> window,
                                   const MuonTitleBarIcon* icon);

/**
 * Updates the registered custom or native title bar icon for a browser, if any.
 */
void SetRegisteredMuonTitleBarIconForBrowser(
    int browser_id,
    const MuonTitleBarIcon* icon);

/**
 * Updates the custom title bar view or native title bar visibility hint.
 *
 * @param window Window whose title bar visibility should change.
 * @param visible Whether the title bar should be visible.
 */
void SetRegisteredMuonTitleBarVisibility(CefRefPtr<CefWindow> window,
                                         bool visible);

/**
 * Updates the custom title bar view for a browser.
 *
 * @param browser_id Browser identifier whose window should be updated.
 * @param visible Whether the title bar should be visible.
 * @return true when a registered custom title bar handled the request.
 */
bool SetRegisteredMuonTitleBarVisibilityForBrowser(int browser_id,
                                                   bool visible);

/**
 * Updates page CSS draggable regions for a registered custom-titlebar window.
 *
 * @param window Window whose draggable regions should be updated.
 * @param browser_view Browser view that reported the draggable regions.
 * @param regions Draggable regions in browser view coordinates.
 */
void SetRegisteredMuonPageDraggableRegions(
    CefRefPtr<CefWindow> window,
    CefRefPtr<CefBrowserView> browser_view,
    const std::vector<CefDraggableRegion>& regions);

/**
 * Returns whether a point hits a CSS draggable page region.
 *
 * @param regions Draggable regions in page or browser view coordinates.
 * @param point Point in the same coordinate space as regions.
 * @return true when the point belongs to a draggable region and is not covered
 * by a no-drag region.
 */
bool IsMuonPageDraggableRegionPoint(
    const std::vector<CefDraggableRegion>& regions,
    const CefPoint& point);

/**
 * Builds registered page draggable-region search keys for a native input event.
 *
 * @param window_key Native window key for the event target, or zero.
 * @param registered_window_keys Registered page draggable-region window keys.
 * @return Window keys to test, in search order.
 */
std::vector<std::uintptr_t> GetMuonPageDraggableRegionSearchKeys(
    std::uintptr_t window_key,
    const std::vector<std::uintptr_t>& registered_window_keys);

/**
 * Returns whether a screen point hits registered page CSS draggable regions.
 *
 * @param window_handle Native window handle to search, or null to search all
 * registered windows.
 * @param screen_point DIP screen point to test.
 * @return true when the point belongs to a registered page draggable region.
 */
bool IsRegisteredMuonPageDraggableRegionPoint(
    CefWindowHandle window_handle,
    const CefPoint& screen_point);

/**
 * Forwards a native wheel event when it hits a page CSS draggable region.
 *
 * @param window_handle Native window handle that received the wheel event.
 * @param screen_point DIP screen point for the wheel event.
 * @param delta_x Wheel delta in the horizontal direction.
 * @param delta_y Wheel delta in the vertical direction.
 * @param modifiers Event flags using cef_event_flags_t values.
 * @return true when the wheel event was forwarded to a browser.
 */
bool ForwardRegisteredMuonPageDraggableRegionWheel(
    CefWindowHandle window_handle,
    const CefPoint& screen_point,
    int delta_x,
    int delta_y,
    uint32_t modifiers);

/**
 * Returns a registered standard title bar control hit by a screen point.
 *
 * @param window_handle Native top-level window handle.
 * @param screen_point DIP screen point to test.
 * @param window_bounds_in_screen Native top-level window bounds in DIP screen
 * coordinates.
 * @return Hit title bar control action, or NoControl.
 */
MuonTitleBarControlAction GetRegisteredMuonTitleBarControlActionAtScreenPoint(
    CefWindowHandle window_handle,
    const CefPoint& screen_point,
    const CefRect& window_bounds_in_screen);

/**
 * Returns whether a screen point hits a registered draggable title bar area.
 *
 * @param window_handle Native top-level window handle.
 * @param screen_point DIP screen point to test.
 * @param window_bounds_in_screen Native top-level window bounds in DIP screen
 * coordinates.
 * @return true when the point belongs to the title bar but not to a standard
 * control.
 */
bool IsRegisteredMuonTitleBarDragRegionPoint(
    CefWindowHandle window_handle,
    const CefPoint& screen_point,
    const CefRect& window_bounds_in_screen);

/**
 * Handles a registered standard title bar control action.
 *
 * @param window_handle Native top-level window handle.
 * @param action Control action to handle.
 * @return true when a registered title bar handled the action.
 */
bool HandleRegisteredMuonTitleBarControlAction(
    CefWindowHandle window_handle,
    MuonTitleBarControlAction action);

/**
 * Updates a registered title bar control hover state from native input.
 *
 * @param window_handle Native top-level window handle.
 * @param action Hovered control action, or NoControl to clear hover.
 * @return true when a registered title bar accepted the hover update.
 */
bool SetRegisteredMuonTitleBarHoveredControl(
    CefWindowHandle window_handle,
    MuonTitleBarControlAction action);

/**
 * Updates a registered title bar control pressed state from native input.
 *
 * @param window_handle Native top-level window handle.
 * @param action Pressed control action, or NoControl to clear pressed.
 * @return true when a registered title bar accepted the pressed update.
 */
bool SetRegisteredMuonTitleBarPressedControl(
    CefWindowHandle window_handle,
    MuonTitleBarControlAction action);

/**
 * Returns whether a custom-titlebar window has been registered for a browser.
 *
 * @param browser_id Browser identifier to test.
 * @return true when the browser has reached the window-created registration.
 */
bool HasRegisteredMuonWindowForBrowser(int browser_id);
