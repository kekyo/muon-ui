// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { join, resolve } from "node:path";
import type { ViteDevServer } from "vite";
import type { MuonVitePluginOptions } from "../common/vite.ts";
import type { MuonRuntimePluginConfig } from "../common/capability.ts";
import type { MuonResolvedPluginAccessOptions } from "../common/plugin-access.ts";
import {
  readBuildConfig,
  readPackageJson,
  resolvePackageDirectory,
} from "../common/build-config.ts";
import { ensureMuonGitignoreEntry } from "../common/gitignore.ts";
import {
  androidDeviceRequirements,
  buildMuonAndroidTarget,
  prepareMuonAndroidTarget,
} from "./target.ts";
import { selectAndroidDevices } from "./devices.ts";
import { createAndroidDevelopmentDevice } from "./development-device.ts";
import {
  createAndroidDevTools,
  createAndroidToolRuntime,
} from "./development-devtools.ts";
import { openAndroidFiles } from "./file-window.ts";
import {
  createMuonDevelopmentServiceWatcher,
  type MuonDevelopmentServiceWatcher,
} from "../cef/development-service-watch.ts";
import type { MuonServiceInput } from "../common/service-inputs.ts";

// A Vite config reload replaces its server, but reuses the terminal's inline
// config. A new project session must not inherit an earlier session's stops.
const pausedApplications = new WeakMap<object, Map<string, boolean>>();

/**
 * Starts the Android application when Vite starts listening.
 * @param server Development server owning this session.
 * @param terminal Vite server owning terminal shortcuts for all backends.
 * @param options Plugin configuration.
 * @param selection Command-line overrides for this session only.
 * @param runtimePluginConfig Policy of the modules served by this Vite instance.
 * @param nativePluginAccess Android native artifacts resolved by Vite.
 * @param certificateAuthority Generated localhost CA, or undefined for user-supplied HTTPS.
 * @param nativeInputs Project and package files that supply native plugins.
 * @returns Cleanup for server closure or restart.
 */
