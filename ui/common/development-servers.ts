// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import type { InlineConfig, Plugin, PluginOption, ViteDevServer } from "vite";
import { getMuonVitePluginOptions } from "./vite-options.ts";
import type { MuonVitePluginOptions } from "./vite.ts";

/**
 * Runs the Android graph alongside a desktop development server. The parent
 * owns CLI input and Vite config file restarts for both graphs.
 * @param parent Desktop Vite server.
 * @param createPlugin Factory producing an independent Android plugin instance.
 * @returns Cleanup that also waits for in-flight creation.
 */
export const startAndroidCompanion = (
  parent: ViteDevServer,
  createPlugin: (options: MuonVitePluginOptions) => Plugin,
  target: "android" | "ios" = "android",
) => {
  const { config, httpServer } = parent;
  const port = (config.server.port || 5173) + 1;
  let child: ViteDevServer | undefined;
  let pending: Promise<void> | undefined;
  let closed = false;
  const start = async () => {
    const { createServer, loadConfigFromFile, mergeConfig } =
      await import("vite");
    const inline = config.inlineConfig;
    // Re-evaluate the project so React, module transforms and other stateful
    // plugins have independent instances for the two module graphs.
    const file =
      config.configFile &&
      (await loadConfigFromFile(
        {
          command: "serve",
          mode: config.mode,
          isSsrBuild: false,
          isPreview: false,
        },
        config.configFile,
        config.root,
        config.logLevel,
        config.logger,
        inline.configLoader,
      ));
    const source: InlineConfig = mergeConfig(file ? file.config : {}, inline);
    const plugins: Plugin[] = [];
    const collect = async (candidate: PluginOption): Promise<void> => {
      const plugin = await candidate;
      if (Array.isArray(plugin)) {
        for (const entry of plugin) await collect(entry);
      } else if (plugin) {
        const options = getMuonVitePluginOptions(plugin);
        if (options) {
          const { targets: _targets, ...dev } = options.dev ?? {};
          plugins.push(createPlugin({ ...options, dev: { ...dev, target } }));
        } else plugins.push(plugin);
      }
    };
    await collect(source.plugins);
    if (closed) return;
    const ws = source.server?.ws;
    child = await createServer({
      ...source,
      configFile: false,
      root: config.root,
      cacheDir: config.cacheDir + "-muon-" + target,
      plugins,
      server: {
        ...source.server,
        port: port > 65535 ? 5174 : port,
        open: false,
        ...(ws && ws.port
          ? {
              ws: {
                ...ws,
                port: ws.port + 1,
                ...(ws.clientPort ? { clientPort: ws.clientPort + 1 } : {}),
              },
            }
          : {}),
      },
    });
    if (!closed) {
      await child.listen();
      config.logger.info(
        "muon " + target + " Vite: " + child.resolvedUrls?.local[0],
      );
    }
  };
  httpServer?.once("listening", async () => {
    if (closed) return;
    try {
      pending = start();
      await pending;
    } catch (error) {
      if (!closed)
        config.logger.error("muon " + target + " Vite: " + String(error));
      await child?.close();
    }
  });
  return async () => {
    closed = true;
    if (pending) await Promise.allSettled([pending]);
    await child?.close();
  };
};
