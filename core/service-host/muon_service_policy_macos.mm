/* muon - File work for the CEF main loop and the POSIX service dispatcher.
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#include "muon_service_policy.h"
#include "../apple/muon_file_work.h"

cardio::promise<void> RunMuonServiceFileWork(std::function<void()> work) {
  auto source = std::make_shared<cardio::promise_source<void>>();
  auto pending = source->get_promise();
  SubmitMuonAppleFileWork(std::move(work), [source](std::exception_ptr failure) {
    if (failure) source->reject(failure);
    else source->resolve();
  });
  return pending;
}
