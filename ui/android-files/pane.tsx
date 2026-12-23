// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { useState, type ReactNode } from "react";
import Button from "@mui/material/Button";
import type { FileEntry, FileSide } from "../android/file-protocol.ts";
import { Icon } from "./icons.tsx";

/**
 * Joins one entry to an absolute path within a pane.
 * @param dir Parent directory.
 * @param name Single child name.
 * @returns Display path, also used by the file host.
 */
export const join = (dir: string, name: string) =>
  (dir === "/" ? "" : dir) + "/" + name;
const parent = (path: string) => path.slice(0, path.lastIndexOf("/")) || "/";

/**
 * Formats file lengths and transfer counters.
 * @param bytes Total bytes.
 * @returns Human-readable length.
 */
export const size = (bytes: number) => {
  const unit = Math.min(
    Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)),
    4,
  );
  return (
    (bytes / 1024 ** unit).toFixed(unit ? 1 : 0) +
    " " +
    ["B", "KiB", "MiB", "GiB", "TiB"][unit]
  );
};
const modified = new Intl.DateTimeFormat(undefined, {
  dateStyle: "short",
  timeStyle: "short",
});

/** Selected entries from a single directory, including expanded directories. */
export interface Selection {
  /** Parent of every selected item. */
  path: string;
  /** Selected basenames in selection order. */
  names: string[];
}

/** One side of the transfer window. */
export interface Directory {
  /** Currently displayed folder. */
  path: string;
  /** Directory contents, keyed by expanded path. */
  tree: Record<string, FileEntry[]>;
  /** Current selection. */
  selected: Selection;
}

interface PaneProps {
  side: FileSide;
  data: Directory;
  busy: boolean;
  dropTarget: boolean;
  navigate: (path: string) => Promise<void>;
  expand: (path: string) => Promise<void>;
  select: (selection: Selection) => void;
  preview: (path: string) => Promise<void>;
  edit: (action: "mkdir" | "rename" | "remove") => void;
  drag: (selection: Selection | undefined) => void;
  drop: () => Promise<void>;
}

const columns = { name: "Name", size: "Size", modified: "Modified" };
type Column = keyof typeof columns;

/**
 * Displays an expandable file list with keyboard and mouse selection.
 * @param props Directory contents and callbacks bound to this pane.
 * @returns One local or Android file pane.
 */
