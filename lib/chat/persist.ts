// Saves the assistant message exactly as the SDK assembles it from its own stream.

import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai";

export type SaveStatus = "streaming" | "completed";

export async function persistUIStream({
  stream,
  messageId,
  initial,
  save,
  intervalMs = 1000,
}: {
  stream: ReadableStream<UIMessageChunk>;
  messageId: string;
  initial?: UIMessage;
  save: (message: UIMessage, status: SaveStatus) => Promise<void>;
  intervalMs?: number;
}): Promise<void> {
  let latest: UIMessage | undefined = initial;
  let lastSaved = 0;
  const hasContent = (message: UIMessage | undefined) => !!message?.parts.some((part) => part.type !== "step-start");
  let writing: Promise<void> = Promise.resolve();
  const write = (message: UIMessage, status: SaveStatus) => {
    const snapshot = structuredClone({ ...message, id: messageId });
    writing = writing
      .then(() => save(snapshot, status))
      .catch((error) => console.warn("[persist] write failed:", String(error).slice(0, 200)));
  };

  try {
    const snapshots = readUIMessageStream({
      message: initial ? structuredClone(initial) : { id: messageId, role: "assistant", parts: [] },
      stream,
      onError: () => {},
    });
    for await (const message of snapshots) {
      latest = message;
      if (hasContent(message) && Date.now() - lastSaved >= intervalMs) {
        lastSaved = Date.now();
        write(message, "streaming");
      }
    }
  } finally {
    if (latest && hasContent(latest)) write(latest, "completed");
    await writing;
  }
}
