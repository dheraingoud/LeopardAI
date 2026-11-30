// Applies the incoming message to stored history: new message, tool decision or regenerate.

import type { UIMessage } from "ai";

import { mergeClientDecisions, supersedePending } from "./decisions";
import { deleteTrailingReplies, loadOwnedChat, saveAssistantMessage, saveUserMessage } from "./store";

type Turn = { history: UIMessage[]; continuation?: UIMessage } | { status: number; error: string };

export async function openTurn({
  chatId,
  userId,
  modelId,
  message,
  trigger,
}: {
  chatId: string;
  userId: string;
  modelId: string;
  message: UIMessage;
  trigger?: "submit-message" | "regenerate-message";
}): Promise<Turn> {
  const history = await loadOwnedChat(chatId, userId);
  if (!history) return { status: 404, error: "chat_not_found" };
  const last = history.at(-1);

  const resent = message.role === "user" && history.some((m) => m.id === message.id);
  if (trigger === "regenerate-message" || resent) {
    await deleteTrailingReplies(chatId, userId);
    while (history.at(-1)?.role === "assistant") history.pop();
    return history.length ? { history } : { status: 409, error: "nothing_to_regenerate" };
  }

  if (message.role === "assistant") {
    if (!last || last.role !== "assistant" || last.id !== message.id) {
      return { status: 409, error: "stale_continuation" };
    }
    const merged = mergeClientDecisions(last.parts, message.parts);
    if (!merged.changed) return { status: 409, error: "nothing_to_continue" };
    const continuation = { ...last, parts: merged.parts };
    await saveAssistantMessage(chatId, userId, continuation, "streaming", modelId);
    return { history: [...history.slice(0, -1), continuation], continuation };
  }

  if (last?.role === "assistant") {
    const closed = supersedePending(last.parts);
    if (closed.some((part, i) => part !== last.parts[i])) {
      history[history.length - 1] = { ...last, parts: closed };
      await saveAssistantMessage(chatId, userId, history[history.length - 1], "completed", modelId);
    }
  }
  await saveUserMessage(chatId, userId, message, modelId);
  return { history: [...history, message] };
}
