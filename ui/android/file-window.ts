// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { access, realpath } from "node:fs/promises";
import { join } from "node:path";
import { createFileAdb } from "./file-adb.ts";
import { openAndroidToolWindow } from "./development-devtools.ts";
import type { AndroidDevelopmentDevice } from "./devices.ts";
import type { AppAction, AppState } from "./file-protocol.ts";
import { startFileServer } from "./file-server.ts";

/**
 * Opens a file window for one installed package without starting the app.
 * @param input Project, selected transport, staged CEF and optional Vite process owner.
 * @returns Window lifetime, independent of WebView and app process lifetime.
 */
export const openAndroidFiles = async (input: {
  root: string;
  packageDirectory: string;
  runtime: () => Promise<string>;
  device: AndroidDevelopmentDevice;
  applicationId: string;
  onAction:
    | ((action: Exclude<AppAction, "status">, user: number) => Promise<void>)
    | undefined;
  warn: (error: unknown) => void;
}) => {
  const { device, applicationId, warn } = input;
  const { adb, serial, executable, model } = device;
  const currentUser = async () => {
    const id = (await adb("shell", "am", "get-current-user")).trim();
    if (!/^\d+$/u.test(id))
      throw new Error("Cannot determine the active Android user.");
    return Number(id);
  };
  const user = await currentUser();
  const target = { serial, executable, applicationId, user };
  try {
    await createFileAdb(target)("/", "pwd", []);
  } catch (error) {
    throw new Error(
      `Cannot open ${applicationId} on ${serial}. Install a debuggable APK for user ${user} and check run-as. ${String(error)}`,
    );
  }
  const control = async (action: AppAction): Promise<AppState> => {
    if (action !== "status") {
      if ((await currentUser()) !== user)
        throw new Error("Android user changed. Reopen Files.");
      if (input.onAction) await input.onAction(action, user);
      else if (action === "stop")
        await adb(
          "shell",
          "am",
          "force-stop",
          "--user",
          String(user),
          applicationId,
        );
      else {
        const result = await adb(
          "shell",
          "am",
          "start",
          "-W",
          ...(action === "restart" ? ["-S"] : []),
          "--user",
          String(user),
          "-n",
          applicationId + "/dev.muon.runtime.MuonAppActivity",
        );
        if (/^Error|^Status: (?!ok)/mu.test(result)) throw new Error(result);
      }
    }
    try {
      const output = await adb(
        "shell",
        "pidof",
        applicationId,
        applicationId + ":muon_services",
        "||",
        "true",
      );
      return output.trim() ? "running" : "stopped";
    } catch {
      return "disconnected";
    }
  };
  const sourcePath = join(input.packageDirectory, "android-files");
  await access(join(sourcePath, "main/index.html"));
  const binary = await input.runtime();
  const server = await startFileServer({
    root: await realpath(input.root),
    target,
    model,
    control,
    warn,
  });
  return await openAndroidToolWindow(
    binary,
    {
      asset: { sourcePath },
      browser: { startPage: "asset://main/index.html#" + server.url },
      network: {
        allow: ["asset://main/**", server.url, "data:image/**"],
        localAccess: { loopbackOrigins: [{ scheme: "asset", domain: "main" }] },
      },
    },
    server.close,
    warn,
  );
};
