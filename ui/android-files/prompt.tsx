// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { useState } from "react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";

/** A confirmation, name entry or plain text preview. */
export interface Prompt {
  /** Accessible dialog title. */
  title: string;
  /** Explanation or warning, with device or pane name. */
  detail: string;
  /** Paths or text preview, rendered as plain text. */
  text: string;
  /** Initial value when editing a name. */
  initial?: string;
  /** Affirmative action, omitted for read-only previews. */
  action?: string;
  /** Confirmed operation, omitted for read-only previews. */
  accept?: (value: string) => Promise<void>;
}

/**
 * Displays a single operation without capturing the global keyboard shortcuts.
 * @param props Pending operation and dismiss handler.
 * @returns The modal dialog.
 */
export const FilePrompt = ({
  prompt,
  close,
}: {
  prompt: Prompt;
  close: () => void;
}) => {
  const [name, setName] = useState(prompt.initial ?? "");
  const editable = prompt.initial !== undefined;
  const invalid =
    editable &&
    (!name ||
      name === "." ||
      name === ".." ||
      name.includes("/") ||
      name === prompt.initial);
  return (
    <Dialog
      open
      onClose={close}
      fullWidth
      maxWidth={prompt.accept ? "xs" : "md"}
      aria-labelledby="prompt-title"
    >
      <form
        className="prompt"
        onSubmit={async (e) => {
          e.preventDefault();
          if (invalid) return;
          close();
          await prompt.accept?.(name);
        }}
      >
        <h2 id="prompt-title">{prompt.title}</h2>
        <p>{prompt.detail}</p>
        <pre>{prompt.text}</pre>
        {editable && (
          <input
            aria-label="Name"
            autoFocus
            spellCheck={false}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.target.select()}
          />
        )}
        <div>
          <Button onClick={close} autoFocus={!editable}>
            {prompt.accept ? "Cancel" : "Close"}
          </Button>
          {prompt.accept && (
            <Button
              type="submit"
              disabled={invalid}
              variant="contained"
              color={editable ? "success" : "error"}
            >
              {prompt.action}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
};
