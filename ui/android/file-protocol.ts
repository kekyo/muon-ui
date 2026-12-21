// muon - Multi-platform GUI application framework that uses CEF as its backend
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
