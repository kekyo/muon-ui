// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "vite";
import type { MuonAndroidApplicationResult } from "./build.ts";
import { isInstalled } from "./development-cache.ts";
import { createAndroidDebugger } from "./development-debugger.ts";
import type { AndroidDevTools } from "./development-devtools.ts";
import type { AndroidDevelopmentDevice } from "./devices.ts";

/**
 * Owns one serial's app, reverse mappings, debug socket and reconnect state.
 * @param device Selected ADB device.
 * @param logger Development terminal.
 * @param origin Trusted WebView origin.
 * @param devtools Frontend to use when CDP is enabled.
 * @param pauses Stopped device/application pairs and whether a forced install is pending.
 * @returns Operations for this device only.
 */
export const createAndroidDevelopmentDevice = (
  device: AndroidDevelopmentDevice,
  logger: Logger,
  origin: string,
  devtools: AndroidDevTools,
  pauses: Map<string, boolean>,
) => {
  const { adb, serial } = device;
  const debug = createAndroidDebugger(device, logger, origin, devtools);
  // The device may disconnect during the first Gradle build. Remember the
  // requested routes separately from the ones we actually own and may remove.
  const routes = new Map<string, string>();
  const owned = new Map<string, string>();
  let closed = false;
  let disconnected = false;
  let active: MuonAndroidApplicationResult | undefined;
  let launched: string | undefined;
  let previousPid: string | undefined;
  let deferred = false;
  const key = (id: string) => JSON.stringify([serial, id]);
  const route = (local: number, remote: number) => {
    routes.set("tcp:" + local, "tcp:" + remote);
  };
  const reverse = async (from: string, to: string) => {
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
  const stop = async (user: number) => {
    if (!active) throw new Error("No development APK installed yet.");
    const { applicationId } = active;
    await adb(
      "shell",
      "am",
      "force-stop",
      "--user",
      String(user),
      applicationId,
    );
    if (!pauses.has(key(applicationId))) pauses.set(key(applicationId), false);
    previousPid = undefined;
    await debug.stop();
    logger.info(
      `muon Android (${serial}) paused. Use Start or a + enter to resume.`,
    );
  };
  const install = async (
    result: MuonAndroidApplicationResult,
    force: boolean,
  ) => {
    if (!force && (await isInstalled(adb, result)))
      logger.info(`muon already installed ${result.applicationId} (${serial})`);
    else {
      if (closed) return;
      logger.info(`muon installing ${result.applicationId} (${serial})`);
      await adb("install", "-r", result.packagePath);
    }
  };
  const restart = async () => {
    if (!active) throw new Error("No development APK installed yet.");
    await debug.stop();
    previousPid = undefined;
    const { applicationId } = active;
    if (deferred)
      await install(active, pauses.get(key(applicationId)) ?? false);
    if (closed) return;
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
    deferred = false;
    pauses.delete(key(applicationId));
    launched = applicationId;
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
    for (const [from, to] of routes)
      if (owned.get(from) !== to) await reverse(from, to);
    const id = key(result.applicationId);
    if (pauses.has(id)) {
      deferred = true;
      if (force) pauses.set(id, true);
      logger.info(
        `muon Android (${serial}) paused. Deferring APK deployment until Start or a + enter.`,
      );
      return;
    }
    await install(result, force);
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
    for (const [from, to] of routes) {
      const current = list.find((line) => line.includes(` ${from} `));
      if (current) {
        // Leave unrelated port bindings alone until their owner releases them.
        if (owned.get(from) !== to || !current.endsWith(` ${from} ${to}`))
          return;
        continue;
      }
      await reverse(from, to);
      restored = true;
    }
    if (closed) return;
    if (disconnected || restored) {
      logger.info(`muon Android (${serial}) reconnected`);
      await deploy(active, false);
      disconnected = false;
    } else {
      const pid = await pidOf(active.applicationId);
      if (pid && pauses.has(key(active.applicationId))) {
        // The developer launched the application directly on the device.
        if (deferred) return await restart();
        pauses.delete(key(active.applicationId));
      }
      await observe(pid);
    }
  };
  return {
    get applicationId() {
      return active?.applicationId;
    },
    device,
    route,
    deploy,
    stop,
    restart,
    refresh,
    open: debug.open,
    toggle: debug.toggle,
    close: async () => {
      closed = true;
      await debug.stop();
      if (!owned.size || disconnected) return;
      // Vite's HMR client reconnects after the HTTP listener closes. A request
      // racing reverse --remove can terminate the host ADB server. Stop only
      // the development process we last observed before releasing its routes.
      if (launched && previousPid && (await pidOf(launched)) === previousPid) {
        try {
          await adb("shell", "am", "force-stop", "--user", "current", launched);
        } catch (error) {
          logger.warn("muon Android shutdown: " + String(error));
        }
      }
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
