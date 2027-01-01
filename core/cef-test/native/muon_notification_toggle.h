/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once
#include <optional>

/** Observes a boolean notification switch until the requested state is confirmed.
 * @tparam Read Callable returning the current boolean state or nullopt.
 * @tparam Toggle Callable returning whether the UI provider accepted the toggle.
 * @param read Reads the current state; nullopt represents an indeterminate UI.
 * @param toggle Changes the switch once its initial state is known.
 * @param requested Desired state, or nullopt for observation without mutation.
 * @param toggled Whether the provider has already accepted a toggle for this request.
 * @returns The confirmed state, or nullopt to await another UIA event. The caller
 *     retains its existing deadline; an indefinite unknown state is not success.
 */
template <typename Read, typename Toggle>
static std::optional<bool> ObserveMuonNotificationToggle(
    Read read, Toggle toggle, std::optional<bool> requested, bool& toggled) {
  auto state = read();
  if (!state) return std::nullopt;
  if (!requested) return state;
  if (state != requested && !toggled) {
    if (!toggle()) return std::nullopt;
    toggled = true;
    state = read();
  }
  return state == requested ? state : std::nullopt;
}
