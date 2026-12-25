/* muon - File work shared by Apple application and service hosts.
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#pragma once
#include <dispatch/dispatch.h>
#include <exception>
#include <functional>

/** Submit blocking operations to the system pool. Independent connections
 * must be able to progress while another connection is waiting for a lock.
 * @param work File operation, serialized per connection by the caller.
 * @param done Runs on the worker and must post back to the owner dispatcher. */
inline void SubmitMuonAppleFileWork(std::function<void()> work,
                                    std::function<void(std::exception_ptr)> done) {
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    std::exception_ptr failure;
    try { work(); }
    catch (...) { failure = std::current_exception(); }
    done(failure);
  });
}