export const startAndroidDevelopment = async (
  server: ViteDevServer,
  terminal: ViteDevServer,
  options: MuonVitePluginOptions,
  selection: { avd: string | undefined; selectDevice: boolean },
  runtimePluginConfig: MuonRuntimePluginConfig,
  nativePluginAccess: MuonResolvedPluginAccessOptions | undefined,
  certificateAuthority: string | undefined,
  nativeInputs: readonly MuonServiceInput[],
) => {
  const { root, logger } = server.config;
  await ensureMuonGitignoreEntry(root);
  if (!server.httpServer || options.open === false) return undefined;
  const build = typeof options.build === "object" ? options.build : {};
  const directory = join(root, ".muon/development/android");
  const packageDirectory = resolvePackageDirectory(build.packageDirectory);
  const runtime = createAndroidToolRuntime(root, packageDirectory, options);
  const devtools = createAndroidDevTools(options, runtime);
  const windows = new Map<
    string,
    Awaited<ReturnType<typeof openAndroidFiles>>
  >();
  const sessionConfig = terminal.config.inlineConfig;
  const pauses =
    pausedApplications.get(sessionConfig) ?? new Map<string, boolean>();
  pausedApplications.set(sessionConfig, pauses);
  const { config, directory: configDirectory } = await readBuildConfig(
    root,
    build.configPath,
  );
  const tools = await prepareMuonAndroidTarget(
    root,
    packageDirectory,
    config,
    configDirectory,
    build.android,
    process.env,
    false,
  );
  const { abis, minSdk } = androidDeviceRequirements({
    ...(config.android as Record<string, unknown>),
    ...build.android,
  });
  const deviceOptions =
    selection.avd !== undefined || selection.selectDevice
      ? undefined
      : options.dev?.android;
  const devices = await selectAndroidDevices({
    sdkPath: tools.sdkPath,
    root,
    serial: deviceOptions?.serial,
    avd: selection.avd ?? deviceOptions?.avd,
    selectDevice: selection.selectDevice,
    minSdk: minSdk ?? tools.toolchain.minSdk,
    targetSdk: tools.toolchain.targetSdk,
    abis,
    info: (message) => logger.info(message),
  });
  for (const device of devices)
    logger.info(`muon Android: ${device.model} (${device.serial})`);
  server.ws.on("muon:android:connected", (_data, client) => {
    logger.info("muon Android HMR connected");
    client.socket.once("close", () =>
      logger.info("muon Android HMR disconnected"),
    );
  });
  server.ws.on("muon:android:updated", () =>
    logger.info("muon Android HMR updated"),
  );
  const devicePort = server.config.server.port || 5173;
  const startPage = new URL(`https://localhost:${devicePort}`);
  startPage.pathname = server.config.base;
  const sessions = devices.map((device) =>
    createAndroidDevelopmentDevice(
      device,
      logger,
      startPage.origin,
      devtools,
      pauses,
    ),
  );
  const each = async (
    action: (session: (typeof sessions)[number]) => Promise<void>,
  ) => {
    await Promise.all(
      sessions.map(async (session, index) => {
        try {
          await action(session);
        } catch (error) {
          report(`${devices[index]!.serial}: ${String(error)}`);
        }
      }),
    );
  };
  let closed = false;
  let pending: Promise<void> | undefined;
  let checking: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let reloadTimer: NodeJS.Timeout | undefined;
  let watcher: MuonDevelopmentServiceWatcher | undefined;
  const inputs: MuonServiceInput[] = [
    ...nativeInputs,
    { kind: "tree", path: join(packageDirectory, "android") },
    ...[
      "package.json",
      ...(build.configPath
        ? [build.configPath]
        : ["muon.json", "muon.json5", "muon.jsonc"]),
    ].map((path) => ({ kind: "file" as const, path: resolve(root, path) })),
  ];
  const report = (error: unknown) => {
    if (!closed) logger.error("muon Android: " + String(error));
  };
  const watch = async (observed: MuonServiceInput[]) => {
    if (closed || server.config.server.watch === null) return;
    if (watcher) {
      await watcher.replace([...inputs, ...observed]);
      return;
    }
    watcher = await createMuonDevelopmentServiceWatcher(
      inputs,
      (path) => {
        clearTimeout(reloadTimer);
        // A policy or native catalog edit must replace the virtual modules as
        // well as the APK. Reuse Vite's normal config-reload transaction.
        reloadTimer = setTimeout(async () => {
          if (closed) return;
          logger.info("muon Android input changed: " + path);
          try {
            await server.restart();
          } catch (error) {
            report(error);
          }
        }, 100);
      },
      report,
    );
  };
  const check = async () => {
    if (closed) return;
    try {
      if (!pending) {
        checking = each((session) => session.refresh());
        await checking;
      }
    } catch (error) {
      report(error);
    } finally {
      checking = undefined;
      if (!closed) timer = setTimeout(check, 1500);
    }
  };
  const deploy = async (force: boolean) => {
    const address = server.httpServer?.address();
    if (!address || typeof address === "string")
      throw new Error("Android requires a Vite TCP listener.");
    logger.info("muon Android page: " + startPage.href);
    const settings = { ...build, runtimePluginConfig, nativePluginAccess };
    const observed: MuonServiceInput[] = [];
    let result;
    try {
      result = await buildMuonAndroidTarget({
        root,
        packageDirectory,
        packageJson: await readPackageJson(root),
        config: {
          ...config,
          config: { ...(config.config as object), ...options.dev?.config },
        },
        configDirectory,
        options: settings,
        assets: {
          sourcePath: join(directory, "assets"),
          prefix: "main",
        },
        environment: process.env,
        progress: undefined,
        development: {
          onInput: (input) => observed.push(input),
          beforeBuild: async () => await watch(observed),
          force,
          directory,
          startPage: startPage.href,
          certificateAuthority,
          applicationId: options.dev?.android?.applicationId,
        },
      });
    } catch (error) {
      // Keep failed imports watched so saving a fix also retries deployment.
      await watch(observed);
      throw error;
    }
    if (!closed)
      await each(async (session) => {
        session.route(devicePort, address.port);
        const ws = server.config.server.ws;
        if (
          ws &&
          server.config.server.hmr !== false &&
          (ws.clientPort || ws.port)
        )
          session.route(ws.clientPort || ws.port!, ws.port || address.port);
        await session.deploy(result, force);
      });
  };
  const exclusive = async (action: () => Promise<void>) => {
    if (closed) throw new Error("Android development has ended.");
    if (pending) throw new Error("muon Android deployment is in progress.");
    try {
      pending = (async () => {
        if (checking) await Promise.allSettled([checking]);
        if (closed) throw new Error("Android development has ended.");
        await action();
      })();
      await pending;
    } finally {
      pending = undefined;
    }
  };
  const run = async (action: () => Promise<void>) => {
    if (closed) return;
    if (pending) {
      logger.warn("muon Android deployment is in progress.");
      return;
    }
    try {
      await exclusive(action);
    } catch (error) {
      report(error);
    }
  };
  const files = async (session: (typeof sessions)[number]) => {
    const { device, applicationId } = session;
    if (!applicationId) throw new Error("No development APK installed yet.");
    if (windows.get(device.serial)?.running) {
      logger.info(`muon Android Files already open (${device.serial}).`);
      return;
    }
    const window = await openAndroidFiles({
      root,
      packageDirectory,
      device,
      applicationId,
      runtime,
      warn: (error) =>
        logger.warn(`muon Android Files (${device.serial}): ${String(error)}`),
      onAction: async (action, user) =>
        await exclusive(async () => {
          if (applicationId !== session.applicationId)
            throw new Error("Android application changed. Reopen Files.");
          if (action === "stop") await session.stop(user);
          else await session.restart();
        }),
    });
    windows.set(device.serial, window);
    logger.info(`muon Android Files: ${applicationId} (${device.serial})`);
  };
  // Vite's CLI can relay SIGINT while the first signal is still closing
  // the server. Keep the listener until both ADB directions are released.
  let interrupting = false;
  const interrupt = async () => {
    if (interrupting || closed) return;
    interrupting = true;
    try {
      await terminal.close();
    } catch (error) {
      report(error);
    } finally {
      process.off("SIGINT", interrupt);
    }
  };
  server.httpServer.once("listening", async () => {
    process.on("SIGINT", interrupt);
    terminal.bindCLIShortcuts({
      customShortcuts: [
        ...(devtools === undefined
          ? []
          : [
              {
                key: "d",
                description: "open Android WebView DevTools",
                action: async () =>
                  await run(
                    async () => await each((session) => session.open()),
                  ),
              },
            ]),
        {
          key: "f",
          description: "open Android application files",
          action: async () => await run(async () => await each(files)),
        },
        {
          key: "a",
          description: "restart the Android application",
          action: async () =>
            await run(async () => await each((session) => session.restart())),
        },
        {
          key: "l",
          description: "toggle Android application logcat",
          action: () => sessions.forEach((session) => session.toggle()),
        },
        {
          key: "i",
          description: "rebuild and reinstall the Android APK",
          action: async () => await run(async () => await deploy(true)),
        },
      ],
    });
    await run(async () => {
      await watch([]);
      await deploy(false);
    });
    if (!closed) timer = setTimeout(check, 1500);
  });
  return async () => {
    closed = true;
    clearTimeout(timer);
    clearTimeout(reloadTimer);
    await Promise.allSettled([pending, checking]);
    await Promise.all(
      [...windows.values()].map(async (window) => await window.close()),
    );
    await watcher?.close();
    await each((session) => session.close());
    process.off("SIGINT", interrupt);
  };
};
