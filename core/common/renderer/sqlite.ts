// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
import { createMuonSqlite } from "../../../sdk/src/sqlite.ts";

/** @param call Host-authenticated page transport. @returns The page's SQLite API. */
export const createMuonPageSqlite = (
  call: (json: string) => Promise<unknown>,
) => {
  const prefix = Math.random().toString(36) + "-";
  let counter = 0;
  const aborted = (s: { readonly aborted: boolean }) =>
    (s as AbortSignal).reason ??
    new DOMException("SQLite operation aborted", "AbortError");
  return createMuonSqlite(
    async (operation, parameters, signal) => {
      const id = prefix + ++counter;
      const interrupt = async () => {
        await call(JSON.stringify({ operation: "cancel", id }));
      };
      const cancel = () => {
        void Promise.allSettled([interrupt()]);
      };
      signal?.addEventListener("abort", cancel, { once: true });
      try {
        const reply = JSON.parse(
          String(await call(JSON.stringify({ operation, parameters, id }))),
        );
        if (reply.code === "cancelled" && signal) throw aborted(signal);
        if (reply.code)
          throw Object.assign(new Error("SQLite: " + reply.code), {
            code: reply.code,
          });
        return reply.value;
      } finally {
        signal?.removeEventListener("abort", cancel);
      }
    },
    undefined,
    aborted,
  );
};
