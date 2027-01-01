/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#pragma once

#include "services/muon_service_io.h"
#include "muon_service_protocol.h"
#include "notifications/muon_notification_service.h"
#include <filesystem>

/** One desktop notification owner for all services and all application windows. */
class MuonServiceNotifications {
 public:
  /** @param startup Trusted UI bootstrap metadata. @param profile Application-local profile. */
  void Start(const std::string& startup, const std::filesystem::path& profile);
  /** @param id Registered service name. @param io Host callbacks for that service. */
  void Bind(const std::string& id, MuonServiceIoSettings& io);
  /** @param ui Other UI policy operations. @returns UI policy including the notification proxy. */
  MuonServiceUiPolicy Connect(MuonServiceUiPolicy ui);
  /** @param resume Recheck shutdown after draining accepted writes. @returns Whether shutdown may proceed. */
  bool Drain(std::function<void()> resume);

 private:
  using Reply = std::function<void(std::string, std::string)>;
  using Service = muon_internal::MuonNotificationService;
  static cardio::promise<void> Dispatch(std::shared_ptr<Service> service, std::string owner,
      std::string action, std::string value, Reply complete);
  cardio::promise<void> Stop(std::function<void()> resume);
  void Present(std::string startup_id);
  std::shared_ptr<Service> service_;
  std::vector<std::string> command_;
  std::map<std::string, Reply> waiters_;
  std::optional<std::string> pending_;
  bool stopping_ = false;
};
