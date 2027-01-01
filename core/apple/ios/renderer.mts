// muon - Injected only into the application's main frame.
import { installMuonWebViewCapabilityBridge } from "../../android/renderer/webview-rpc.ts";
import { createMuonServicesApi } from "../../common/renderer/services.ts";
import { createMuonPageSqlite } from "../../common/renderer/sqlite.ts";
import { createIosClient } from "./transport.mts";

declare const webkit: {
  messageHandlers: {
    muon: { postMessage: (request: unknown) => Promise<unknown> };
  };
};
declare const __muonSimple: boolean;
declare const __muonFunctions: string[];
const client = createIosClient((message) =>
  webkit.messageHandlers.muon.postMessage(message),
);
const remove = installMuonWebViewCapabilityBridge(client);
if (__muonSimple) {
  const methods = ["readTextFile", "writeTextFile", "readFile", "writeFile"];
  const fs = Object.fromEntries(
    methods.map((name) => [
      name,
      (...args: unknown[]) => client.call("", "muon.fs." + name, args),
    ]),
  );
  const environments = {
    getRuntimeInfo: async () =>
      JSON.parse(
        String(await client.call("", "muon.environments.getRuntimeInfo", [])),
      ),
  };
  const services = createMuonServicesApi((name, json) =>
    client.call("", "muon.services." + name, [json]),
  );
  const sqlite = createMuonPageSqlite((json) =>
    client.call("", "muon.sqlite.open", [json]),
  );
  Object.defineProperty(globalThis, "muon", {
    value: { fs, environments, services, sqlite },
  });
  for (const path of __muonFunctions) {
    const parts = path.split(".");
    const name = parts.pop()!;
    let scope = globalThis as unknown as Record<string, unknown>;
    for (const part of parts) {
      if (["constructor", "prototype", "__proto__"].includes(part))
        throw Error("Invalid plugin path");
      if (!Object.prototype.hasOwnProperty.call(scope, part))
        scope[part] = Object.create(null);
      else if (scope === globalThis && part !== "muon")
        throw Error("Reserved global: " + part);
      scope = scope[part] as Record<string, unknown>;
    }
    if (name in scope) throw Error("Duplicate plugin function: " + path);
    Object.defineProperty(scope, name, {
      value: (...args: unknown[]) => client.call("", path, args),
    });
  }
}
addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    remove();
    client.dispose();
  }
});
