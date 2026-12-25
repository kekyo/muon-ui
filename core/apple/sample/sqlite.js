// Exercise both the standalone runtime and the installed SDK service artifacts.
export const checkSqlite = async (output) => {
  const { sqlite, services } = globalThis.muon;
  output.dataset.step = "sqlite.open";
  const db = await sqlite.open("notes", { busyTimeoutMs: 2000 });
  try {
    try {
      await sqlite.open("private");
      throw Error("Missing page grant accepted");
    } catch (error) {
      if (error.code !== "permission-denied") throw error;
    }
    await db.execute(
      "CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, payload BLOB NOT NULL)",
    );
    const read = async () =>
      (await db.get("SELECT payload FROM notes WHERE id=1"))?.payload;
    // The first and second offline launches share a unique installation marker.
    const marker = import.meta.env.VITE_MUON_DB_RUN ?? "local";
    const reopened =
      !import.meta.env.DEV &&
      (await db.get("SELECT payload FROM notes WHERE id=2"))?.payload ===
        marker;
    if (reopened && String(await read()) !== "0,255,42")
      throw Error("Committed note lost after restart");
    await db.transaction([
      { sql: "INSERT OR REPLACE INTO notes VALUES(2,?)", params: [marker] },
      {
        sql: "INSERT OR REPLACE INTO notes VALUES(1,?)",
        params: [new Uint8Array([0, 255, 42])],
      },
    ]);
    const sequence =
      "WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<?) ";
    output.dataset.step = "sqlite.abort";
    const controller = new AbortController();
    const pending = db.get(sequence + "SELECT sum(n) FROM seq", [100000000], {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 20);
    try {
      await pending;
      throw Error("Query was not interrupted");
    } catch (error) {
      if (error.name !== "AbortError") throw error;
    }
    if (String(await read()) !== "0,255,42")
      throw Error("Connection lost after abort");
    if (import.meta.env.VITE_MUON_PLUGINS === "true") {
      for (const id of ["source", "compiled", "notes"]) {
        output.dataset.step = "sqlite." + id;
        const writer = await services.acquire(id);
        try {
          const value = new Uint8Array([1, 0, id.length]);
          await db.execute("UPDATE notes SET payload=? WHERE id=1", [value]);
          if (String(await writer.call("get", [])) !== String(value))
            throw Error(id + " failed to read the page note");
          // A second connection must be able to commit while a page cursor
          // retains its original WAL snapshot, even across a batch boundary.
          const rows = db.query(
            sequence + "SELECT n,payload FROM notes,seq WHERE id=1",
            [200],
          );
          try {
            await rows.next();
            await writer.call("set", [new Uint8Array([0, 255, 42])]);
            for (let i = 2; i <= 65; i++) {
              const { value: row } = await rows.next();
              if (row.n !== BigInt(i) || String(row.payload) !== String(value))
                throw Error(id + " inconsistent cursor");
            }
          } finally {
            await rows.release();
          }
          if (String(await read()) !== "0,255,42")
            throw Error(id + " failed to commit the note");
        } finally {
          await writer.release();
        }
      }
    }
    return reopened;
  } finally {
    await db.release();
  }
};
