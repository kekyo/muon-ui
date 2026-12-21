// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import Button from "@mui/material/Button";
import type {
  AppState,
  FileEntry,
  FileSide,
  FileWindowInfo,
} from "../android/file-protocol.ts";
import { connect } from "./client.ts";
import { Icon } from "./icons.tsx";
import "./style.css";

const join = (dir: string, name: string) =>
  (dir === "/" ? "" : dir) + "/" + name;
const parent = (path: string) => path.slice(0, path.lastIndexOf("/")) || "/";
const size = (bytes: number) => {
  const unit = Math.min(
    Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)),
    4,
  );
  return (
    (bytes / 1024 ** unit).toFixed(unit ? 1 : 0) +
    " " +
    ["B", "KB", "MB", "GB", "TB"][unit]
  );
};
const modified = new Intl.DateTimeFormat(undefined, {
  dateStyle: "short",
  timeStyle: "short",
});
const order = (a: FileEntry, b: FileEntry) =>
  Number(b.kind === "directory") - Number(a.kind === "directory") ||
  a.name.localeCompare(b.name, undefined, { numeric: true });
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
const blank = { path: "/", entries: [] as FileEntry[] };

const Pane = ({
  side,
  data,
  navigate,
}: {
  side: FileSide;
  data: typeof blank;
  navigate: (path: string) => Promise<void>;
}) => {
  const { path, entries } = data;
  const label = side === "local" ? "This computer" : "Android storage";
  return (
    <section aria-label={label}>
      <div className="toolbar">
        <Icon name={side === "local" ? "desktop" : "phone"} />
        <h2>{label}</h2>
        <Button
          title="Refresh"
          aria-label="Refresh"
          onClick={async () => await navigate(path)}
        >
          <Icon name="refresh" />
        </Button>
      </div>
      <div className="location">
        <Button
          title="Up one level"
          aria-label="Up one level"
          disabled={path === "/"}
          onClick={async () => await navigate(parent(path))}
        >
          <Icon name="up" />
        </Button>
        <input
          key={path}
          aria-label="Path"
          defaultValue={path}
          onKeyDown={async (event) => {
            if (event.key === "Enter")
              await navigate(event.currentTarget.value);
            if (event.key === "Escape") event.currentTarget.value = path;
          }}
        />
      </div>
      <div className="grid">
        <div className="row heading">
          <span>Name</span>
          <span>Size</span>
          <span>Modified</span>
        </div>
        {[...entries].sort(order).map((entry) => (
          <div
            className="row entry"
            key={entry.name}
            onDoubleClick={async () => {
              if (entry.kind === "directory")
                await navigate(join(path, entry.name));
            }}
          >
            <span className={"name " + entry.kind} title={entry.name}>
              <Icon name={entry.kind} />
              <span>{entry.name}</span>
            </span>
            <span>{entry.kind === "file" && size(entry.size)}</span>
            <span>{modified.format(entry.modified)}</span>
          </div>
        ))}
        {entries.length === 0 && <p className="empty">This folder is empty</p>}
      </div>
      <footer>{entries.length} items</footer>
    </section>
  );
};

const App = () => {
  const [info, setInfo] = useState<FileWindowInfo>();
  const [state, setState] = useState<AppState>("disconnected");
  const [error, setError] = useState("");
  const [dirs, setDirs] = useState({ local: blank, android: blank });
  const [client, setClient] = useState<ReturnType<typeof connect>>();
  const read = async (
    channel: ReturnType<typeof connect>,
    side: FileSide,
    path: string,
  ) => {
    const entries = await channel.request<FileEntry[]>({
      action: "list",
      side,
      path,
    });
    setDirs((current) => ({ ...current, [side]: { path, entries } }));
  };
  useEffect(() => {
    const channel = connect(
      () => {},
      () => setError("File server disconnected. Reopen Android Files."),
    );
    let timer: number | undefined;
    let active = true;
    const poll = async () => {
      try {
        setState(await channel.request<AppState>({ action: "status" }));
      } catch (e) {
        setError(message(e));
        return;
      }
      if (active) timer = window.setTimeout(poll, 2500);
    };
    const initialize = async () => {
      try {
        const data = await channel.request<FileWindowInfo>({ action: "info" });
        document.title =
          "Android Files · " + data.applicationId + " · " + data.serial;
        setInfo(data);
        setClient(channel);
        await poll();
        await Promise.all([
          read(channel, "local", data.root),
          read(channel, "android", "/"),
        ]);
      } catch (e) {
        setError(message(e));
      }
    };
    void initialize();
    return () => {
      active = false;
      clearTimeout(timer);
      channel.close();
    };
  }, []);
  const pane = (side: FileSide) => (
    <Pane
      side={side}
      data={dirs[side]}
      navigate={async (path) => {
        if (!client) return;
        setError("");
        try {
          await read(client, side, path);
        } catch (e) {
          setError(message(e));
        }
      }}
    />
  );
  return (
    <>
      <header>
        <div className="logo">
          <Icon name="transfer" />
        </div>
        <div className="identity">
          <h1>Android Files</h1>
          <span>{info?.applicationId}</span>
        </div>
        <div className="identity device">
          <strong>{info?.model}</strong>
          <span>{info?.serial}</span>
        </div>
        <div className={"status " + state}>{state}</div>
      </header>
      {error && (
        <aside role="alert">
          {error}
          <Button onClick={() => setError("")}>Dismiss</Button>
        </aside>
      )}
      <main>
        {pane("local")}
        {pane("android")}
      </main>
    </>
  );
};

createRoot(document.getElementById("root")!).render(<App />);
