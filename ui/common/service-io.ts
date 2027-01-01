// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep, win32 } from "node:path";
import type { MuonServiceInputObserver } from "./service-inputs.ts";

/** Normalized per-service grants and the contents of explicitly packaged files. */
export interface MuonServiceIoPolicy {
  /** Allow posting and cancelling this service's local notifications. */
  readonly notifications?: { readonly post: boolean };
  /** Application databases explicitly granted to this service. */
  readonly sqlite?: Readonly<Record<string, "read" | "read-write">>;
  /** Permission to bind a loopback listener. */ readonly server?: {
    readonly listen: boolean;
  };
  /** Exact origins and single-label HTTPS subdomain patterns. */ readonly http?: {
    readonly origins: readonly string[];
    /** Allow a native confirmation for additional individual HTTPS origins. */
    readonly userApprovedOrigins?: {
      readonly enabled: boolean;
      readonly httpsOnly: true;
    };
  };
  /** File areas available through the portable SDK. */
  readonly fs?: {
    /** Private directory access. */ readonly data?: "read" | "read-write";
    /** Immutable binary assets indexed by logical name, encoded as Base64. */ readonly assets?: Readonly<
      Record<string, string>
    >;
    /** Additional host directories and their access level. */ readonly directories?: Readonly<
      Record<
        string,
        { readonly path: string; readonly access: "read" | "read-write" }
      >
    >;
  };
}

const object = (
  input: unknown,
  label: string,
  keys: string[] | undefined,
): Record<string, unknown> => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error(label + " must be an object");
  if (keys && Object.keys(input).some((key) => !keys.includes(key)))
    throw new Error(label + " contains an unknown grant");
  return input as Record<string, unknown>;
};
const access = (value: unknown, label: string) => {
  if (value !== "read" && value !== "read-write")
    throw new Error(label + " requires read or read-write");
  return value;
};
/** @param input Application SQLite declaration. @returns Logical database names and independent page permissions for packaging. */
export const resolveSqliteDatabases = (input: unknown) => {
  const names = new Set<string>();
  const pageGrants: Record<string, "read" | "read-write"> = Object.create(null);
  if (input === undefined) return { names, pageGrants };
  const databases = object(
    object(input, "sqlite", ["databases"]).databases,
    "sqlite.databases",
    undefined,
  );
  const normalized = new Set<string>();
  for (const [name, definition] of Object.entries(databases)) {
    if (
      !/^[a-zA-Z0-9_-]{1,64}$/u.test(name) ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/iu.test(name) ||
      normalized.has(name.toLowerCase())
    )
      throw new Error("Invalid or duplicate sqlite database name: " + name);
    names.add(name);
    normalized.add(name.toLowerCase());
    const label = "sqlite.databases." + name;
    const { pageAccess } = object(definition, label, ["pageAccess"]);
    if (pageAccess !== undefined)
      pageGrants[name] = access(pageAccess, label + ".pageAccess");
  }
  return { names, pageGrants };
};

const safeName = (name: string) =>
  /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/u.test(name) &&
  !/[ .]$/u.test(name) &&
  !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(name);

/** @param input Service I/O declaration. @param directory Service project root.
 * @param observe Development input observer. @param label Configuration key for diagnostics.
 * @param databases Registered logical names in this application.
 * @returns Validated host grants without source-project paths for bundled assets. */
