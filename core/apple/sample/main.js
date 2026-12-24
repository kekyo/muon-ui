// Exercise the packaged bridge both in Vite and offline.
import { revision } from "./revision.js";
const output = document.querySelector("output");
const run = async (version) => {
  if (version === 1) await (await import("./navigation.js")).checkNavigation();
  const fs = globalThis.muon.fs;
  if (import.meta.env.VITE_MUON_PLUGINS === "true") {
    const { counter, echo } = globalThis.muon;
    if ((await echo.echo(await counter.increment(41))) !== 42)
      throw Error("Plugin result mismatch");
    for (const id of ["worker", "source", "compiled"]) {
      const handle = await globalThis.muon.services.acquire(id);
      try {
        if ((await handle.echo("日本語")) !== "日本語")
          throw Error("Service mismatch " + id);
      } finally {
        await handle.release();
      }
    }
  }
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
  output.value = "passed " + version;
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
