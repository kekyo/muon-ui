// Exercise the packaged bridge both in Vite and offline.
import { revision } from "./revision.js";
import { checkSqlite } from "./sqlite.js";
const output = document.querySelector("output");
let beforeBackground;
let lastRevision;
const run = async (version) => {
  // Vite can report the same edit twice. Record the revision before the
  // first await so concurrent checks cannot overwrite each other's note.
  if (version === lastRevision) return;
  lastRevision = version;
  output.dataset.step = "navigation";
  if (version === 1) await (await import("./navigation.js")).checkNavigation();
  const fs = globalThis.muon.fs;
  const reopened = await checkSqlite(output);
  if (import.meta.env.VITE_MUON_CHECK_RESUME === "true") {
    output.dataset.step = "sqlite.resume";
    if (version === 1) {
      // Keep a live handle in this document across an iOS background transition.
      beforeBackground = await globalThis.muon.sqlite.open("notes", {
        readOnly: true,
      });
    } else {
      try {
        await beforeBackground.get("SELECT 1");
        throw Error("A backgrounded page retained its SQLite connection");
      } catch (error) {
        if (error.code !== "not-found") throw error;
      }
      beforeBackground = undefined;
    }
  }
  if (import.meta.env.VITE_MUON_PLUGINS === "true") {
    const { counter, echo } = globalThis.muon;
    output.dataset.step = "counter.increment";
    const count = await counter.increment(41);
    output.dataset.step = "echo.echo";
    if ((await echo.echo(count)) !== 42)
      throw Error("Plugin result mismatch");
    for (const id of ["worker", "source", "compiled"]) {
      output.dataset.step = id + ".acquire";
      const handle = await globalThis.muon.services.acquire(id);
      try {
        output.dataset.step = id + ".echo";
        if ((await handle.echo("日本語")) !== "日本語")
          throw Error("Service mismatch " + id);
      } finally {
        output.dataset.step = id + ".release";
        await handle.release();
      }
    }
  }
  output.dataset.step = "files";
  if (import.meta.env.VITE_MUON_FILES === "true" && version === 2) {
    const fromMac = await fs.readTextFile("transfer.txt", "utf8");
    await fs.writeTextFile("returned.txt", fromMac + " → Files", "utf8");
  }
  const text = "Muon 日本語 " + version;
  await fs.writeTextFile("sample.txt", text, "utf8");
  if ((await fs.readTextFile("sample.txt", "utf8")) !== text)
    throw Error("Text mismatch");
  const bytes = new Uint8Array([0, 127, 128, 255]);
  await fs.writeFile("sample.bin", bytes.buffer);
  if (String(new Uint8Array(await fs.readFile("sample.bin"))) !== String(bytes))
    throw Error("Binary mismatch");
  const info = globalThis.muon.environments?.getRuntimeInfo;
  if (typeof info === "function") {
    let denied = false;
    try {
      await info();
    } catch (error) {
      denied = /denied|permission|not allowed/i.test(String(error));
    }
    if (!denied) throw Error("Unexpected environment access");
  }
  output.dataset.step = "complete";
  output.value = "passed " + version + (reopened ? " reopened" : "");
  await fs.writeTextFile("result.txt", output.value, "utf8");
};
const showError = async (error) => {
  output.value = String(error);
  console.error(error);
  await globalThis.muon?.fs?.writeTextFile("error.txt", String(error), "utf8");
};
run(revision).catch(showError);
if (import.meta.hot)
  import.meta.hot.accept("./revision.js", (m) =>
    run(m.revision).catch(showError),
  );
