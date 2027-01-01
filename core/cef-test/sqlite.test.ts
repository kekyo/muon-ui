// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as reservePort } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createConnection } from "@playwright/mcp";
import { expect, it } from "vitest";
import { createMuonCapabilityModuleResolver } from "../../ui/common/capability.ts";

it.each(["simple", "validate"] as const)(
  "streams and reopens a page-owned SQLite database in %s mode",
  async (mode) => {
    const runtime = resolve(
      process.env.MUON_TEST_LINUX_RUNTIME ??
        "../cef/.run/test-linux-amd64-debug",
    );
    const directory = await mkdtemp(join(tmpdir(), "muon-sqlite-"));
    const resolver = createMuonCapabilityModuleResolver(directory, {
      backend: "cef",
      functionPaths: ["muon.sqlite.open"],
      imports: [{ sources: ["main.ts"], allow: ["muon.sqlite.*"] }],
    });
    const moduleId = resolver.resolveId(
      "muon:sqlite",
      join(directory, "main.ts"),
    )!.id;
    const moduleSource = resolver.load(moduleId)!;
    const pageEvents = new EventEmitter();

    const pageServer = createServer((incoming, response) => {
      if (incoming.url === "/sqlite.mjs") {
        response.setHeader("Content-Type", "text/javascript");
        response.end(moduleSource);
        return;
      }
      if (incoming.url === "/ready") {
        response.end("ready");
        pageEvents.emit("ready");
        return;
      }
      response.setHeader("Content-Type", "text/html");
      response.end(
        `<!doctype html><title>Muon SQLite driver</title><h1>SQLite driver</h1><script type=module>
      try { window.sqliteApi = ${mode === "simple" ? "window.muon.sqlite" : "await import('/sqlite.mjs')"}; }
      catch (error) { window.setupError = String(error); }
      await fetch('/ready');</script>`,
      );
    });
    pageServer.listen(0, "127.0.0.1");
    await once(pageServer, "listening");
    const pageAddress = pageServer.address();
    if (!pageAddress || typeof pageAddress === "string")
      throw new Error("Missing page port");
    const origin = `http://127.0.0.1:${pageAddress.port}`;
    const reservation = reservePort();
    reservation.listen(0, "127.0.0.1");
    await once(reservation, "listening");
    const address = reservation.address();
    if (!address || typeof address === "string")
      throw new Error("Missing CDP port");
    reservation.close();
    await once(reservation, "close");
    const config = join(directory, "muon.json");
    await writeFile(
      config,
      JSON.stringify({
        browser: { startPage: origin, profilePath: join(directory, "profile") },
        network: {
          allow: [`${origin}/**`],
          localAccess: {
            loopbackOrigins: [
              { scheme: "http", domain: "127.0.0.1", port: pageAddress.port },
            ],
          },
        },
        sqlite: {
          databases: { notes: { pageAccess: "read-write" }, private: {} },
        },
        plugin: {
          ...(mode === "simple" ? { mode } : resolver.getRuntimePluginConfig()),
          path: join(directory, "plugins"),
          pages: [`${origin}/**`],
          plugins: [{ name: "internal", allow: ["muon.sqlite.open"] }],
        },
        cdp: { enable: true, port: address.port },
      }),
    );
    try {
      for (const restarted of [false, true]) {
        const pageReady = once(pageEvents, "ready", {
          signal: AbortSignal.timeout(120000),
        });
        const child = spawn(
          join(runtime, "muon-core"),
          ["-c", config, "--ozone-platform=x11", "--disable-gpu"],
          { cwd: runtime, stdio: ["ignore", "pipe", "pipe"] },
        );
        let diagnostics = "";
        const exited = once(child, "close");
        const ready = new Promise<void>((resolveReady, reject) => {
          child.once("error", reject);
          child.once("close", () =>
            reject(new Error(`Muon exited\n${diagnostics}`)),
          );
          child.stdout.on("data", (data: Buffer) => {
            diagnostics += data.toString();
          });
          child.stderr.on("data", (data: Buffer) => {
            diagnostics += data.toString();
            if (diagnostics.includes("DevTools listening on")) resolveReady();
          });
        });
        const client = new Client({ name: "muon-sqlite-test", version: "1" });
        const mcp = await createConnection({
          browser: { cdpEndpoint: `http://127.0.0.1:${address.port}` },
          outputDir: join(directory, "mcp"),
        });
        const [a, b] = InMemoryTransport.createLinkedPair();
        const evaluate = async (source: string): Promise<string> => {
          const result = await client.callTool({
            name: "browser_evaluate",
            arguments: { function: source },
          });
          const text = (
            result.content as Array<{ type: string; text?: string }>
          )
            .map((entry) => entry.text ?? "")
            .join("\n");
          if (result.isError) throw new Error(`${text}\n${diagnostics}`);
          return text;
        };
        try {
          await ready;
          await pageReady;
          await mcp.connect(b);
          await client.connect(a);
          const tabs = await client.callTool({
            name: "browser_tabs",
            arguments: { action: "list" },
          });
          const tabText = (tabs.content as Array<{ text?: string }>)
            .map((entry) => entry.text ?? "")
            .join("\n");
          const tab = tabText.match(/- (\d+):[^\n]*Muon SQLite driver/);
          expect(tab, tabText).not.toBeNull();
          if (tab)
            await client.callTool({
              name: "browser_tabs",
              arguments: { action: "select", index: Number(tab[1]) },
            });
          if (restarted) {
            expect(
              await evaluate(`async () => {
          const db = await sqliteApi.open("notes",{readOnly:true});
          try {return (await db.get("SELECT title FROM notes")).title;}
          finally {await db.release();}
        }`),
            ).toContain("こんにちは");
            continue;
          }
          expect(
            await evaluate(`async () => {
        const api = window.sqliteApi;
        if (!api) throw Error(window.setupError ?? 'No SQLite API');
        const db = await api.open("notes");
        let denied;
        try { await api.open("private"); } catch (error) { denied = error.code; }
        if (denied !== "permission-denied") throw Error("access: " + denied);
        await db.execute("CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, title TEXT, data BLOB)");
        await db.execute("INSERT INTO notes(title,data) VALUES(?,?)", ["こんにちは",new Uint8Array([0,255])]);
        const row = await db.get("SELECT * FROM notes");
        if (row.id !== 1n || row.data[1] !== 255) throw Error("value mapping");
        const signal = new AbortController();
        const sql = "WITH RECURSIVE c(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM c WHERE i < 1000000) SELECT i FROM c";
        const it = db.query(sql, [], {signal:signal.signal});
        await it.next();
        signal.abort("stopped");
        try { await it.next(); throw Error("not aborted"); } catch(e) { if(e !== "stopped") throw e; }
        for await (const item of db.query(sql)) {
          try { await db.execute("DELETE FROM notes"); throw Error("cursor not locked"); }
          catch(e) { if(e.code !== "cursor-active") throw e; }
          break;
        }
        const manual = db.query(sql);
        await manual.next();
        await manual.release();
        if (!(await manual.next()).done) throw Error("cursor still open");
        const rows = await db.all("SELECT title FROM notes");
        window.abandoned = db.query(sql);
        await abandoned.next();
        return rows[0].title;
      }`),
          ).toContain("こんにちは");
          const loaded = once(pageEvents, "ready", {
            signal: AbortSignal.timeout(30000),
          });
          await client.callTool({
            name: "browser_navigate",
            arguments: { url: origin + "/again" },
          });
          await loaded;
          expect(
            await evaluate(`async () => {
        const db = await sqliteApi.open("notes",{readOnly:true,create:false});
        const row = await db.get("SELECT title FROM notes");
        await db[Symbol.asyncDispose]();
        await db.release();
        try { await db.get("SELECT 1"); throw Error("connection still open"); }
        catch(e) { if(e.code !== "not-found") throw e; }
        return row.title;
      }`),
          ).toContain("こんにちは");
        } catch (error) {
          throw new Error(`${String(error)}\nMuon stderr:\n${diagnostics}`, {
            cause: error,
          });
        } finally {
          child.kill("SIGTERM");
          await exited;
          await client.close();
          await mcp.close();
        }
      }
    } finally {
      pageServer.closeAllConnections();
      await new Promise<void>((resolveClose, reject) =>
        pageServer.close((error) => (error ? reject(error) : resolveClose())),
      );
      await rm(directory, { recursive: true, force: true });
    }
  },
);
