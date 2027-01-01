/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#pragma once
#include "services/muon_service_io.h"
#include <yyjson.h>
#include <filesystem>
#include <map>

/** @param policy Registry I/O object, or null when no grants were declared.
 * @param approvals Destination for saved user decisions. @return Owner-dispatcher file executor and grants. */
MuonServiceIoSettings CreateDesktopMuonServiceIo(yyjson_val* policy, std::filesystem::path approvals = {});

/** Host-owned HTTP grant commands. Service runtimes receive only the matching policy. */
struct DesktopMuonHttpApprovals {
  std::map<std::string, std::shared_ptr<MuonServiceHttpApprovals>> services;
  /** @param id Registered service. @param operation Native approval action.
   * @param origin Requested destination. @param complete Response or error on the dispatcher. */
  void operator()(std::string id, std::string operation, std::string origin,
                  std::function<void(std::string, std::string)> complete) const;
};
