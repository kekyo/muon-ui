// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "vite";
import type { MuonAndroidApplicationResult } from "./build.ts";
import { isInstalled } from "./development-cache.ts";
import { createAndroidDebugger } from "./development-debugger.ts";
import type { selectAndroidDevice } from "./devices.ts";

/**
 * Owns one serial's app, reverse mappings, debug socket and reconnect state.
 * @param device Selected ADB device.
 * @param logger Development terminal.
 * @param origin Trusted WebView origin.
 * @param debuggerEnabled Whether to expose CDP.
 * @returns Operations for this device only.
 */
export const createAndroidDevelopmentDevice = (
  device: Awaited<ReturnType<typeof selectAndroidDevice>>,
  logger: Logger,
  origin: string,
  debuggerEnabled: boolean,
) => {
  const { adb, serial } = device;
  const debug = createAndroidDebugger(device, logger, origin, debuggerEnabled);
  const owned = new Map<string, string>();
  let closed = false;
  let disconnected = false;
  let active: MuonAndroidApplicationResult | undefined;
  let previousPid: string | undefined;
  const reverse = async (local: number, remote: number) => {
    const from = "tcp:" + local;
    const to = "tcp:" + remote;
    if (owned.get(from) === to) return;
    await adb("reverse", "--no-rebind", from, to);
    owned.set(from, to);
  };
  const mappings = async () =>
    (await adb("reverse", "--list")).trim().split(/\r?\n/u);
  const pidOf = async (id: string) => {
    try {
      const pid = (await adb("shell", "pidof", id)).trim();
      if (/^\d+$/u.test(pid)) return pid;
    } catch {
      // pidof reports a non-zero exit status for a stopped application.
    }
    return undefined;
  };
  const observe = async (pid: string | undefined) => {
    if (pid === previousPid) return;
    if (pid) {
      await debug.attach(pid);
    } else {
      await debug.stop();
      logger.info(
        `muon Android (${serial}) stopped. Waiting for the app or a + enter.`,
      );
    }
    previousPid = pid;
  };
  const restart = async () => {
    if (!active) throw new Error("No development APK installed yet.");
    await debug.stop();
    previousPid = undefined;
    const { applicationId } = active;
    const status = await adb(
      "shell",
      "am",
      "start",
      "-W",
      "-S",
      "-n",
      applicationId + "/dev.muon.runtime.MuonAppActivity",
    );
    if (/^Error|^Status: (?!ok)/mu.test(status)) throw new Error(status);
    logger.info(`muon launched ${applicationId} (${serial})`);
    // ActivityManager may complete the start request before pidof sees the process.
    for (let attempt = 0; attempt < 30 && !closed; attempt++) {
      const pid = await pidOf(applicationId);
      if (pid) {
        await observe(pid);
        return;
      }
      await delay(100);
    }
    if (!closed)
      logger.warn("muon Android process not found: " + applicationId);
  };
  const deploy = async (
    result: MuonAndroidApplicationResult,
    force: boolean,
  ) => {
    active = result;
    if (!force && (await isInstalled(adb, result)))
      logger.info(`muon already installed ${result.applicationId} (${serial})`);
    else {
      if (closed) return;
      logger.info(`muon installing ${result.applicationId} (${serial})`);
      await adb("install", "-r", result.packagePath);
    }
    if (!closed) await restart();
  };
  const refresh = async () => {
    if (closed || !active) return;
    let list: string[];
    try {
      list = await mappings();
    } catch {
      if (!disconnected) {
        logger.warn(
          `muon Android (${serial}) disconnected. Waiting for the same device.`,
        );
        disconnected = true;
        previousPid = undefined;
        await debug.stop();
      }
      return;
    }
    let restored = false;
    for (const [from, to] of owned) {
      if (list.some((line) => line.endsWith(` ${from} ${to}`))) continue;
      await adb("reverse", "--no-rebind", from, to);
      restored = true;
    }
    if (closed) return;
    if (disconnected || restored) {
      logger.info(`muon Android (${serial}) reconnected`);
      await deploy(active, false);
      disconnected = false;
    } else await observe(await pidOf(active.applicationId));
  };
  return {
    reverse,
    deploy,
    restart,
    refresh,
    open: debug.open,
    toggle: debug.toggle,
    close: async () => {
      closed = true;
      await debug.stop();
      if (!owned.size || disconnected) return;
      try {
        const list = await mappings();
        for (const [from, to] of owned)
          if (list.some((line) => line.endsWith(` ${from} ${to}`)))
            await adb("reverse", "--remove", from);
      } catch (error) {
        logger.warn("muon ADB cleanup: " + String(error));
      }
    },
  };
};
