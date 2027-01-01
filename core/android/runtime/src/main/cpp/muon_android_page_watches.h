/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#pragma once

#include "muon_android_files.h"
#include "rpc/muon_rpc_host.h"
#include <cardio.h>

/** One document's outstanding inotify registrations and next-event RPCs. */
struct MuonAndroidPageWatches;

/** Creates a document-owned registry. All entry points run on its owner Looper.
 * @param dispatcher Lease retaining the owner until deferred completions drain.
 * @param submit Schedules one opaque operation on the existing two-worker file executor.
 * @return Empty registry for this document.
 */
std::shared_ptr<MuonAndroidPageWatches> CreateMuonAndroidPageWatches(
    std::shared_ptr<cardio::dispatcher_host_android_auto> dispatcher, std::function<void(std::function<void()>)> submit);

/** Handles an authorized acquire, start, next or release request.
 * @param watches Registry for this document.
 * @param directory App files directory for resolving relative paths.
 * @param request Common RPC identity and capability.
 * @param message Envelope containing the decoded arguments.
 * @param complete Generation-checked completion on the owner Looper.
 */
void InvokeMuonAndroidPageWatch(const std::shared_ptr<MuonAndroidPageWatches>& watches,
    const std::string& directory, const MuonRpcCallRequest& request, const MuonAndroidWireMessage& message,
    MuonRpcHostCompletion complete);

/** Cancels work associated with an owner-local call identifier. */
void CancelMuonAndroidPageWatch(const std::shared_ptr<MuonAndroidPageWatches>& watches, uint32_t id);
/** Releases a document and cancels all its pending waits. */
void CloseMuonAndroidPageWatches(const std::shared_ptr<MuonAndroidPageWatches>& watches);
/** Returns the number of reserved and active watch slots. */
size_t CountMuonAndroidPageWatches(const std::shared_ptr<MuonAndroidPageWatches>& watches);
