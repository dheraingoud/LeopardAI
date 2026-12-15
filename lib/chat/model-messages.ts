// Fits stored history into the model window: compaction, attachment filtering and trimming.

import { convertToModelMessages, generateText, type UIMessage } from "ai";
import { z } from "zod";

import { getUtilityModel, nimReasoningProviderOptions } from "@/lib/ai/models";
import { getUtilityLanguageModel } from "@/lib/ai/providers";
import { withUpstreamSlot } from "@/lib/ai/upstream-slot";
import {
  buildSummarySource,
  clampSummary,
  CONTEXT_KEEP_TOOL_OUTPUTS,
  CONTEXT_RESERVE_TAIL,
  clearToolOutputs,
  estimateContextTokens,
  extractiveSummary,
  planFold,
  resolveLiveWindow,
  SUMMARY_MAX_CHARS,
  type ContextMessage,
} from "@/lib/ai/chat-context";
import { hoistFilePartsToLastUser, labelFileAttachments } from "@/lib/ai/attachments";
import { saveChatSummary, type ChatContextRow } from "@/lib/chat/db";
import { estimateConversationTokens, estimateJsonTokens, estimateTokens, type TokenMessage } from "@/lib/token-estimator";

const CONTEXT_SUMMARY_PROMPT = `You maintain a rolling summary of a long chat so the conversation keeps its memory after older turns are dropped from the model's window.

You receive the previous summary (under "SUMMARY SO FAR:") followed by newly folded turns (separated by ---). Rewrite them into ONE updated summary that keeps everything still true.

Write the summary in this shape:

GOAL — what the user is trying to accomplish. Quote the user's original request verbatim on its first line, and keep any later instruction that changes it.

STATE — the current situation: files, paths, names, identifiers, decisions and their reasons, conventions in play, and the concrete facts established so far (numbers, error messages, exact names).

DONE — what has actually been completed. Only list work that is finished; never list something still in progress as done.

OPEN — what is NOT done: pending tasks, unresolved errors, open questions, and decisions the user still has to make. This section is what stops the next turn from assuming the work is finished.

Drop: pleasantries, repetition, and raw tool output — keep only the conclusion a tool produced.

Write 150-350 words. No preamble. Output only the summary.`;

function modelMessagesToTokenInput(
  msgs: Array<{ role?: string; content?: unknown }>,
): TokenMessage[] {
  return msgs.map((m) => {
    const c = m.content;
    let text = "";
    if (typeof c === "string") text = c;
    else if (Array.isArray(c)) {
      text = c
        .filter((p: unknown) => (p as { type?: string })?.type === "text")
        .map((p) => (p as { text?: string }).text ?? "")
        .join("\n");
    }
    return { role: m.role ?? "user", content: text };
  });
}

function hasModelWorthyAssistantContent<
  T extends { role?: string; content?: unknown },
>(m: T): boolean {
  if (m.role !== "assistant") return true;
  const c = m.content;
  if (typeof c === "string") return c.trim().length > 0;
  if (!Array.isArray(c)) return true;
  return c.some(
    (p: unknown) =>
      (p as { type?: string })?.type === "tool-call" ||
      (p as { type?: string })?.type === "tool-result" ||
      (p as { type?: string })?.type === "tool-approval-request" ||
      ((p as { type?: string; text?: string })?.type === "text" &&
        typeof (p as { text?: string }).text === "string" &&
        ((p as { text?: string }).text ?? "").trim().length > 0),
  );
}

const INLINE_IMAGE_MAX_CHARS = 180_000;

function inlineChars(data: unknown): number {
  const inner = (data as { type?: string; url?: unknown; data?: unknown } | null)?.type
    ? ((data as { url?: unknown; data?: unknown }).url ?? (data as { data?: unknown }).data)
    : data;
  if (inner instanceof Uint8Array) return Math.ceil((inner.length * 4) / 3);
  return String(inner ?? "").length;
}

function stripUnsupportedFileParts<T extends { role?: string; content?: unknown }>(
  msgs: T[],
  accepted: ("image" | "video")[],
): T[] {
  const allow = new Set<string>(accepted);
  return msgs.map((m) => {
    if (m.role !== "user" || !Array.isArray(m.content)) return m;
    let changed = false;
    const content = (m.content as Array<{ type?: string; mediaType?: string; data?: unknown }>).map((p) => {
      const kind = (p?.mediaType ?? "").split("/")[0];
      if (p?.type !== "file" || !/^(image|video)$/.test(kind)) return p;
      const media = kind === "video" ? "a video" : "an image";
      if (!allow.has(kind)) {
        changed = true;
        return { type: "text", text: `[The user attached ${media} that you cannot see. Tell them to pick a vision model so it can be read.]` };
      }
      if (kind !== "image" || inlineChars(p.data) <= INLINE_IMAGE_MAX_CHARS) return p;
      changed = true;
      return { type: "text", text: "[The user attached an image that was too large to send. Ask them to attach it again.]" };
    });
    return changed ? { ...m, content } : m;
  });
}

function trimModelMessagesToBudget<
  T extends { role?: string; content?: unknown },
