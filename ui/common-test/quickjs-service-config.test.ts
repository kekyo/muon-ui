// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { ServiceRuntime } from "muon-plugin-sdk/services";
import { compileMuonQuickJsService } from "../common/service-build.ts";
import { resolveMuonServices } from "../common/service-config.ts";
import { stageMuonDesktopServices } from "../cef/services.ts";

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "muon-quickjs-config-"));
  await symlink(
    fileURLToPath(new URL("../../node_modules", import.meta.url)),
    join(root, "node_modules"),
    "dir",
  );
  await writeFile(
    join(root, "service.ts"),
    `
    import { defineService, defineServiceInterface } from 'muon-plugin-sdk/services';
    export default defineService({
      interface: defineServiceInterface({schemaVersion:1,methods:{
        echo:{parameters:['string'],returns:'string',errors:[]}
      },events:{}}),
      start: context => ({methods:{echo: (_call, text: string) => context.id + ':' + text},stop:async()=>{}})
    });
  `,
  );
});
afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

it("builds a portable TS service and stages executable source for both desktop architectures", async () => {
  const services = await resolveMuonServices(
    { worker: { runtime: "quickjs", entry: "service.ts", autostart: true } },
    root,
    ["linux-amd64", "windows-amd64"],
  );
  const definition = services[0]!;
  expect(definition.runtime).toBe("quickjs");
  if (definition.runtime !== "quickjs")
    throw new Error("Missing QuickJS service");
  for (const target of ["linux-amd64", "windows-amd64"] as const) {
    const output = join(root, target);
    await stageMuonDesktopServices(services, target, output);
    const registry = JSON.parse(
      await readFile(join(output, "muon-services.json"), "utf8"),
    );
    expect(registry.services.worker).toMatchObject({
      runtime: "quickjs",
      autostart: true,
      config: {},
    });
    const source = await readFile(
      join(output, registry.services.worker.script),
      "utf8",
    );
    const context: Record<string, unknown> = {
      __muonServiceCallback: async () => ({
        status: "error",
        code: "callback-failed",
        message: "unused",
      }),
      __muonServiceEmit: () => {},
    };
    runInNewContext(source, context);
    const runtime = context.__muonServiceRuntime as ServiceRuntime;
    await runtime.start({
      id: "worker",
      generation: "1",
      config: {},
      startReason: "acquire",
      dataDirectory: "/private",
    });
    expect(await runtime.invoke("1", "echo", ["日本語😀\0value"])).toEqual({
      status: "ok",
      value: "worker:日本語😀\0value",
    });
    await runtime.stop({ reason: "reference-released" });
  }
});

it("compiles only opted-in services for the build host and can disable all compilation", async () => {
  const project = join(root, "mixed-project");
  await mkdir(project);
  await writeFile(join(project, "package.json"), "{}");
  await writeFile(
    join(project, "service.ts"),
    await readFile(join(root, "service.ts")),
  );
  const service = { runtime: "quickjs", entry: "service.ts" };
  const settings = {
    ordinary: service,
    plain: { ...service, bytecode: false, project: "mixed-project" },
    worker: { ...service, bytecode: true },
    project: { ...service, bytecode: true, project: "mixed-project" },
  };
  const options = {
    root,
    environment: process.env,
    packageDirectory: resolve("dist"),
  };
  const target = "windows-i686";
  const output = join(root, "mixed");
  const scripts = join(output, "services/quickjs");
  const disabled = {
    ...options,
    packageDirectory: join(root, "absent"),
    quickjsBytecode: false,
  };
  const plain = await resolveMuonServices(settings, root, [target], disabled);
  await stageMuonDesktopServices(plain, target, output);
  expect(await readdir(scripts)).toEqual([
    "ordinary.mjs",
    "plain.mjs",
    "project.mjs",
    "worker.mjs",
  ]);
  const mixed = await resolveMuonServices(settings, root, [target], options);
  await stageMuonDesktopServices(mixed, target, output);
  expect(await readdir(scripts)).toEqual([
    "ordinary.mjs",
    "plain.mjs",
    "project.qbc",
    "worker.qbc",
  ]);
  const registry = JSON.parse(
    await readFile(join(output, "muon-services.json"), "utf8"),
  );
  for (const name of ["worker", "project"]) {
    const script = registry.services[name].script;
    expect(script).toBe("./services/quickjs/" + name + ".qbc");
    expect(
      (await readFile(join(output, script))).subarray(0, 11).toString(),
    ).toBe("muon-qbc-1:");
  }
  await stageMuonDesktopServices(plain, target, output);
  expect(await readdir(scripts)).toEqual([
    "ordinary.mjs",
    "plain.mjs",
    "project.mjs",
    "worker.mjs",
  ]);
  const unavailable = {
    ...options,
    packageDirectory: disabled.packageDirectory,
  };
  await expect(
    resolveMuonServices(settings, root, [target], unavailable),
  ).rejects.toThrow(/services\.worker:.*muon-quickjs-compiler/);
});