export const resolveServiceIo = async (
  input: unknown,
  directory: string,
  observe: MuonServiceInputObserver | undefined,
  label: string,
  databases: ReadonlySet<string> = new Set(),
): Promise<MuonServiceIoPolicy | undefined> => {
  if (input === undefined) return undefined;
  const io = object(input, label, [
    "fs",
    "http",
    "server",
    "sqlite",
    "notifications",
  ]);
  let notifications: MuonServiceIoPolicy["notifications"];
  if (io.notifications !== undefined) {
    const grant = object(io.notifications, label + ".notifications", ["post"]);
    if (typeof grant.post !== "boolean")
      throw new Error(label + ".notifications.post must be boolean");
    notifications = { post: grant.post };
  }
  const sqlite: Record<string, "read" | "read-write"> = Object.create(null);
  if (io.sqlite !== undefined) {
    for (const [name, mode] of Object.entries(
      object(io.sqlite, label + ".sqlite", undefined),
    )) {
      if (!databases.has(name))
        throw new Error(label + ".sqlite: unknown database " + name);
      sqlite[name] = access(mode, label + ".sqlite." + name);
    }
  }
  let http: MuonServiceIoPolicy["http"];
  if (io.http !== undefined) {
    const { origins = [], userApprovedOrigins } = object(
      io.http,
      label + ".http",
      ["origins", "userApprovedOrigins"],
    );
    let approvals: { enabled: boolean; httpsOnly: true } | undefined;
    if (userApprovedOrigins !== undefined) {
      const grant = object(
        userApprovedOrigins,
        label + ".http.userApprovedOrigins",
        ["enabled", "httpsOnly"],
      );
      if (
        typeof grant.enabled !== "boolean" ||
        (grant.httpsOnly !== undefined && grant.httpsOnly !== true)
      )
        throw new Error(
          label + ": only individual HTTPS approvals are supported",
        );
      approvals = { enabled: grant.enabled, httpsOnly: true };
    }
    if (!Array.isArray(origins) || origins.length > 128)
      throw new Error(label + ".http.origins must list at most 128 origins");
    const normalized = origins.map((value) => {
      if (
        typeof value !== "string" ||
        !/^https?:\/\/(?:\*\.)?[^/?#@*\\\s]+\/?$/iu.test(value)
      )
        throw new Error(label + ": invalid HTTP origin");
      const pattern = value.includes("*");
      const url = new URL(value.replace("://*.", "://"));
      if (url.hostname.includes("*") || url.port === "0")
        throw new Error(label + ": invalid HTTP origin");
      if (!pattern) return url.origin;
      const labels = url.hostname.split(".");
      if (
        url.protocol !== "https:" ||
        labels.length < 2 ||
        url.hostname.length > 251 ||
        /^\d+$/u.test(labels.at(-1)!) ||
        !labels.every((part) =>
          /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(part),
        )
      )
        throw new Error(label + ": invalid HTTPS subdomain pattern");
      return "https://*." + url.host;
    });
    http = {
      origins: [...new Set(normalized)],
      ...(approvals ? { userApprovedOrigins: approvals } : {}),
    };
  }
  let server: MuonServiceIoPolicy["server"];
  if (io.server !== undefined) {
    const grant = object(io.server, label + ".server", ["listen"]);
    if (typeof grant.listen !== "boolean")
      throw new Error(label + ".server.listen must be boolean");
    server = { listen: grant.listen };
  }
  const grants = {
    ...(notifications ? { notifications } : {}),
    ...(io.sqlite !== undefined ? { sqlite } : {}),
    ...(http ? { http } : {}),
    ...(server ? { server } : {}),
  };
  if (io.fs === undefined) return grants;
  const fs = object(io.fs, label + ".fs", ["data", "assets", "directories"]);
  const directories: Record<
    string,
    { path: string; access: "read" | "read-write" }
  > = Object.create(null);
  for (const [area, grant] of Object.entries(
    object(fs.directories ?? {}, label + ".fs.directories", undefined),
  )) {
    const value = object(grant, label + "." + area, ["path", "access"]);
    if (
      !safeName(area) ||
      ["data", "assets"].includes(area) ||
      typeof value.path !== "string" ||
      value.path.includes("\0") ||
      !(isAbsolute(value.path) || win32.isAbsolute(value.path))
    )
      throw new Error(label + ": invalid additional directory " + area);
    directories[area] = {
      path: value.path,
      access: access(value.access, label),
    };
  }
  const assets: Record<string, string> = Object.create(null);
  const root = await realpath(directory);
  for (const [name, source] of Object.entries(
    object(fs.assets ?? {}, label + ".fs.assets", undefined),
  )) {
    if (
      !name.split("/").every(safeName) ||
      typeof source !== "string" ||
      !source ||
      isAbsolute(source) ||
      win32.isAbsolute(source)
    )
      throw new Error(label + ": invalid service asset " + name);
    const filename = resolve(root, source);
    const inside = (file: string) => {
      const path = relative(root, file);
      if (
        !path ||
        path === ".." ||
        path.startsWith(".." + sep) ||
        isAbsolute(path)
      )
        throw new Error(label + ": asset escapes project: " + name);
    };
    inside(filename);
    observe?.({ path: filename, kind: "file" });
    const actual = await realpath(filename);
    inside(actual);
    if (actual !== filename) observe?.({ path: actual, kind: "file" });
    const bytes = await readFile(actual);
    if (bytes.length > 1024 * 1024)
      throw new Error(label + ": asset exceeds 1 MiB: " + name);
    assets[name] = bytes.toString("base64");
  }
  return {
    ...grants,
    fs: {
      ...(fs.data === undefined ? {} : { data: access(fs.data, label) }),
      ...(fs.assets === undefined ? {} : { assets }),
      ...(fs.directories === undefined ? {} : { directories }),
    },
  };
};
