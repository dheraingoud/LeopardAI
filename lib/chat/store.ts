// Reads and writes chat rows with the server's Convex client.

import type { UIMessage } from "ai";

import { packParts } from "@/lib/chat/stored-parts";
import { api, internal } from "@/convex/_generated/api";
import { convexAs, convexClient, persistAssistantRow } from "@/lib/chat/db";
import { rowsToUIMessages, type MessageRow } from "./history";
import type { SaveStatus } from "./persist";

type StoredRow = MessageRow & { createdAt: number };

function client(userId?: string) {
  const c = userId ? convexAs(userId) : convexClient();
  if (!c) throw new Error("Server persistence is not configured (CONVEX_DEPLOY_KEY).");
  return c;
}

const listRows = (chatId: string, userId: string) =>
  client(userId).query(api.messages.list as never, { chatId, userId } as never) as Promise<StoredRow[]>;

export async function loadOwnedChat(chatId: string, userId: string): Promise<UIMessage[] | null> {
  try {
    const chat = (await client(userId).query(api.chats.get as never, { chatId, userId } as never)) as {
      userId: string;
    } | null;
    if (!chat || chat.userId !== userId) return null;
  } catch (error) {
    if (/ArgumentValidationError/.test(String(error))) return null;
    throw error;
  }
  return rowsToUIMessages(await listRows(chatId, userId));
}

export async function saveUserMessage(chatId: string, userId: string, message: UIMessage, model: string) {
  await client(userId).mutation(api.messages.send as never, {
    chatId,
    userId,
    role: "user",
    id: message.id,
    parts: packParts(message.parts),
    model,
  } as never);
}

export async function saveAssistantMessage(
  chatId: string,
  userId: string,
  message: UIMessage,
  status: SaveStatus,
  model: string,
) {
  await persistAssistantRow({ chatId, userId, id: message.id, model, parts: message.parts, status });
}

export async function deleteTrailingReplies(chatId: string, userId: string) {
  const rows = await listRows(chatId, userId);
  let index = rows.length;
  while (index > 0 && rows[index - 1].role === "assistant") index--;
  if (index === rows.length) return;
  await client(userId).mutation(api.messages.deleteAfterTimestamp as never, {
    chatId,
    userId,
    timestamp: rows[index].createdAt,
  } as never);
}

export function watchStopRequest(chatId: string, onStop: () => void, intervalMs = 1200): () => void {
  const c = client();
  const startedAt = Date.now();
  const timer = setInterval(async () => {
    try {
      const at = (await c.query(internal.chats.getAbortRequest as never, { chatId } as never)) as number | null;
      if (at && at >= startedAt) onStop();
    } catch {}
  }, intervalMs);
  return () => clearInterval(timer);
}