export const Pane = ({
  side,
  data,
  busy,
  dropTarget,
  navigate,
  expand,
  select,
  preview,
  edit,
  drag,
  drop,
}: PaneProps) => {
  const { path, tree, selected } = data;
  const label = side === "local" ? "This computer" : "Android storage";
  const [sort, setSort] = useState<{ column: Column; ascending: boolean }>({
    column: "name",
    ascending: true,
  });
  const order = (a: FileEntry, b: FileEntry) => {
    const names = a.name.localeCompare(b.name, undefined, { numeric: true });
    const key = sort.column;
    const byKey = key === "name" ? names : a[key] - b[key] || names;
    return (
      Number(b.kind === "directory") - Number(a.kind === "directory") ||
      (sort.ascending ? byKey : -byKey)
    );
  };
  const count = selected.names.length;
  const only =
    count === 1
      ? tree[selected.path]?.find((entry) => entry.name === selected.names[0])
      : undefined;
  const rows = (dir: string, depth: number): ReactNode => {
    const entries = [...(tree[dir] ?? [])].sort(order);
    const names = selected.path === dir ? selected.names : [];
    return entries.map((entry, index) => {
      const { name, kind } = entry;
      const full = join(dir, name);
      const opened = !!tree[full];
      const marked = names.includes(name);
      const choose = (toggle: boolean, range: boolean) => {
        const anchor = entries.findIndex((item) => item.name === names[0]);
        const span = entries
          .slice(Math.min(anchor, index), Math.max(anchor, index) + 1)
          .map((item) => item.name);
        select({
          path: dir,
          names:
            range && anchor >= 0
              ? index >= anchor
                ? span
                : span.reverse()
              : toggle
                ? marked
                  ? names.filter((n) => n !== name)
                  : [...names, name]
                : [name],
        });
      };
      const open = async () => {
        if (kind === "directory") await navigate(full);
        else if (kind === "file") await preview(full);
      };
      const toggleTitle = (opened ? "Collapse " : "Expand ") + name;
      return (
        <div key={full}>
          <div
            className={"row entry" + (marked ? " selected" : "")}
            tabIndex={0}
            draggable={!busy && kind !== "other"}
            onClick={(e) => choose(e.ctrlKey || e.metaKey, e.shiftKey)}
            onDoubleClick={open}
            onKeyDown={async (e) => {
              if (e.key === "Enter") await open();
              if (e.key === " ") {
                e.preventDefault();
                choose(true, e.shiftKey);
              }
              if (e.key === "Escape") select({ path: dir, names: [] });
              if ((e.ctrlKey || e.metaKey) && e.key === "a") {
                e.preventDefault();
                select({ path: dir, names: entries.map((item) => item.name) });
              }
            }}
            onDragStart={(e) => {
              const selection = marked
                ? selected
                : { path: dir, names: [name] };
              select(selection);
              drag(selection);
              e.dataTransfer.effectAllowed = "copy";
              e.dataTransfer.setData("application/x-muon-files", side);
            }}
            onDragEnd={() => drag(undefined)}
          >
            <span
              className={"name " + kind}
              style={{ paddingInlineStart: depth * 14 }}
              title={name}
            >
              <input
                type="checkbox"
                aria-label={"Select " + name}
                checked={marked}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                onChange={() => choose(true, false)}
              />
              {kind === "directory" ? (
                <button
                  className="toggle"
                  aria-label={toggleTitle}
                  aria-expanded={opened}
                  onClick={async (e) => {
                    e.stopPropagation();
                    await expand(full);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                >
                  <Icon name={opened ? "collapse" : "expand"} />
                </button>
              ) : (
                <i />
              )}
              <Icon name={kind} />
              <span>{name}</span>
            </span>
            <span title={String(entry.size) + " bytes"}>
              {kind === "file" && size(entry.size)}
            </span>
            <span title={new Date(entry.modified).toLocaleString()}>
              {modified.format(entry.modified)}
            </span>
          </div>
          {opened &&
            (tree[full]!.length ? (
              rows(full, depth + 1)
            ) : (
              <div className="no-children">Empty folder</div>
            ))}
        </div>
      );
    });
  };
  const entries = tree[path] ?? [];
  return (
    <section
      aria-label={label}
      className={dropTarget ? "drop" : ""}
      onDragOver={(e) => {
        if (dropTarget) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={async (e) => {
        e.preventDefault();
        if (dropTarget) await drop();
      }}
    >
      <div className="toolbar">
        <Icon name={side === "local" ? "desktop" : "phone"} />
        <h2>{label}</h2>
        <Button
          title="New folder"
          aria-label="New folder"
          disabled={busy}
          onClick={() => edit("mkdir")}
        >
          <Icon name="add" />
        </Button>
        <Button
          title="Refresh"
          aria-label="Refresh"
          disabled={busy}
          onClick={async () => await navigate(path)}
        >
          <Icon name="refresh" />
        </Button>
      </div>
      <div className="location">
        <Button
          title="Up one level"
          aria-label="Up one level"
          disabled={busy || path === "/"}
          onClick={async () => await navigate(parent(path))}
        >
          <Icon name="up" />
        </Button>
        <input
          key={path}
          aria-label="Path"
          defaultValue={path}
          disabled={busy}
          spellCheck={false}
          onKeyDown={async (e) => {
            if (e.key === "Enter") {
              const next = e.currentTarget.value.replace(/\/+$/u, "") || "/";
              e.currentTarget.value = path;
              await navigate(next);
            }
            if (e.key === "Escape") e.currentTarget.value = path;
          }}
        />
      </div>
      <div className="grid" key={path} inert={busy}>
        <div className="row heading">
          {(Object.keys(columns) as Column[]).map((key) => (
            <button
              key={key}
              onClick={() =>
                setSort({
                  column: key,
                  ascending: sort.column !== key || !sort.ascending,
                })
              }
            >
              {columns[key]}
              {sort.column === key && (
                <span className={sort.ascending ? "ascending" : ""}>
                  <Icon name="sort" />
                </span>
              )}
            </button>
          ))}
        </div>
        {rows(path, 0)}
        {tree[path] && !entries.length && (
          <p className="empty">This folder is empty</p>
        )}
      </div>
      <footer>
        <span>
          {count
            ? count + " selected"
            : entries.length + (entries.length === 1 ? " item" : " items")}
        </span>
        <Button
          title="Preview text"
          aria-label="Preview"
          disabled={busy || only?.kind !== "file"}
          onClick={async () => await preview(join(selected.path, only!.name))}
        >
          <Icon name="preview" />
          Preview
        </Button>
        <Button
          title="Rename"
          disabled={busy || !only}
          onClick={() => edit("rename")}
        >
          <Icon name="edit" />
          Rename
        </Button>
        <Button
          title="Delete"
          disabled={busy || !count}
          onClick={() => edit("remove")}
        >
          <Icon name="remove" />
          Delete
        </Button>
      </footer>
    </section>
  );
};
