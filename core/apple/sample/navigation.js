// Load this module as a separate Vite chunk to exercise the local URL handler.
export const checkNavigation = async () => {
  const initial = location.href;
  location.hash = "detail";
  if (location.hash !== "#detail") throw Error("Navigation failed");
  history.replaceState(null, "", initial);
  if (location.href !== initial) throw Error("Failed to restore location");

  // A child frame must not be able to submit even an allowed command.
  if (!globalThis.webkit?.messageHandlers?.muon) return;
  const frame = document.createElement("iframe");
  document.body.append(frame);
  try {
    const channel = frame.contentWindow.webkit?.messageHandlers?.muon;
    if (!channel) return;
    try {
      await channel.postMessage({
        version: 1,
        type: "call",
        callId: 701,
        functionPath: "muon.fs.writeTextFile",
        arguments: ["frame.txt", "forbidden", "utf8"],
      });
    } catch (error) {
      if (String(error).includes("access denied")) return;
      throw error;
    }
    throw Error("Accepted request from a child frame");
  } finally {
    frame.remove();
  }
};
