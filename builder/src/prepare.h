// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

#ifndef MUON_PREPARE_H
#define MUON_PREPARE_H

#ifndef MUON_PREPARE_TARGET_NAME
#ifdef _WIN32
#ifdef _WIN64
#define MUON_PREPARE_TARGET_NAME "windows-amd64"
#else
#define MUON_PREPARE_TARGET_NAME "windows-i686"
#endif
#else
#define MUON_PREPARE_TARGET_NAME "linux-amd64"
#endif
#endif

#include "prepare_progress.h"

/**
 * Runs the muon-builder command-line entry point.
 *
 * @param argc Number of command-line arguments.
 * @param argv Command-line argument values.
 * @return Process exit code for the prepare operation.
 */
int muon_prepare_main(int argc, char **argv);

/**
 * Prepares CEF and any embedded required runtimes inside an existing portable
 * muon runtime directory.
 *
 * @param muon_path Directory containing muon-core runtime files.
 * @param target Public runtime target such as linux-amd64, linux-armhf,
 * linux-arm64, windows-i686, or windows-amd64.
 * @param cache_dir Cache directory. Pass NULL to use the default cache.
 * @param force Non-zero to refresh runtime caches and rebuild placement.
 * @param quiet Non-zero to suppress progress messages.
 * @return 0 when the runtime is ready; non-zero on failure.
 */
int muon_prepare_in_place(const char *muon_path, const char *target,
                          const char *cache_dir, int force, int quiet);

/**
 * Prepares CEF and any embedded required runtimes inside an existing portable
 * muon runtime directory and reports progress events to the caller.
 *
 * @param muon_path Directory containing muon-core runtime files.
 * @param target Public runtime target such as linux-amd64, linux-armhf,
 * linux-arm64, windows-i686, or windows-amd64.
 * @param cache_dir Cache directory. Pass NULL to use the default cache.
 * @param force Non-zero to refresh runtime caches and rebuild placement.
 * @param quiet Non-zero to suppress diagnostic text output.
 * @param runtime_in_use Refuse replacement if an existing process holds the runtime.
 * @param progress_callback Callback receiving progress events, or NULL.
 * @param progress_user_data Opaque value passed to progress_callback.
 * @return 0 when the runtime is ready; non-zero on failure.
 */
int muon_prepare_in_place_with_progress(
    const char *muon_path, const char *target, const char *cache_dir, int force,
    int quiet, int runtime_in_use, MuonPrepareProgressCallback progress_callback,
    void *progress_user_data);

/**
 * Prepares CEF, muon files, and any embedded required runtimes in a separate
 * staging directory and reports progress events to the caller.
 *
 * @param muon_path Directory containing source muon-core runtime files.
 * @param stage_dir Directory where executable runtime files are staged.
 * @param target Public runtime target such as linux-amd64, linux-armhf,
 * linux-arm64, windows-i686, or windows-amd64.
 * @param cache_dir Cache directory. Pass NULL to use the default cache.
 * @param force Non-zero to refresh runtime caches and rebuild placement.
 * @param quiet Non-zero to suppress diagnostic text output.
 * @param runtime_in_use Refuse replacement if an existing process holds the runtime.
 * @param progress_callback Callback receiving progress events, or NULL.
 * @param progress_user_data Opaque value passed to progress_callback.
 * @return 0 when the staged runtime is ready; non-zero on failure.
 */
int muon_prepare_staged_with_progress(
    const char *muon_path, const char *stage_dir, const char *target,
    const char *cache_dir, int force, int quiet, int runtime_in_use,
    MuonPrepareProgressCallback progress_callback, void *progress_user_data);

/** Private staging area owned by the privileged Linux helper. */
typedef struct {
  /** Newly created, inaccessible to other users, on the runtime filesystem. */
  const char *workspace;
  /** Digest of the installed sandbox, or NULL when a rebuild is required. */
  const char *installed_sandbox_sha256;
  /** Root-only destination for a scheduled update, or NULL on normal startup. */
  const char *pending;
  /** Set and check permissions before publication. Return zero on success. */
  int (*finalize)(const char *directory, const char *sandbox_sha256);
  /** Publish a complete tree or just the updated launcher configuration. */
  int (*publish)(const char *directory, const char *runtime, int config_only);
} MuonSystemStage;

/** Check a protected system tree against the installed application and sandbox. */
int muon_system_runtime_matches(const char *source, const char *runtime,
                                const char *sandbox_sha256);

/**
 * Prepares an installed system runtime while the helper holds the cache lock.
 * @param source Installed application directory.
 * @param runtime Validated system runtime destination.
 * @param target Linux target embedded in the helper.
 * @param cache Validated shared download directory.
 * @param stage Private staging area, valid until the call returns.
 * @return Zero on success, nonzero on failure.
 */
int muon_prepare_system_runtime(const char *source, const char *runtime,
                                const char *target, const char *cache,
                                const MuonSystemStage *stage);

#endif