>(msgs: T[], budget: number): T[] {
  if (!(budget > 0) || msgs.length <= 1) return msgs;
  let trimmed = msgs;
  let guard = 0;
  while (
    estimateConversationTokens(modelMessagesToTokenInput(trimmed)) > budget &&
    trimmed.length > 1 &&
    guard++ < 500
  ) {
    const first = trimmed[0] as { role?: string; content?: unknown };
    const isTool =
      first.role === "tool" ||
      (Array.isArray(first.content) &&
        first.content.some(
          (p: unknown) =>
            (p as { type?: string })?.type === "tool-call" ||
            (p as { type?: string })?.type === "tool-result",
        )) ||
      (typeof first.content === "string" &&
        /tool|structured-content|json-schema/.test(first.content));
    trimmed = trimmed.slice(1);
    if (!isTool) continue;
    const callIds = new Set<string>();
    if (Array.isArray(first.content)) {
      for (const p of first.content as Array<{ type?: string; toolCallId?: string }>) {
        if (p?.type === "tool-call" && p.toolCallId) callIds.add(p.toolCallId);
      }
    }
    if (callIds.size === 0) continue;
    while (trimmed.length > 1) {
      const next = trimmed[0] as { role?: string; content?: unknown };
      if (next.role !== "tool" || !Array.isArray(next.content)) break;
      const results = next.content as Array<{ type?: string; toolCallId?: string }>;
      if (!results.some((p) => p?.type === "tool-result" && callIds.has(p.toolCallId ?? ""))) break;
      trimmed = trimmed.slice(1);
    }
  }
  return trimmed.length === msgs.length ? msgs : trimmed;
}

async function summarizeForContext(source: string): Promise<string | undefined> {
  if (!source.trim()) return undefined;
  const utility = getUtilityModel();
  const trimmed = source.slice(0, 60000);
  for (const attempt of [
    { instructions: CONTEXT_SUMMARY_PROMPT, prompt: trimmed },
    {
      instructions:
        "Summarize the conversation excerpt. Reply with the summary text only — no preamble, no questions, no code.",
      prompt: `Summarize the following conversation excerpt as a compact handover note (150-350 words):\n\n${trimmed}`,
    },
  ]) {
    try {
      const { text } = await withUpstreamSlot(() =>
        generateText({
          model: getUtilityLanguageModel(),
          instructions: attempt.instructions,
          prompt: attempt.prompt,
          maxOutputTokens: 1600,
          providerOptions: {
            ...nimReasoningProviderOptions(utility, "off"),
          },
        }),
      );
      const summary = text.trim();
      if (summary.length > 0) return summary;
    } catch (err) {
      console.warn("[chat] context summary attempt failed:", String(err).slice(0, 200));
    }
  }
  return undefined;
}

function fixedOverheadTokens(
  instructions: string,
  tools: Record<string, unknown>,
): number {
  let total = estimateTokens(instructions) + Math.ceil(SUMMARY_MAX_CHARS / 4);
  for (const [name, value] of Object.entries(tools)) {
    const candidate = value as { description?: string; inputSchema?: unknown };
    let schema = "";
    try {
      schema = candidate.inputSchema
        ? JSON.stringify(z.toJSONSchema(candidate.inputSchema as never))
        : "";
    } catch {
      schema = "";
    }
    total +=
      estimateTokens(name) +
      estimateTokens(candidate.description ?? "") +
      estimateJsonTokens(schema) +
      16;
  }
  return total;
}

export { fixedOverheadTokens, stripUnsupportedFileParts };

export async function buildModelMessages({
  history,
  budget,
  chatContext,
  chatId,
  userId,
}: {
  history: UIMessage[];
  budget: number;
  chatContext: ChatContextRow | null;
  chatId: string;
  userId: string;
}) {
  const window = resolveLiveWindow(history as unknown as ContextMessage[], chatContext?.summarizedThroughId);
  let summary = window.watermarkValid ? chatContext?.summary?.trim() : undefined;
  let folded = false;
  const cleared = clearToolOutputs(window.live, CONTEXT_KEEP_TOOL_OUTPUTS);
  const plan = planFold(cleared, budget, estimateContextTokens, CONTEXT_RESERVE_TAIL);
  let live = cleared as unknown as UIMessage[];
  if (plan.viable && plan.folded.length > 0) {
    const source = buildSummarySource(summary, plan.summaryParts);
    const next = (await summarizeForContext(source)) ?? extractiveSummary(summary, plan.summaryParts);
    if (next) {
      summary = clampSummary(next);
      live = plan.keep as unknown as UIMessage[];
      folded = true;
      await saveChatSummary({ chatId, userId, summary, summarizedThroughId: plan.folded.at(-1)?.id });
    }
  }
  const converted = await convertToModelMessages(
    hoistFilePartsToLastUser(labelFileAttachments(live)) as UIMessage[],
    { ignoreIncompleteToolCalls: true },
  );
  return {
    messages: trimModelMessagesToBudget(converted.filter(hasModelWorthyAssistantContent), budget),
    summary,
    folded,
  };
}
