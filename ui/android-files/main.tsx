// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import Button from "@mui/material/Button";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import type {
  AppAction,
  AppState,
  FileEntry,
  FileProgress,
  FileSide,
  FileWindowInfo,
} from "../android/file-protocol.ts";
import { connect } from "./client.ts";
import { Icon } from "./icons.tsx";
import { join, Pane, size, type Directory, type Selection } from "./pane.tsx";
import { FilePrompt, type Prompt } from "./prompt.tsx";
import "./style.css";

type Channel = ReturnType<typeof connect>;
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const blank: Directory = {
  path: "/",
  tree: {},
  selected: { path: "/", names: [] },
};
const opposite = (side: FileSide) => (side === "local" ? "android" : "local");
const list = async (channel: Channel, side: FileSide, path: string) =>
  await channel.request<FileEntry[]>({ action: "list", side, path });

const App = () => {
  const [info, setInfo] = useState<FileWindowInfo>();
  const ios = info?.platform === "ios";
  const label = {
    local: "This computer",
    android: ios ? "Simulator Documents" : "Android storage",
  };
  const [state, setState] = useState<AppState>("disconnected");
  const [error, setError] = useState("");
  const [dirs, setDirs] = useState({ local: blank, android: blank });
  const [client, setClient] = useState<Channel>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<FileProgress>();
  const [prompt, setPrompt] = useState<Prompt>();
  const [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState<{
    side: FileSide;
    selection: Selection;
  }>();
  const read = async (channel: Channel, side: FileSide, path: string) => {
    const entries = await list(channel, side, path);
    setDirs((current) => ({
      ...current,
      [side]: {
        path,
        tree: { [path]: entries },
        selected: { path, names: [] },
      },
    }));
  };

  useEffect(() => {
    const channel = connect(setProgress, () =>
      setError("File server disconnected. Reopen Files."),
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
          (data.platform === "ios" ? "Simulator" : "Android") +
          " Files · " +
          data.applicationId +
          " · " +
          data.serial;
        setInfo(data);
        await poll();
        await Promise.all([
          read(channel, "local", data.root),
          read(channel, "android", "/"),
        ]);
      } catch (e) {
        setError(message(e));
      } finally {
        setClient(channel);
      }
    };
    void initialize();
    return () => {
      active = false;
      clearTimeout(timer);
      channel.close();
    };
  }, []);

  const run = async (perform: (channel: Channel) => Promise<void>) => {
    if (!client || busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await perform(client);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const transfer = async (from: FileSide, selection: Selection) => {
    setDragging(undefined);
    const to = opposite(from);
    const destination = dirs[to].path;
    const { path: source, names } = selection;
    if (!names.length) return;
    const copy = async (overwrite: boolean) =>
      await run(async (channel) => {
        setProgress({ name: "Preparing transfer…", bytes: 0, total: 0 });
        try {
          await channel.request({
            action: "transfer",
            transfer: { from, source, destination, names, overwrite },
          });
          setNotice(
            (from === "local" ? "Uploaded " : "Downloaded ") +
              names.length +
              (names.length === 1 ? " item" : " items") +
              " to " +
              destination,
          );
        } finally {
          setProgress(undefined);
          await read(channel, to, destination);
        }
      });
    const existing = new Set(
      dirs[to].tree[destination]?.map((entry) => entry.name),
    );
    const duplicates = names.filter((name) => existing.has(name));
    if (!duplicates.length) return await copy(false);
    setPrompt({
      title: "Replace existing files?",
      text: duplicates.map((name) => join(destination, name)).join("\n"),
      detail:
        label[to] +
        ". Folders will be merged and matching files inside them will be replaced. This cannot be undone.",
      action: "Replace",
      accept: async () => await copy(true),
    });
  };
  const control = async (action: Exclude<AppAction, "status">) => {
    const perform = async () =>
      await run(async (channel) => {
        setState(await channel.request<AppState>({ action }));
        await read(channel, "android", dirs.android.path);
      });
    if (action === "start") return await perform();
    const verb = action === "stop" ? "Stop" : "Restart";
    setPrompt({
      title: verb + " application?",
      text: info!.applicationId + "\n" + info!.model + " · " + info!.serial,
      detail:
        "This will force-stop the app and its background services. Unsaved changes may be lost.",
      action: verb,
      accept: perform,
    });
  };
  const pane = (side: FileSide) => {
    const data = dirs[side];
    const { path, selected, tree } = data;
    const update = (changes: Partial<Directory>) =>
      setDirs((current) => ({
        ...current,
        [side]: { ...current[side], ...changes },
      }));
    return (
      <Pane
        label={label[side]}
        side={side}
        data={data}
        busy={busy || !client}
        dropTarget={dragging?.side === opposite(side)}
        navigate={async (next) =>
          await run(async (channel) => await read(channel, side, next))
        }
        select={(selection) => update({ selected: selection })}
        expand={async (dir) =>
          await run(async (channel) => {
            const next = { ...tree };
            if (next[dir]) {
              for (const key of Object.keys(next))
                if (key === dir || key.startsWith(dir + "/")) delete next[key];
            } else next[dir] = await list(channel, side, dir);
            update({
              tree: next,
              selected: next[selected.path] ? selected : { path, names: [] },
            });
          })
        }
        drag={(selection) =>
          setDragging(selection ? { side, selection } : undefined)
        }
        drop={async () => {
          if (dragging) await transfer(dragging.side, dragging.selection);
        }}
        preview={async (file) =>
          await run(async (channel) => {
            const text = await channel.request<string>({
              action: "preview",
              side,
              path: file,
            });
            setPrompt({
              title: "Text preview",
              detail: label[side] + " · " + file + " · UTF-8, up to 64 KiB",
              text,
            });
          })
        }
        edit={(action) => {
          const targets = selected.names.map((name) =>
            join(selected.path, name),
          );
          if (action === "remove") {
            setPrompt({
              title: "Delete selected items?",
              detail:
                label[side] +
                ". Files and all contents of selected folders will be permanently deleted.",
              text: targets.join("\n"),
              action: "Delete",
              accept: async () =>
                await run(async (channel) => {
                  try {
                    for (const file of targets)
                      await channel.request({ action, side, path: file });
                  } finally {
                    await read(channel, side, path);
                  }
                }),
            });
          } else {
            const creating = action === "mkdir";
            const target = creating ? path : targets[0]!;
            setPrompt({
              title: creating ? "New folder" : "Rename item",
              detail: label[side],
              text: target,
              initial: creating ? "" : selected.names[0]!,
              action: creating ? "Create" : "Rename",
              accept: async (name) =>
                await run(async (channel) => {
                  await channel.request({ action, side, path: target, name });
                  await read(channel, side, path);
                }),
            });
          }
        }}
      />
    );
  };
  const arrow = (side: FileSide) => {
    const upload = side === "local";
    const action = upload ? "Upload" : "Download";
    const { selected } = dirs[side];
    return (
      <Button
        title={action + " to " + label[opposite(side)]}
        aria-label={action}
        disabled={busy || !selected.names.length || state === "disconnected"}
        onClick={async () => await transfer(side, selected)}
      >
        <Icon name={upload ? "upload" : "download"} />
      </Button>
    );
  };
  const running = state === "running";
  return (
    <>
      <header>
        <div className="logo">
          <Icon name="transfer" />
        </div>
        <div className="identity">
          <h1>{ios ? "Simulator" : "Android"} Files</h1>
          <span title={info?.applicationId}>{info?.applicationId}</span>
        </div>
        <div className="identity device">
          <strong>{info?.model}</strong>
          <span>{info?.serial}</span>
        </div>
        <div className={"status " + state}>{state}</div>
        <div className="controls">
          {ios ? (
            <span>Use Simulator to manage the app process.</span>
          ) : (
            <>
              <Button
                disabled={busy || !client || state === "disconnected"}
                onClick={async () => await control(running ? "stop" : "start")}
              >
                <Icon name={running ? "stop" : "start"} />
                {running ? "Stop" : "Start"}
              </Button>
              <Button
                disabled={busy || !running}
                onClick={async () => await control("restart")}
              >
                <Icon name="restart" />
                Restart
              </Button>
            </>
          )}
        </div>
      </header>
      {error && (
        <aside role="alert">
          {error}
          <Button onClick={() => setError("")}>Dismiss</Button>
        </aside>
      )}
      <main>
        {pane("local")}
        <nav>
          {arrow("local")}
          {arrow("android")}
        </nav>
        {pane("android")}
      </main>
      <div className="activity" role="status">
        {progress ? (
          <>
            <span title={progress.name}>{progress.name}</span>
            <progress
              max={progress.total || 1}
              value={progress.total ? progress.bytes : undefined}
            />
            {size(progress.bytes)} / {size(progress.total)}
            <Button
              onClick={async () => {
                try {
                  await client?.request({ action: "cancel" });
                } catch (e) {
                  setError(message(e));
                }
              }}
            >
              Cancel
            </Button>
          </>
        ) : (
          <span>
            {notice ||
              (busy
                ? "Working…"
                : "Select items and use the arrows, or drag between panes. Double-click a file for a text preview.")}
          </span>
        )}
      </div>
      {prompt && (
        <FilePrompt prompt={prompt} close={() => setPrompt(undefined)} />
      )}
    </>
  );
};

const theme = createTheme({
  cssVariables: true,
  colorSchemes: {
    light: true,
    dark: {
      palette: {
        background: { paper: "#182533" },
        success: { main: "#5ce3bf" },
        error: { main: "#ffb6aa" },
      },
    },
  },
});
createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={theme} storageManager={null}>
    <App />
  </ThemeProvider>,
);
