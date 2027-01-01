// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

#ifndef MUON_PREPARE_LAUNCHER_CONFIG_H
#define MUON_PREPARE_LAUNCHER_CONFIG_H

#include "prepare_node.h"

#define MUON_LAUNCHER_CONFIG_FILE_NAME "muon-launcher.ini"
#define MUON_LAUNCHER_DEFAULT_CATALOG_REFRESH_INTERVAL_SECONDS 604800ULL

typedef struct {
  /** Optional user override. An empty value inherits launcher.cefUpdateMode. */
  char cef_update_mode[16];
  /** Effective CEF version selection policy. */
  char *cef_version_policy;
  /** Whether cef_version_policy was explicitly present in the ini file. */
  int has_cef_version_policy;
  /** Effective exact CEF version used by the exact policy. */
  char *cef_exact_version;
  /** Whether cef_exact_version was explicitly present in the ini file. */
  int has_cef_exact_version;
  /** Effective catalog refresh interval in seconds. */
  unsigned long long catalog_refresh_interval_seconds;
  /** Last successful CEF catalog update Unix timestamp. */
  unsigned long long cef_last_catalog_update_unix;
  /** Last successful Node.js catalog update Unix timestamp. */
  unsigned long long node_last_catalog_update_unix;
  /** Whether a catalog update was requested for the next launcher run. */
  int update_requested;
  /** Catalog update request Unix timestamp. */
  unsigned long long update_requested_at_unix;
  /** One durable request may cover both the Node.js and CEF catalogs. */
  unsigned long long refresh_id;
  int node_refreshed;
  int cef_refreshed;
} MuonLauncherConfig;

void muon_launcher_config_init_defaults(MuonLauncherConfig *config);
void muon_launcher_config_free(MuonLauncherConfig *config);
int muon_launcher_config_read(const char *runtime_dir,
                               MuonLauncherConfig *config);
/**
 * Reads launcher settings, applying default_version_policy when versionPolicy
 * is not explicitly present.
 */
int muon_launcher_config_read_with_default(const char *runtime_dir,
                                            const char *default_version_policy,
                                            MuonLauncherConfig *config);
int muon_launcher_config_write(const char *runtime_dir,
                                const MuonLauncherConfig *config);
int muon_launcher_config_validate(const MuonLauncherConfig *config);
int muon_launcher_valid_update_mode(const char *mode);
int muon_launcher_read_settings(const char *runtime_dir, MuonLauncherConfig *config);
/**
 * Reads the embedded muon.json launcher.defaultVersionPolicy from this
 * executable.
 *
 * The returned policy is heap-allocated and must be released with free().
 */
int muon_launcher_get_embedded_default_version_policy(char **policy);
/**
 * Reads the embedded muon.json launcher.appId from this executable.
 *
 * The returned app ID is heap-allocated and must be released with free().
 * When the embedded config has no appId, *app_id is set to NULL.
 */
int muon_launcher_get_embedded_app_id(char **app_id);

/** Read a string from launcher, leaving *value NULL if absent. Caller frees it. */
int muon_launcher_get_embedded_string(const char *key, char **value);

/**
 * Validate the optional embedded CEF bundle identity for this launcher.
 * @param target Public target name.
 * @param version Expected tested version.
 * @param digest Output buffer of 65 bytes, empty if bundling is disabled.
 * @param size Output archive size in bytes.
 * @return Zero for valid or absent metadata, negative for invalid metadata.
 */
int muon_launcher_cef_bundle(const char *target, const char *version,
                             char digest[65], unsigned long long *size);

/**
 * Reads launcher.notificationRegistration.activatorClsid for maintenance.
 * @param clsid Receives a heap-allocated string, or NULL when absent. Free it
 *     with free() after use.
 * @return Zero on success, nonzero for malformed configuration or allocation failure.
 */
int muon_launcher_get_embedded_notification_clsid(char **clsid);

/**
 * Reads the embedded muon.json launcher.nodeRuntime from this executable.
 *
 * @param requirement Receives owned requirement fields when present. The
 *     output is always safe to pass to
 *     muon_prepare_free_node_runtime_requirement().
 * @param present Receives non-zero when launcher.nodeRuntime is present.
 * @return 0 on success, or non-zero when the embedded TLV or requirement
 *     schema is invalid.
 *
 * @remarks The returned requirement fields must be released with
 *     muon_prepare_free_node_runtime_requirement(). Bytes after the counted
 *     root TLV value belong to fixed-slot padding and are not decoded.
 */
int muon_launcher_get_embedded_node_runtime_requirement(
    MuonNodeRuntimeRequirement *requirement, int *present);

#endif
