// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

#ifndef MUON_CEF_UPDATE_H
#define MUON_CEF_UPDATE_H

#include "prepare_cef.h"
#include <stdint.h>

/** One private connection and one runtime lease per browser lifetime. */
typedef struct MuonUpdate MuonUpdate;
char *muon_default_cache_dir(void);
int muon_launcher_is_deployed(void);
int muon_update_reference(MuonCefReference *reference);
int muon_update_in_use(const MuonUpdate *update);
/** Return 1 when the existing verified runtime was inherited, 0 for bootstrap. */
int muon_update_inherit(const char *runtime, const char *destination, size_t *files);
int muon_update_record_files(const char *destination, const char *release,
                             const char *resources, const char *version);
MuonUpdate *muon_update_open(const char *runtime, const char *cache,
                             const char *app, int portable);
int muon_update_begin(MuonUpdate *update, int allow_activation);
int muon_update_connect(MuonUpdate *update);
void muon_update_serve(MuonUpdate *update);
int muon_update_finish(MuonUpdate *update, int exit_code);
void muon_update_close(MuonUpdate *update);
#ifdef _WIN32
int muon_update_worker(const char *handle);
#endif

#endif
