// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

/** One side of the Android file browser. */
export type FileSide = "local" | "android";

/** One immediate child of a directory. */
export interface FileEntry {
  /** Single component without a path prefix. */
  name: string;
  /** Links and special files are visible but cannot be followed. */
  kind: "directory" | "file" | "other";
  /** File length in bytes. */
  size: number;
  /** Last modification in Unix milliseconds. */
  modified: number;
}

/** Copy selected children to the opposite pane. */
export interface TransferRequest {
  /** Source side. */
  from: FileSide;
  /** Directory containing the selection. */
  source: string;
  /** Directory in the opposite pane. */
  destination: string;
  /** Selected child names. */
  names: string[];
  /** Whether the user approved replacing existing files. */
  overwrite: boolean;
}

/** Progress for the whole selection, including nested files. */
export interface FileProgress {
  /** Current file name. */
  name: string;
  /** Total bytes transferred so far. */
  bytes: number;
  /** Combined file size in bytes. */
  total: number;
}

/** Identity fixed by the host for the lifetime of one window. */
export interface FileWindowInfo {
  /** The Android transport is the default. */
  platform?: "ios";
  /** Initial PC directory. */
  root: string;
  /** Connected device model. */
  model: string;
  /** ADB transport identifier. */
  serial: string;
  /** Application whose data is visible. */
  applicationId: string;
}

/** Operations available on the selected Android application. */
export type AppAction = "status" | "start" | "stop" | "restart";

/** Process state reported to the file window. */
export type AppState = "stopped" | "running" | "available" | "disconnected";

/** Requests never contain a device identifier or a shell command. */
export type FileRequest =
  | { action: "info" | "cancel" | AppAction }
  | { action: "list" | "preview" | "remove"; side: FileSide; path: string }
  | { action: "mkdir" | "rename"; side: FileSide; path: string; name: string }
  | { action: "transfer"; transfer: TransferRequest };
