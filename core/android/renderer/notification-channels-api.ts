// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import type { MuonWebViewRpcClient } from './webview-rpc.js';
import { notificationIdentifier } from '../../common/renderer/notifications.js';
import {
  normalizeMuonAndroidNotificationChannel,
  type MuonAndroidNotificationCapabilities,
  type MuonAndroidNotificationChannel,
  type MuonAndroidNotificationChannelOptions,
} from './notification-channels.js';
export type {
  MuonAndroidNotificationCapabilities,
  MuonAndroidNotificationChannel,
  MuonAndroidNotificationChannelOptions,
  MuonAndroidNotificationImportance,
} from './notification-channels.js';

/** Android notification channel operations, exposed only when notifications are enabled. */
export interface MuonAndroidNotificationsApi {
  /**
   * Reads availability of Android-only notification features.
   * @returns Channel support independently of user permission.
   */
  readonly getCapabilities: () => Promise<MuonAndroidNotificationCapabilities>;
  /**
   * Registers a channel, preserving existing OS and user settings.
   * @param options - New channel definition; existing channels are left unchanged.
   * @returns Current effective channel settings; rejects on API 24/25.
   */
  readonly ensureChannel: (
    options: MuonAndroidNotificationChannelOptions
  ) => Promise<MuonAndroidNotificationChannel>;
  /**
   * Reads the current OS channel settings.
   * @param id - Category/channel ID to query.
   * @returns The channel or null when absent; rejects on API 24/25.
   */
  readonly getChannel: (
    id: string
  ) => Promise<MuonAndroidNotificationChannel | null>;
}

/**
 * Creates Android notification channel operations for an authorized page.
 * @param client - Page-owned RPC client.
 * @param capabilityId - Token authorizing Android notification operations.
 * @returns Channel operations with native JSON conversion.
 */
export const createMuonAndroidNotificationsApi = (
  client: MuonWebViewRpcClient,
  capabilityId: string
): MuonAndroidNotificationsApi => {
  const call = async <T>(
    name: string,
    args: readonly unknown[]
  ): Promise<T> => {
    const value = await client.call(
      capabilityId,
      `muon.android.notifications.${name}`,
      args
    );
    if (typeof value !== 'string')
      throw new TypeError('Android native JSON result is invalid');
    return JSON.parse(value) as T;
  };
  return Object.freeze({
    getCapabilities: async () =>
      await call<MuonAndroidNotificationCapabilities>('getCapabilities', []),
    ensureChannel: async (options: MuonAndroidNotificationChannelOptions) =>
      await call<MuonAndroidNotificationChannel>('ensureChannel', [
        JSON.stringify(normalizeMuonAndroidNotificationChannel(options)),
      ]),
    getChannel: async (id: string) =>
      await call<MuonAndroidNotificationChannel | null>('getChannel', [
        notificationIdentifier(id, 'Channel id'),
      ]),
  });
};
