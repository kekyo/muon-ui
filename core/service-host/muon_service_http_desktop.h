/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 */
#pragma once
#include "services/muon_service_http.h"

/** Sends one validated request using the desktop operating system's TLS trust configuration. */
MuonServiceHttpResult RunDesktopMuonServiceHttp(const MuonServiceHttpHop& hop, MuonServiceIoCancellation& cancel);