it("reports compiler diagnostics and checks the binary size independently of the JS limit", async () => {
  const options = {
    root,
    environment: process.env,
    packageDirectory: resolve("dist"),
  };
  const compile = async (source: string) =>
    await compileMuonQuickJsService("worker", source, [], options);
  await expect(compile('import "muon:absent";')).rejects.toThrow(
    /muon:absent.*not allowed/,
  );
  await expect(compile("\nexport const = 123;")).rejects.toThrow(
    /worker\.mjs:2/,
  );
  // A single wide character makes QuickJS serialize this whole string as UTF-16.
  const large = 'export default "' + "a".repeat(4 * 1024 * 1024) + 'あ";';
  expect(Buffer.byteLength(large)).toBeLessThan(8 * 1024 * 1024);
  await expect(compile(large)).rejects.toThrow(
    "QuickJS bytecode exceeds 8 MiB",
  );
});

it.each([
  { runtime: "quickjs", bytecode: "false" },
  { runtime: "node", bytecode: false },
  { runtime: "native", bytecode: true },
])("rejects invalid bytecode settings for $runtime", async (worker) => {
  await expect(
    resolveMuonServices({ worker }, root, ["linux-amd64"]),
  ).rejects.toThrow("services.worker.bytecode");
});

it("rejects Node builtins instead of producing a browser placeholder", async () => {
  await writeFile(
    join(root, "node-service.ts"),
    `import { readFile } from 'node:fs/promises'; export default readFile;`,
  );
  await expect(
    resolveMuonServices(
      { worker: { runtime: "quickjs", entry: "node-service.ts" } },
      root,
      ["linux-amd64"],
    ),
  ).rejects.toThrow(/QuickJS.*node:fs\/promises/);
});

it("bundles an npm dependency from the selected project and observes its build inputs", async () => {
  const project = join(root, "worker");
  const dependency = join(project, "node_modules/greeting");
  await mkdir(join(project, "src"), { recursive: true });
  await mkdir(dependency, { recursive: true });
  await writeFile(
    join(project, "package.json"),
    '{"dependencies":{"greeting":"1.0.0"}}',
  );
  await writeFile(
    join(dependency, "package.json"),
    '{"type":"module","exports":"./index.js"}',
  );
  await writeFile(
    join(dependency, "index.js"),
    'export const greet = value => "npm " + value;',
  );
  await writeFile(
    join(project, "src/service.ts"),
    'import { greet } from "greeting";\n' +
      (await readFile(join(root, "service.ts"), "utf8")).replace(
        "context.id + ':' + text",
        "greet(text)",
      ),
  );
  const observed = new Set<string>();
  const config = {
    worker: { runtime: "quickjs", project: "worker", entry: "src/service.ts" },
  };
  const [definition] = await resolveMuonServices(
    config,
    root,
    ["linux-amd64"],
    {
      root,
      environment: process.env,
      onInput: (input) => observed.add(input.path),
    },
  );
  if (definition?.runtime !== "quickjs")
    throw new Error("Missing QuickJS service");
  const context: Record<string, unknown> = {
    __muonServiceCallback: async () => {
      throw new Error("Unexpected callback");
    },
    __muonServiceEmit: () => {},
  };
  if (typeof definition.bundle !== "string")
    throw new Error("Expected JS by default");
  runInNewContext(definition.bundle, context);
  const service = context.__muonServiceRuntime as ServiceRuntime;
  await service.start({
    id: "worker",
    generation: "1",
    config: {},
    startReason: "acquire",
    dataDirectory: "/private",
  });
  expect(await service.invoke("1", "echo", ["test"])).toEqual({
    status: "ok",
    value: "npm test",
  });
  await service.stop({ reason: "reference-released" });
  for (const path of [
    join(project, "package.json"),
    join(project, "package-lock.json"),
    join(dependency, "package.json"),
    join(dependency, "index.js"),
  ])
    expect(observed, path).toContain(path);

  for (const [source, reason] of [
    ['import "node:fs";', "node:fs"],
    ['import "./native.node";', "native.node"],
  ] as const) {
    await writeFile(
      join(dependency, "index.js"),
      source + 'export const greet = () => "";',
    );
    await expect(
      resolveMuonServices(config, root, ["linux-amd64"]),
    ).rejects.toThrow(
      new RegExp("services\\.worker[\\s\\S]*QuickJS[\\s\\S]*" + reason),
    );
  }
});

