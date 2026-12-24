// muon - WebKit transport for the shared WebView RPC client.
import {
  createMuonWebViewRpcClient,
  decodeMuonWebViewRpcBinaryFrame,
  encodeMuonWebViewRpcBinaryFrame,
  type MuonWebViewRpcMessageHandler,
} from "../../android/renderer/webview-rpc.ts";

interface Call {
  type: string;
  callId: number;
  arguments: unknown[];
  functionPath: string;
}

const encode = (payload: ArrayBuffer) => {
  const bytes = new Uint8Array(payload);
  let text = "";
  for (let i = 0; i < bytes.length; i += 16384)
    text += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(text);
};

/** Combine synchronously emitted MRPC frames into one WebKit message. */
export const createIosClient = (send: (message: Call) => Promise<unknown>) => {
  let receive: MuonWebViewRpcMessageHandler | undefined;
  const calls = new Map<number, Map<number, string>>();
  return createMuonWebViewRpcClient({
    setMessageHandler: (handler) => {
      receive = handler;
      if (!handler) calls.clear();
    },
    send: (message) => {
      if (typeof message !== "string") {
        const frame = decodeMuonWebViewRpcBinaryFrame(message);
        if (!frame || frame.kind !== "argument")
          throw new Error("Invalid WebKit RPC frame");
        calls.get(frame.callId)?.set(frame.attachment, encode(frame.payload));
        return;
      }
      const call: Call = JSON.parse(message);
      const { callId } = call;
      if (call.type !== "call") {
        calls.delete(callId);
        return;
      }
      const frames = new Map<number, string>();
      calls.set(callId, frames);
      queueMicrotask(async () => {
        if (!calls.has(callId)) return;
        const reply = { type: "result", version: 1, callId };
        try {
          call.arguments = call.arguments.map((value) => {
            if (
              value &&
              typeof value === "object" &&
              "type" in value &&
              value.type === "binary" &&
              "attachment" in value
            ) {
              const bytes = frames.get(Number(value.attachment));
              if (bytes === undefined)
                throw new Error("Missing RPC attachment");
              return { bytes };
            }
            return value;
          });
          const value = await send(call);
          if (!calls.has(callId)) return;
          if (
            value &&
            typeof value === "object" &&
            "bytes" in value &&
            typeof value.bytes === "string"
          ) {
            const payload = Uint8Array.from(atob(value.bytes), (ch) =>
              ch.charCodeAt(0),
            ).buffer;
            receive?.(
              encodeMuonWebViewRpcBinaryFrame({
                kind: "result",
                callId,
                attachment: 0,
                payload,
              }),
            );
          } else
            receive?.(
              JSON.stringify({
                ...reply,
                success: true,
                value: value === null ? undefined : value,
              }),
            );
        } catch (error) {
          receive?.(
            JSON.stringify({ ...reply, success: false, error: String(error) }),
          );
        } finally {
          calls.delete(callId);
        }
      });
    },
  });
};
