// Turns stored message rows into the model's history. The database is the only source.

import type { UIMessage } from "ai";
import { unpackParts } from "@/lib/chat/stored-parts";
import { supersedePending } from "./decisions.ts";

export type MessageRow = {
  _id: string;
  id?: string;
  role: "user" | "assistant" | "system";
  parts?: unknown[];
  content?: string;
};

const LEGACY_STATES = new Set(["interrupted", "pending"]);

function normalizePart(part: unknown): unknown {
  const state = (part as { state?: string })?.state;
  return state && LEGACY_STATES.has(state)
    ? { ...(part as object), state: "output-error", errorText: "Not completed." }
    : part;
}

export function rowsToUIMessages(rows: MessageRow[]): UIMessage[] {
  const byId = new Map<string, UIMessage>();
  for (const row of rows) {
    const id = row.id ?? row._id;
    const parts = (row.parts?.length ? unpackParts(row.parts) : row.content ? [{ type: "text", text: row.content }] : []).map(
      normalizePart,
    );
    if (parts.length === 0 || byId.has(id)) continue;
    byId.set(id, { id, role: row.role, parts: parts as UIMessage["parts"] });
  }
  const messages = [...byId.values()];
  return messages.map((message, index) =>
    index === messages.length - 1 || message.role !== "assistant"
      ? message
      : { ...message, parts: supersedePending(message.parts) },
  );
}
