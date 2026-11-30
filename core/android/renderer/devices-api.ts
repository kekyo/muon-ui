// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import type { MuonWebViewRpcClient } from './webview-rpc.js';

/** Android USB device as observed during this attachment. */
export interface MuonAndroidUsbDevice {
  /** Opaque ID that expires when this attachment ends. */
  readonly connectionId: string;
  /** USB vendor and product identifiers from the device descriptor. */
  readonly vendorId: number;
  /** USB product identifier. */
  readonly productId: number;
  /** Manufacturer-provided product name, when readable. */
  readonly productName: string | null;
  /** Serial number, available only after permission and when supplied. */
  readonly serialNumber: string | null;
  /** USB device class. Composite devices can report zero. */
  readonly deviceClass: number;
  /** Classes of the interfaces offered by the attached device. */
  readonly interfaceClasses: readonly number[];
  /** Whether the application currently has USB permission for this device. */
  readonly permitted: boolean;
}

/** Observe USB attachments and explicitly ask the user to grant access. */
export interface MuonAndroidUsbApi {
  /** List current devices without starting a foreground service.
   * @returns One entry per attachment, including devices without permission.
   */
  readonly listDevices: () => Promise<readonly MuonAndroidUsbDevice[]>;
  /** Ask Android to grant the application access to one attachment.
   * @param connectionId - Opaque ID returned by listDevices.
   * @returns The grant state. Rejects if the device detached.
   */
  readonly requestPermission: (connectionId: string) => Promise<boolean>;
}

const readJson = async <T>(
  client: MuonWebViewRpcClient,
  id: string,
  path: string,
  args: readonly string[]
): Promise<T> => {
  const value = await client.call(id, path, args);
  if (typeof value !== 'string')
    throw new TypeError('Android device result must be JSON');
  return JSON.parse(value) as T;
};

/** Create the USB host API for one page.
 * @param client - Document-owned RPC client.
 * @param id - Granted USB capability.
 * @returns Attachment enumeration and explicit permission requests.
 */
export const createMuonAndroidUsbApi = (
  client: MuonWebViewRpcClient,
  id: string
): MuonAndroidUsbApi =>
  Object.freeze({
    listDevices: async () =>
      await readJson<readonly MuonAndroidUsbDevice[]>(
        client,
        id,
        'muon.android.usb.listDevices',
        []
      ),
    requestPermission: async (connectionId: string) => {
      if (typeof connectionId !== 'string' || !connectionId)
        throw new TypeError('Expected a USB attachment ID');
      return await readJson<boolean>(
        client,
        id,
        'muon.android.usb.requestPermission',
        [connectionId]
      );
    },
  });