it("requires a package manifest when an explicit QuickJS project is selected", async () => {
  await expect(
    resolveMuonServices(
      {
        worker: { runtime: "quickjs", project: ".", entry: "service.ts" },
      },
      root,
      ["linux-amd64"],
    ),
  ).rejects.toThrow(/services\.worker.*package\.json/);
});

it("rejects source bundles beyond the shared host size limit during the build", async () => {
  await writeFile(
    join(root, "large-service.ts"),
    `globalThis.payload = '${"x".repeat(8 * 1024 * 1024)}'; export default {};`,
  );
  let message = "";
  try {
    await resolveMuonServices(
      { worker: { runtime: "quickjs", entry: "large-service.ts" } },
      root,
      ["linux-amd64"],
    );
  } catch (error) {
    message = String(error);
  }
  expect(message).toMatch(/8 MiB/);
});

it.each([
  { runtime: "quickjs", entry: "service.ts", artifact: "native.json" },
  { runtime: "quickjs" },
  { runtime: "native", entry: "service.ts", artifact: "native.json" },
])("rejects ambiguous or missing runtime inputs %j", async (definition) => {
  await expect(
    resolveMuonServices({ worker: definition }, root, ["linux-amd64"]),
  ).rejects.toThrow(/services.worker/);
});

it("packages declared binary assets by logical name and observes changes to their source", async () => {
  const asset = join(root, "initial.bin");
  await writeFile(asset, new Uint8Array([0, 255]));
  const inputs: string[] = [];
  const declaration = {
    runtime: "quickjs",
    entry: "service.ts",
    io: {
      fs: {
        data: "read-write",
        assets: { "defaults/value": "initial.bin" },
      },
    },
  };
  const services = await resolveMuonServices(
    { files: declaration },
    root,
    ["linux-amd64"],
    {
      root,
      environment: process.env,
      onInput: (input) => {
        inputs.push(input.path);
      },
    },
  );
  const output = join(root, "asset-output");
  await stageMuonDesktopServices(services, "linux-amd64", output);
  const registry = JSON.parse(
    await readFile(join(output, "muon-services.json"), "utf8"),
  );
  expect(registry.services.files.io.fs).toMatchObject({
    data: "read-write",
    assets: { "defaults/value": "AP8=" },
  });
  expect(inputs).toContain(asset);
  await expect(
    resolveMuonServices(
      {
        files: {
          ...declaration,
          io: { fs: { assets: { initial: "../outside" } } },
        },
      },
      root,
      ["linux-amd64"],
    ),
  ).rejects.toThrow(/outside|escapes/iu);
});

it("requires an explicit boolean service notification grant", async () => {
  const { resolveServiceIo } = await import("../common/service-io.ts");
  const policy = { notifications: { post: true } };
  expect(await resolveServiceIo(policy, ".", undefined, "worker")).toEqual(
    policy,
  );
  await expect(
    resolveServiceIo(
      { notifications: { post: "yes" } },
      ".",
      undefined,
      "worker",
    ),
  ).rejects.toThrow();
});

it("allows a service to request only explicit HTTPS approvals without fixed grants", async () => {
  const { resolveServiceIo } = await import("../common/service-io.ts");
  const userApprovedOrigins = { enabled: true, httpsOnly: true };
  expect(
    await resolveServiceIo(
      { http: { userApprovedOrigins } },
      ".",
      undefined,
      "service",
    ),
  ).toEqual({ http: { origins: [], userApprovedOrigins } });
  await expect(
    resolveServiceIo(
      { http: { userApprovedOrigins: { enabled: true, httpsOnly: false } } },
      ".",
      undefined,
      "service",
    ),
  ).rejects.toThrow();
});

it("accepts exact origins and a single HTTPS subdomain wildcard", async () => {
  const { resolveServiceIo } = await import("../common/service-io.ts");
  await expect(
    resolveServiceIo(
      {
        http: {
          origins: [
            "https://Example.org:443",
            "http://127.0.0.1:5241",
            "https://*.Example.org:443/",
          ],
        },
      },
      ".",
      undefined,
      "service",
    ),
  ).resolves.toEqual({
    http: {
      origins: [
        "https://example.org",
        "http://127.0.0.1:5241",
        "https://*.example.org",
      ],
    },
  });
  for (const url of [
    "http://*.example.org",
    "https://*.example.org/a",
    "https://*.*.example.org",
    "https://api*.example.org",
    "https://*.127.0.0.1",
    "https://*.example..org",
    "https://%2a.example.org",
    "file:///root",
    "https://example.org/private",
    "https://user@example.org",
    "http://a/?b",
  ]) {
    await expect(
      resolveServiceIo({ http: { origins: [url] } }, ".", undefined, "service"),
    ).rejects.toThrow();
  }
});
