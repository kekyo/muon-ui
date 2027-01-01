// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { execFile } from "node:child_process";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createConnection } from "@playwright/mcp";
import { createLogger, createServer, type ViteDevServer } from "vite";
import { expect, it } from "vitest";
import muon from "../common/vite.ts";

const reactProject = process.env.MUON_ANDROID_REACT_PROJECT;
const execute = promisify(execFile);

it.skipIf(!reactProject)(
  "retains React state and calls a validate-only API in the installed WebView",
  async () => {
    const serial = process.env.ANDROID_SERIAL;
    if (!serial)
      throw new Error("Set ANDROID_SERIAL for the Android development test.");
    const fixture = resolve(reactProject!);
    const react = (
      await import(
        createRequire(join(fixture, "package.json")).resolve(
          "@vitejs/plugin-react",
        )
      )
    ).default;
    const root = await mkdtemp(join(tmpdir(), "muon-fast-refresh-"));
    const app = "dev.muon.e2e.refresh.dev";
    const adb = async (...args: string[]) =>
      (
        await execute(join(process.env.ANDROID_HOME!, "platform-tools/adb"), [
          "-s",
          serial,
          ...args,
        ])
      ).stdout.trim();
    let server: ViteDevServer | undefined;
    let port: string | undefined;
    const logger = createLogger("warn");
    const events: string[] = [];
    logger.info = (message) => {
      events.push(message);
    };
    try {
      await symlink(join(fixture, "node_modules"), join(root, "node_modules"));
      await writeFile(
        join(root, "package.json"),
        JSON.stringify({ name: "refresh", type: "module" }),
      );
      await writeFile(
        join(root, "muon.json"),
        JSON.stringify({
          plugin: {
            mode: "validate",
            plugins: [
              {
                name: "internal",
                imports: [
                  {
                    sources: ["App.tsx"],
                    allow: ["muon.environments.getRuntimeInfo"],
                  },
                ],
              },
            ],
          },
        }),
      );
      await writeFile(
        join(root, "index.html"),
        '<div id="root"></div><script type="module" src="/main.tsx"></script>',
      );
      await writeFile(
        join(root, "main.tsx"),
        `import {createRoot} from "react-dom/client";
import App from "./App";
createRoot(document.getElementById("root")).render(<App/>);`,
      );
      const component = (heading: string) => `import {useState} from "react";
import {getRuntimeInfo} from "muon:environments";
export default function App(){
  const [n,increment]=useState(0);
  const [backend,setBackend]=useState("");
  return <><h1>${heading}</h1><button onClick={async()=>{setBackend((await getRuntimeInfo()).backend);increment(v=>v+1)}}>{backend} Count is {n}</button></>;
}`;
      await writeFile(
        join(root, "App.tsx"),
        component("Get started with muon"),
      );
      server = await createServer({
        root,
        configFile: false,
        appType: "mpa",
        cacheDir: join(root, ".vite"),
        customLogger: logger,
        plugins: [
          react(),
          muon({
            dev: { target: "android", android: { applicationId: app } },
            build: { packageDirectory: resolve("dist") },
          }),
        ],
      });
      await server.listen();
      await expect
        .poll(() => events.join("\n"), { timeout: 180000 })
        .toContain("launched " + app);
      await expect
        .poll(async () => await adb("shell", "pidof", app), { timeout: 30000 })
        .toMatch(/^\d+$/u);
      const pid = await adb("shell", "pidof", app);
      await expect
        .poll(async () => await adb("shell", "cat", "/proc/net/unix"), {
          timeout: 30000,
        })
        .toContain("webview_devtools_remote_" + pid);
      port = await adb(
        "forward",
        "tcp:0",
        "localabstract:webview_devtools_remote_" + pid,
      );
      const client = new Client({ name: "muon-fast-refresh", version: "1" });
      const mcp = await createConnection({
        browser: { cdpEndpoint: "http://127.0.0.1:" + port },
        outputDir: root,
      });
      const [ct, st] = InMemoryTransport.createLinkedPair();
      const call = async (name: string, args: Record<string, unknown>) => {
        const result = await client.callTool({ name, arguments: args });
        if (result.isError) throw new Error(JSON.stringify(result.content));
        return JSON.stringify(result.content);
      };
      try {
        await mcp.connect(st);
        await client.connect(ct);
        const screen = async () =>
          await call("browser_evaluate", {
            function:
              '() => [document.querySelector("h1")?.textContent, document.querySelector("button")?.innerText, typeof window.muon]',
          });
        await expect
          .poll(screen, { timeout: 30000 })
          .toContain("Get started with muon");
        for (let i = 1; i <= 5; i++) {
          await call("browser_click", { target: "button" });
          await expect.poll(screen).toContain("android-webview Count is " + i);
        }
        await writeFile(join(root, "App.tsx"), component("Fast Refresh works"));
        await expect
          .poll(screen, { timeout: 15000 })
          .toContain("Fast Refresh works");
        expect(await screen()).toContain("android-webview Count is 5");
        expect(await screen()).toContain("undefined");
        expect(events.join("\n")).toContain("HMR connected");
        await expect.poll(() => events.join("\n")).toContain("HMR updated");
        await call("browser_evaluate", {
          function: `() => {
            console.debug("Android development debug");
            console.log("Android development console test");
            console.warn("Android development warning");
            console.error("Android development error");
          }`,
        });
        await expect
          .poll(() => events.join("\n"), { timeout: 5000 })
          .toMatch(/E MuonConsole\s*: Android development error/u);
        expect(events.join("\n")).toMatch(
          /D MuonConsole\s*: Android development debug \(.+:\d+\)/u,
        );
        expect(events.join("\n")).toMatch(
          /I MuonConsole\s*: Android development console test/u,
        );
        expect(events.join("\n")).toMatch(
          /W MuonConsole\s*: Android development warning/u,
        );
        expect(
          events.filter((line) =>
            line.includes("Android development console test"),
          ),
        ).toHaveLength(1);
        await call("browser_evaluate", {
          function: '() => { location.href="/missing-page.html"; }',
        });
        await expect
          .poll(() => events.join("\n"), { timeout: 5000 })
          .toContain("WebView HTTP 404");
      } finally {
        await client.close();
        await mcp.close();
      }
    } finally {
      if (port) await adb("forward", "--remove", "tcp:" + port);
      await server?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
  240000,
);
