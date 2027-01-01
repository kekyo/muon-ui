// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import type { FileProgress, FileRequest } from "../android/file-protocol.ts";

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

/**
 * Binds this page to the one loopback endpoint in the launch URL.
 * @param progress Updates for the current transfer.
 * @param disconnected Reports the end of the window session.
 * @returns A request channel and its teardown hook.
 */
export const connect = (
  progress: (event: FileProgress) => void,
  disconnected: () => void,
) => {
  const url = window.location.hash.slice(1);
  if (!/^ws:\/\/127\.0\.0\.1:\d+\/files\/[a-f\d-]+$/u.test(url))
    throw new Error("Open Android Files from muon.");
  const socket = new WebSocket(url);
  let sequence = 0;
  const pending = new Map<number, Pending>();
  const ready = new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = () =>
      reject(new Error("Cannot connect to the file server."));
  });
  socket.onmessage = (message) => {
    const { id, value, error, progress: update } = JSON.parse(message.data);
    const request = pending.get(id);
    if (!request) return;
    if (update) return progress(update);
    pending.delete(id);
    if (error) request.reject(new Error(error));
    else request.resolve(value);
  };
  socket.onclose = () => {
    for (const request of pending.values())
      request.reject(new Error("File server closed."));
    pending.clear();
    disconnected();
  };
  const request = async <T>(command: FileRequest): Promise<T> => {
    await ready;
    if (socket.readyState !== WebSocket.OPEN)
      throw new Error("File server closed.");
    const id = ++sequence;
    const response = new Promise<unknown>((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
    socket.send(JSON.stringify({ id, ...command }));
    return (await response) as T;
  };
  return { request, close: () => socket.close() };
};
