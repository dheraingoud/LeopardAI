import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  generateText,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai";
import { auth } from "@clerk/nextjs/server";
import { after } from "next/server";
import { z } from "zod";

import {
  nimReasoningProviderOptions,
  getCapabilities,
  getDefaultChatModel,
  getModelById,
  getTitleModelConfig,
  getUtilityModel,
  isImageModel,
  isVideoModel,
  resolveImageDimensions,
  type ChatModel,
  type ImageAspectRatio,
} from "@/lib/ai/models";
import { isModelRequestAllowed } from "@/lib/ai/model-allowlist";
import {
  defaultTier,
  effortTiers,
  resolveLevelFor,
} from "@/lib/ai/effort-tiers";
import { systemPrompt, titlePrompt } from "@/lib/ai/prompts";
import { cleanGeneratedTitle, needsTitle } from "@/lib/ai/chat-title";
import { getLanguageModel, getTitleModel, getUtilityLanguageModel } from "@/lib/ai/providers";
import { hasNimKey } from "@/lib/ai/nim-keys";
import { allowedModelIds } from "@/lib/ai/models";
import type { ReasoningLevel } from "@/lib/nim";
import { webFetch } from "@/lib/ai/tools/web-fetch";
import { webSearch } from "@/lib/ai/tools/web-search";
import { repairToolCall } from "@/lib/ai/repair-tool-call";
import { createDocument } from "@/lib/ai/tools/create-document";
import { renderWidget } from "@/lib/ai/tools/render-widget";
import { presentUI } from "@/lib/ai/tools/present-ui";
import { askUser } from "@/lib/ai/tools/ask-user";
import { loadMcpTools } from "@/lib/ai/mcp";
import {
  buildSummarySource,
  clampSummary,
  CONTEXT_KEEP_TOOL_OUTPUTS,
  CONTEXT_RESERVE_TAIL,
  clearToolOutputs,
  estimateContextTokens,
  extractiveSummary,
  notesBlock,
  planFold,
  resolveLiveWindow,
  SUMMARY_MAX_CHARS,
  summaryBlock,
  type ContextMessage,
} from "@/lib/ai/chat-context";
import { resolveOutputStyleDirective } from "@/lib/ai/output-styles";
import { hoistFilePartsToLastUser, labelFileAttachments } from "@/lib/ai/attachments";
import { estimateConversationTokens, estimateJsonTokens, estimateTokens, getHistoryBudget, type TokenMessage } from "@/lib/token-estimator";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";
import { type PostRequestBody, postRequestBodySchema } from "./schema";
import {
  abortAndSettle,
  backgroundServe,
  createGenerationController,
  getChatContext,
  isOverDailyTokenCap,
  listUserMemories,
  listUserMcpServers,
  persistChatTitle,
  readChatTitle,
  saveChatSummary,
  semanticRankMemories,
  recordAudit,
  resolvePendingApprovalRowId,
  type UserMemory,
} from "@/lib/ai/server-generation";
import { withUpstreamSlot } from "@/lib/ai/upstream-slot";
import { memoryTools } from "@/lib/ai/tools/memory";
import { researchTools } from "@/lib/ai/tools/research";
import { agentsTools } from "@/lib/ai/tools/agents";
import { buildFallbackModelChain, isFallbackableErrorText } from "@/lib/ai/fallback";
import { chatUsageTelemetry } from "@/lib/ai/telemetry";
import { redact, scrubAuditField } from "@/lib/redact";
import { parseApprovalRules, resolveApproval } from "@/lib/ai/tool-policy";
import {
  repeatedToolCallDirective,
  toolRetryDirective,
} from "@/lib/ai/tool-retry-guard";
import { settleResumeToolPart } from "@/lib/ai/tool-part-state";
import { dedupeToolParts } from "@/lib/ai/message-parts";
import { internalHeaders } from "@/lib/api/guard";

// ─── Runtime config (preserved from legacy route) ──────────────────────────────
export const runtime = "nodejs";
export const maxDuration = 300;

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Append a single line to the dev debug log. Reads LEOPARD_DEBUG_LOG from env
// on every call so the route stays dev/prod-portable: writes are no-ops when
// the env var is unset (default for prod). Replaces the 4 previously hardcoded
// "<abs Windows path>" call sites so the route runs unchanged on Linux/macOS
// deploys, and so production silently disables the writes via env.
let _debugLogDir: string | null = null;
function appendDebugLog(line: string): void {
  const p = process.env.LEOPARD_DEBUG_LOG;
  if (!p) return; // not configured: skip (production default)
  try {
    const dir = require("node:path").dirname(p);
    if (dir !== _debugLogDir) {
      require("node:fs").mkdirSync(dir, { recursive: true });
      _debugLogDir = dir;
    }
    // Redact secrets/file-paths/emails before it ever hits disk (data-usage).
    require("node:fs").appendFileSync(p, redact(line) + "\n");
  } catch {}
}

// Safe error-field accessors for unknown onError values (AI SDK v6's onError
// callback signature accepts unknown; raw `error?.message` access produces
// TS2339 with the inferred type `{}`).
function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}
function errName(err: unknown): string {
  if (err && typeof err === "object" && "name" in err) {
    return String((err as { name: unknown }).name);
  }
  return err instanceof Error ? err.name : "?";
}
function errStack(err: unknown): string {
  if (err instanceof Error) return err.stack ?? "";
  return "";
}
// `error.modelUsed` was used by an older debug logger format — preserved
// as a no-op accessor so the route-level onError block doesn't go empty.
function errModel(_err: unknown): string {
  return "?";
}

function getTextFromUIMessage(message: UIMessage): string {
  return ((message.parts ?? []) as Array<{ type: string; text?: string }>)
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text as string)
    .join("\n")
    .trim();
}

function lastUserMessage(messages: UIMessage[]): UIMessage | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") return messages[i];
  }
  return null;
}

function firstUserMessage(messages: UIMessage[]): UIMessage | null {
  for (const m of messages) {
    if (m.role === "user") return m;
  }
  return null;
}

/**
 * Lookup budget per turn (webFetch + webSearch calls). Once the model has
 * spent it, the lookup tools are withdrawn for the rest of the turn so the
 * next step has nothing to call and MUST write the answer. Env:
 * LEOPARD_MAX_LOOKUPS. 4 = one discovery search + a couple of page reads, or a
 * small compare; genuine deep research belongs to the research tool.
 *
 * Why withdraw rather than stop the loop: the model narrates before every tool
 * batch ("Found it — let me read the abstract"), so a "stop when the last step
 * had no prose" test never fires. And stopping outright ends the turn with
 * zero text parts, so the answer never gets written (2026-10-20: 7 lookups,
 * every step finish=tool-calls, last text "…let me read the abstract").
 * Taking the tools away leaves exactly one guaranteed synthesis step.
 */
const MAX_LOOKUPS_PER_TURN = (() => {
  const raw = Number(process.env.LEOPARD_MAX_LOOKUPS);
  return Number.isFinite(raw) && raw >= 1 && raw <= 12 ? Math.floor(raw) : 4;
})();

/**
 * Tools counted against the lookup budget. research_deep counts because it is a
 * web-lookup tool by nature — a research subagent burns the same kind of
 * round-trips the budget exists to bound, so a turn that "did 4 searches" has
 * spent its budget whether it did them itself or delegated them.
 */
const LOOKUP_TOOLS = ["webFetch", "webSearch", "research_deep"];

const RESPONSE_TOKEN_RESERVE: Record<string, number> = {
  off: 4096,
  on: 8192,
  low: 6144,
  medium: 8192,
  high: 12288,
  max: 16384,
};

/**
 * Injected as a user turn on the budget-spent step: the lookups are over and
 * this step must be the answer. Covers what the prompt alone did not — never
 * emit tool-call syntax as text once tools are gone.
 */
const SYNTHESIS_NUDGE =
  "Your research budget for this turn is spent, so no further tool calls are " +
  "available or needed. Write your complete answer now from what you have " +
  "already gathered. Do not emit tool-call syntax (no <function=...>, no " +
  "function_calls blocks, no JSON tool arguments) as text — you cannot call " +
  "tools this step. If something remains unverified, say so plainly and " +
  "still give the best answer you can.";

const CONTEXT_SUMMARY_PROMPT = `You maintain a rolling summary of a long chat so the conversation keeps its memory after older turns are dropped from the model's window.

You receive the previous summary (under "SUMMARY SO FAR:") followed by newly folded turns (separated by ---). Rewrite them into ONE updated summary that keeps everything still true.

Write the summary in this shape:

GOAL — what the user is trying to accomplish. Quote the user's original request verbatim on its first line, and keep any later instruction that changes it.

STATE — the current situation: files, paths, names, identifiers, decisions and their reasons, conventions in play, and the concrete facts established so far (numbers, error messages, exact names).

DONE — what has actually been completed. Only list work that is finished; never list something still in progress as done.

OPEN — what is NOT done: pending tasks, unresolved errors, open questions, and decisions the user still has to make. This section is what stops the next turn from assuming the work is finished.

Drop: pleasantries, repetition, and raw tool output — keep only the conclusion a tool produced.

Write 150-350 words. No preamble. Output only the summary.`;

function isFirstExchange(messages: UIMessage[]): boolean {
  const hasAssistant = messages.some((m) => m.role === "assistant");
  const hasUser = messages.some((m) => m.role === "user");
  return hasUser && !hasAssistant;
}

/**
 * Φ-latency · T4: NIM rejects an assistant whose content is only reasoning/empty
 * ("Empty content is not allowed for assistant messages" → 400). A force-settled
 * reasoning-only turn (max-effort think that never reached a text answer) leaves
 * such a row in history, and EVERY later turn re-sends it → the recurring 400.
 * Browser history also carries `tool` parts whose `state` is "approval-requested"
 * (an AskCard for a tool the turn didn't answer). Both are meaningful to the UI
 * but must NOT ride as model messages — the provider can't serialize them.
 * Reasoning is ephemeral (the final text/tool-call is the context that matters),
 * so dropping trailing thought-only assistant blocks is safe. Keep any assistant
 * with a real text answer, a tool-call, a tool-result, or a tool-approval.
 */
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

/** QA M3 — strip image/video file parts from history for text-only models.
 * convertToModelMessages keeps `file` parts verbatim and openai-compatible
 * serializes them as image_url unconditionally; a text-only NIM model then
 * throws "multimodal processing is not enabled" and the turn hangs. Applied
 * per attempt (fallback may escalate to a VLM that accepts them). An emptied
 * message keeps a placeholder so roles/alternation stay intact. */
function stripUnsupportedFileParts<T extends { role?: string; content?: unknown }>(
  msgs: T[],
  accepted: ("image" | "video")[],
): T[] {
  const allow = new Set<string>(accepted);
  return msgs.map((m) => {
    if (m.role !== "user" || !Array.isArray(m.content)) return m;
    const kept = (m.content as Array<{ type?: string; mediaType?: string }>).filter(
      (p) =>
        p?.type !== "file" ||
        !/^(image|video)\//.test(p.mediaType ?? "") ||
        allow.has((p.mediaType ?? "").split("/")[0]),
    );
    if (kept.length === m.content.length) return m;
    return {
      ...m,
      content:
        kept.length > 0
          ? kept
          : [{ type: "text", text: "[attachment omitted: model cannot read this media]" }],
    };
  });
}

/** Flatten a model message's content (string or part array) to text for token
 * estimation — mirrors TokenMessage for estimateConversationTokens. */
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

/**
 * Φ-latency · T1: bound NIM input PREFILL — the model-speed-INDEPENDENT latency
 * driver. A long chat re-sends the full transcript every turn, so prefill time
 * grows with history no matter how "flash" the model is. When history exceeds
 * the model's budget, drop the OLDEST turns from the front. A dropped tool
 * call takes its tool results with it — leaving a result without its call
 * makes the provider reject the whole request.
 */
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

/** Generate a 3-5 word chat title from the first user message. */
async function generateTitleFromUserMessage(message: UIMessage): Promise<string> {
  // Fenced blocks / code dump into the title model make it parrot the input —
  // strip fences and clamp before AND after.
  const input = getTextFromUIMessage(message)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
  // The title model must answer with CONTENT, not reasoning_content — reasoning
  // burns the budget and returns content:null. Bolt emits no reasoning at all.
  const { text } = await withUpstreamSlot(() => generateText({
    model: getTitleModel(),
    // AI SDK v7: `system` → `instructions`.
    instructions: titlePrompt,
    prompt: input,
    providerOptions: nimReasoningProviderOptions(getTitleModelConfig(), "off"),
  }));
  // Never return an empty title — an empty string is persisted as-is and the
  // chat stays unnamed. Fall back to the user's own words.
  return cleanGeneratedTitle(text, input);
}

/**
 * Decide whether this turn should (re)generate a chat title, and generate it.
 *
 * The old gate asked "is this the first exchange?" — a MESSAGE-SHAPE question.
 * It failed whenever the title never landed: the model returned empty, the
 * title call errored, or the first exchange was interrupted. The chat then
 * stayed "New Chat" for good, because every later turn skipped the title.
 *
 * The gate is now the PERSISTED title: any turn can heal a missing name.
 * The read is detached, so it never delays the answer.
 */
async function titleForTurn(input: {
  chatId: string;
  userId: string;
  messages: UIMessage[];
}): Promise<string | null> {
  const firstUser = firstUserMessage(input.messages);
  if (!firstUser) return null;
  if (!isFirstExchange(input.messages)) {
    const persisted = await readChatTitle({
      chatId: input.chatId,
      userId: input.userId,
    });
    if (persisted === null) return null;
    if (!needsTitle(persisted)) return null;
  }
  return generateTitleFromUserMessage(firstUser);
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

/**
 * Φ8: image-gen branch. Reached only when the selected model is kind:"image"
 * (env-gated via NIM_IMAGE_MODELS — see POST §4). We bypass streamText entirely
 * (image models aren't language models) and instead call /api/generate/image —
 * the already-built endpoint with quota + fallback chains — then stream the
 * result back as a single assistant text part containing a markdown image.
 * ReactMarkdown renders it inline (components/chat/message.tsx); the client
 * persists via use-active-chat, which sanitizes the image markdown → a
 * placeholder + IndexedDB entry (lib/image-cache) so reloads resolve without
 * a base64/data-url in stored Convex text (the base64-loss fix).
 *
 * Aspect ratio is fixed at 1:1 here for Phase 8 (minimal structural wiring);
 * routing a client-chosen aspect through imageOptions is a Phase 9 follow-up.
 */
async function streamImageGeneration({
  request,
  messages,
  modelId,
  userId,
}: {
  request: Request;
  messages: UIMessage[];
  modelId: string;
  userId: string | null;
}): Promise<Response> {
  const lastUser = lastUserMessage(messages);
  const prompt = lastUser ? getTextFromUIMessage(lastUser) : "";
  if (!prompt) {
    // User-readable, not a bare code (audit 2026-10-08: "empty_prompt" reached
    // the error card verbatim).
    return Response.json(
      { error: "empty_prompt", message: "Describe the image you want — a prompt is required." },
      { status: 400 },
    );
  }

  // Φ9 qwen-image-edit: pull the first image attachment off the last user
  // message and forward it as `editImage`. Multipart is AI SDK v6 — parts
  // can be {type:"file", url, mediaType:?}. NIM expects either a raw data URI
  // or a base64 string; the client uploads to /api/upload (lib/upload.ts)
  // which returns {url} as the data URI already, so we pass through.
  let editImage: string | undefined;
  if (lastUser && Array.isArray((lastUser as { parts?: unknown[] }).parts)) {
    const filePart = (lastUser as { parts: Array<{ type?: string; mediaType?: string; url?: string }> }).parts.find(
      (p) => p?.type === "file" && (p?.mediaType ?? "").startsWith("image/"),
    );
    editImage = filePart?.url || undefined;
  }

  // 1:1 default — see docstring re: Phase 9 aspect routing.
  const { width, height } = resolveImageDimensions("1:1" as ImageAspectRatio);
  // BYPASS_CLERK fallback owns the quota bucket; real Clerk userId binds in P9.
  const quotaUserId = userId ?? DEV_USER_ID;

  const imageResponse = await fetch(new URL("/api/generate/image", request.url), {
    method: "POST",
    // Φ-docs · internal service token so the fail-closed media gate recognizes
    // this server-initiated call (this route already passed Clerk auth()).
    headers: internalHeaders(),
    body: JSON.stringify({
      prompt,
      model: modelId,
      userId: quotaUserId,
      width,
      height,
      ...(editImage ? { editImage } : {}),
    }),
  });

  const payload = (await imageResponse.json().catch(() => ({}))) as {
    url?: string;
    usage?: { used?: number; limit?: number };
    error?: string;
  };

  if (!imageResponse.ok || !payload.url) {
    return Response.json(
      { error: payload.error || "image_generation_failed" },
      { status: imageResponse.status || 500 },
    );
  }

  const remaining =
    typeof payload.usage?.limit === "number" && typeof payload.usage?.used === "number"
      ? Math.max(0, payload.usage.limit - payload.usage.used)
      : null;
  const quotaLine = remaining === null ? "" : `\n\n_Remaining generations today: ${remaining}_`;
  const body = `Generated image:\n\n![Generated image](${payload.url})${quotaLine}`;

  // Emit a single assistant text part (start/delta/end). Field is `delta` per
  // the AI SDK v6 UIMessage chunk schema (NOT `textDelta`).
  const stream = createUIMessageStream({
    execute: async ({ writer: dataStream }) => {
      const partId = generateId();
      dataStream.write({ type: "text-start", id: partId });
      dataStream.write({ type: "text-delta", id: partId, delta: body });
      dataStream.write({ type: "text-end", id: partId });
    },
    generateId,
  });

  return createUIMessageStreamResponse({ stream });
}

// ─── POST ─────────────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  // 1. Parse + validate body.
  let body: PostRequestBody;
  try {
    const json = await request.json();
    body = postRequestBodySchema.parse(json) as PostRequestBody;
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  const responseTokenReserve = RESPONSE_TOKEN_RESERVE[body.reasoning ?? "off"] ?? 8192;

  // 2. Clerk auth gate. leopard stores chats keyed by Clerk userId; reject
  //    unauthed requests. (Phase 9 hardens; Phase 4 just gates.)
  //    TEMP: Phase 5 browser E2E bypass — see lib/dev-user.ts. Revert before
  //    Phase 9. The route doesn't thread userId downstream (client owns
  //    persistence), so the bypass only needs to skip the 401.
  const { userId } = await auth();
  if (!userId && !BYPASS_CLERK) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  // Φ-docs: per-user daily token cap (LEOPARD_DAILY_TOKEN_CAP, off by default).
  // Fail-closed BEFORE burning any model spend once the operator-set budget is
  // exhausted. No admin key / cap unset → check is a no-op.
  if (await isOverDailyTokenCap(userId ?? DEV_USER_ID)) {
    return Response.json(
      { error: "daily_token_cap_reached", message: "Daily generation limit reached. Try again tomorrow." },
      { status: 429 },
    );
  }

  // 3. Resolve model id — fail LOUD on an explicit-but-disallowed model id.
  //    Absent → the trusted server default (getDefaultChatModel is always an
  //    active registry id). Present → must pass the operator allowlist
  //    (LEOPARD_ENABLED_MODELS layered over the active registry). The prior
  //    behavior SILENTLY downgraded an invalid id to the default — a typo'd or
  //    injected id ran on a different model than the client believed, and a
  //    crafted gateway id would route provider traffic once a key existed. 400
  //    with a clear message instead.
  let modelId: string;
  let modelConfig: ChatModel | undefined;
  const requestedModel = body.model;
  if (!requestedModel) {
    modelConfig = getDefaultChatModel();
    modelId = modelConfig.id;
  } else if (
    isModelRequestAllowed(
      requestedModel,
      allowedModelIds,
      process.env.LEOPARD_ENABLED_MODELS,
    )
  ) {
    modelId = requestedModel;
    modelConfig = getModelById(requestedModel);
  } else {
    return Response.json(
      {
        error: "model_not_allowed",
        message: `Model '${requestedModel}' is not enabled for this deployment.`,
      },
      { status: 400 },
    );
  }

  // A reasoning level is only meaningful for the model that was chosen. The
  // wire accepts any tier string (a provider may publish a tier this codebase
  // has never seen), so it is checked against the model's PROBED tier set here
  // and an unusable level falls back to that model's default.
  const requestedLevel = body.reasoning as ReasoningLevel | undefined;
  const reasoningLevel = resolveLevelFor(
    modelConfig?.reasoningConfig,
    requestedLevel,
  );

  const messages = body.messages as UIMessage[];
  if (messages.length === 0) {
    return Response.json({ error: "messages array is required" }, { status: 400 });
  }

  // Φ10/#3: the assistant reply id must be present + we can't persist without a
  // valid Convex chat id (review m10). Body.id absent → fail loudly (400) rather
  // than silently disabling the background persistence the route is built on.
  if (!body.id || typeof body.id !== "string" || body.id.length === 0) {
    return Response.json({ error: "chat id is required" }, { status: 400 });
  }
  // Body.id is runtime-guaranteed non-empty string past the guard above; widen
  // to a definite string so the backgroundServe call below type-checks (the
  // schema keeps id optional, so TS can't narrow the parsed property here).
  const realChatId: string = body.id;

  const chatContext = await getChatContext(realChatId, userId ?? DEV_USER_ID);

  // 4. Φ8: generation-only models route OUT of the streamText path.
  //
  //    Image-gen models (kind:"image") hit /api/generate/image and emit the
  //    result as a markdown image in a single assistant text part. Video-gen
  //    models (kind:"video") are DEFERRED — both live Cosmos models need a
  //    source-video upload (video understanding/transfer, NOT text→video),
  //    which is out of chat-prompt scope.
  //
  //    ENv-GATE: these ids only reach here when NIM_IMAGE_MODELS / NIM_VIDEO_MODELS
  //    expose them in getActiveModels() (filterByEnv). With neither env set →
  //    no gen id is in allowedModelIds → modelId falls to a text default → these
  //    branches never fire. Live model ids bind in Phase 9.

  if (isImageModel(modelId)) {
    return streamImageGeneration({ request, messages, modelId, userId });
  }

  if (isVideoModel(modelId)) {
    return Response.json(
      {
        error:
          "Video generation needs a source-video upload (Cosmos = video understanding/transfer, not text→video). Out of chat-prompt scope — use a text model.",
      },
      { status: 400 },
    );
  }

  // 5. NIM models need a key from the rotator pool; gateway needs
  //    AI_GATEWAY_API_KEY. Pre-check NIM (local config) so a missing key
  //    surfaces as a clear 500 instead of a 401 mid-stream.
  if (modelConfig?.provider === "nim" && !hasNimKey()) {
    return Response.json(
      { error: "NVIDIA_API_KEY not configured on server" },
      { status: 500 },
    );
  }

  // 6. Capabilities → reasoning flag (drives sendReasoning + active tools in P6).
  const capabilities = await getCapabilities();
  const isReasoningModel = capabilities[modelId]?.reasoning === true;

  // 6b. Φ-docs: automatic context compaction (LEOPARD_CONTEXT_COMPACT=1, OFF by
//     default → zero behavior change unless an operator opts in). When the
//     history nears the model window, fold the older ~60% into a summary via
//     /api/summarize (falling back to a pure sliding window), keeping the tail.
//     Fail-open: any compaction error keeps the FULL history. A folded summary
//     is broadcast (data-compaction) so the UI can surface it.
  // Φ-approval-resume (2026-09-01 rewrite): a resume POST carries the user's
  // decision as tool parts in state "approval-responded". SDK-native resume
  // re-invokes the tool AND re-emits an approval-request that the folded wire
  // history can't pair → ToolCallNotFoundForApprovalError, flash-and-die.
  // Instead: execute the approved tools HERE (directly, once), mark the parts
  // output-available with the real output, and strip approval scaffolding —
  // the model continues straight into synthesis with results in context.
  const resumeOutputs = new Map<string, unknown>();
  // A request is an approval RESUME only when its LAST message is the
  // assistant row carrying the decision. An approval-responded part in earlier
  // history is STALE (the turn was stopped/crashed before the tool output
  // landed) — treating every follow-up as a resume re-executed the whole
  // (stopped) orchestration server-side and hung the chat for minutes
  // (2026-09-02 dbg-stop-hang reproduction).
  const hasApprovalDecision = (m: unknown): boolean => {
    if ((m as { role?: string })?.role !== "assistant") return false;
    return (((m as { parts?: unknown[] }).parts ?? []) as Array<{ type?: string; state?: string }>).some(
      (p) => p?.state === "approval-responded" || p?.type === "tool-approval-response",
    );
  };
  const approvalMsgEarly = (() => {
    const last = messages[messages.length - 1];
    return hasApprovalDecision(last) ? last : undefined;
  })();
  // Tools the user just approved that still need executing. Execution is
  // DEFERRED into the backgroundServe prelude (2026-09-01): running it here
  // held the response headers for minutes (subagent teams run serially), so
  // the client stared at a frozen card with zero live progress. In the
  // prelude the SSE is already open — seeds render instantly and
  // data-orchestration snapshots stream live.
  // A part qualifies for execution only when the user actually ALLOWED it.
  // The wire carries the decision as `approval: { id, approved }` on the tool
  // part; a Deny must NEVER execute (previously the filter ignored the flag —
  // clicking Deny ran spawn_agents for minutes anyway, and with no approved
  // tool the seeds/prelude pairing could leave the stream without a matching
  // invocation → "No tool invocation found" client error).
  const isToolPart = (p: Record<string, any>) =>
    typeof p?.type === "string" &&
    p.type.startsWith("tool-") &&
    p.type !== "tool-approval-request" &&
    p.type !== "tool-approval-response" &&
    p.state === "approval-responded" &&
    p.output === undefined;
  const respondedParts: Array<Record<string, any>> = approvalMsgEarly
    ? ((approvalMsgEarly.parts ?? []) as Array<Record<string, any>>).filter(isToolPart)
    : [];
  const pendingExecParts = respondedParts.filter(
    (p) => (p as { approval?: { approved?: boolean } }).approval?.approved !== false,
  );
  // Denied tools: synthesize an error output instead of executing — the model
  // sees the refusal in context, acknowledges it, and the turn settles. The
  // seed pass below reads resumeOutputs and marks the part output-available,
  // so the inline card lands on a denied state rather than hanging forever.
  const deniedToolCallIds = new Set<string>();
  for (const p of respondedParts) {
    if ((p as { approval?: { approved?: boolean } }).approval?.approved === false) {
      deniedToolCallIds.add(p.toolCallId);
      resumeOutputs.set(p.toolCallId, {
        error: "The user declined this action. Do not retry it.",
      });
    }
  }
  // Set when the generation controller is created (inside the stream execute);
  // executeApprovedTools runs in the backgroundServe prelude, i.e. AFTER that,
  // so the closure is populated by the time subagents read it.
  let generationSignal: AbortSignal | undefined;
  // The full turn tool set, assigned after `tools` is built — the resume
  // prelude's fallback executor for gated tools without a manual entry.
  let resumeToolSet: Record<string, any> | undefined;
  /** Execute the approved tools once, streaming orchestration progress through
   * `emitChunk` (live card) and filling resumeOutputs for the model pass. */
  const executeApprovedTools = async (
    emitChunk: (chunk: Record<string, unknown>) => void,
  ) => {
    if (pendingExecParts.length === 0) return;
    const manualTools: Record<string, any> = {
      ...(body.webFetch !== false ? { webFetch: webFetch({} as never) } : {}),
      ...(process.env.ENABLE_WEB_SEARCH !== "0" ? { webSearch: webSearch() } : {}),
      // createDocument is approval-gated whenever TOOL_APPROVAL_RULES is set
      // (its low-risk auto-approve only fires with rules unset). On resume the
      // SDK never re-invokes it, so without this entry the approved call never
      // executed — the card hung on "Writing…" forever and no document was
      // persisted (X4.2, 2026-09-05). Its data-* parts flow through emitChunk
      // to the live client + replay; the accumulator ignores them by design
      // (the client assembles + persists the document itself on data-finish).
      ...(process.env.ENABLE_ARTIFACTS === "1"
        ? {
            createDocument: createDocument({
              dataStream: {
                write: (chunk: unknown) => emitChunk(chunk as Record<string, unknown>),
              } as never,
              modelId,
              userId: userId ?? DEV_USER_ID,
            }),
          }
        : {}),
      ...(process.env.LEOPARD_MULTI_AGENTS === "1"
        ? agentsTools({
            // LIVE writer: orchestration snapshots flow straight into the
            // open resume stream so the card updates per agent transition.
            dataStream: { write: (chunk: unknown) => emitChunk(chunk as Record<string, unknown>) } as never,
            userId: userId ?? DEV_USER_ID,
            abortSignal: generationSignal,
          })
        : {}),
    };
    for (const p of pendingExecParts) {
      const toolName = p.toolName ?? String(p.type).slice(5);
      // askUser: the "output" is the user's chosen option, which the client
      // already set on the part before resuming — don't re-run the stub
      // execute (it returns {answered:false}). Fold the choice in as the
      // result so the model sees it.
      if (toolName === "askUser") {
        const out = (p as { output?: unknown }).output ?? {
          answer: (p as { approval?: { reason?: string } }).approval?.reason,
        };
        resumeOutputs.set(p.toolCallId, out);
        emitChunk({ type: "tool-output-available", toolCallId: p.toolCallId, output: out });
        continue;
      }
      // manualTools first (they stream progress through emitChunk); the full
      // turn tool set is the fallback so a gated tool with no manual entry
      // (e.g. research_deep) still executes on resume — skipping it left the
      // seeded part outputless and crashed the client's MissingToolResults
      // validator (2026-10-11 live repro: askUser → research_deep chain).
      const def = manualTools[toolName] ?? resumeToolSet?.[toolName];
      if (!def?.execute) {
        // No executor anywhere — still must not leave the part outputless:
        // close it with an error so the client + history stay consistent.
        const out = { error: `Tool ${toolName} is unavailable in this deployment.` };
        resumeOutputs.set(p.toolCallId, out);
        emitChunk({ type: "tool-output-available", toolCallId: p.toolCallId, output: out });
        continue;
      }
      try {
        const output = await def.execute(p.input ?? {}, { toolCallId: p.toolCallId, messages: [] });
        resumeOutputs.set(p.toolCallId, output);
        // Persist + render the result: folds into the seeded tool part (card
        // settles live) and lands in the accumulator for the final row.
        emitChunk({ type: "tool-output-available", toolCallId: p.toolCallId, output });
      } catch (e) {
        resumeOutputs.set(p.toolCallId, {
          error: e instanceof Error ? e.message : String(e),
        });
        emitChunk({
          type: "tool-output-available",
          toolCallId: p.toolCallId,
          output: { error: e instanceof Error ? e.message : String(e) },
        });
      }
    }
  };
  let modelMessages: Awaited<ReturnType<typeof convertToModelMessages>> | undefined;
  let compactedSummary: string | undefined;
  let didFold = false;
  let messagesForConvert: typeof messages = messages;
  const buildModelMessages = async (historyBudgetTokens: number) => {
  messagesForConvert = messages.map((m) => {
    if (m.role !== "assistant" || !Array.isArray(m.parts)) return m;
    const parts = dedupeToolParts(
      (m.parts as Array<Record<string, any>>)
        // approval scaffolding is not model content — never convert it
        .filter((p) => p?.type !== "tool-approval-request" && p?.type !== "tool-approval-response")
        .map((p) => settleResumeToolPart(p, resumeOutputs)),
    );
    return { ...m, parts };
  }) as typeof messages;
  const applyContextWindow = async (historyBudgetTokens: number) => {
    const summary = chatContext?.summary?.trim();
    const watermark = chatContext?.summarizedThroughId;
    const window = resolveLiveWindow(
      messagesForConvert as unknown as ContextMessage[],
      watermark,
    );
    const previousSummary = window.watermarkValid ? summary : undefined;
    const cleared = clearToolOutputs(window.live, CONTEXT_KEEP_TOOL_OUTPUTS);
    const plan = planFold(
      cleared,
      historyBudgetTokens,
      estimateContextTokens,
      CONTEXT_RESERVE_TAIL,
    );
    let liveMessages = cleared as unknown as typeof messages;
    if (plan.viable && plan.folded.length > 0) {
      const source = buildSummarySource(previousSummary, plan.summaryParts);
      const foldedSummary =
        (await summarizeForContext(source)) ??
        extractiveSummary(previousSummary, plan.summaryParts);
      if (foldedSummary) {
        compactedSummary = clampSummary(foldedSummary);
        liveMessages = plan.keep as unknown as typeof messages;
        const through = plan.folded[plan.folded.length - 1]?.id;
        await saveChatSummary({
          chatId: realChatId,
          userId: userId ?? DEV_USER_ID,
          summary: compactedSummary,
          summarizedThroughId: through,
        });
        didFold = true;
      }
    } else {
      compactedSummary = previousSummary;
    }
    messagesForConvert = liveMessages;
  };
  await applyContextWindow(historyBudgetTokens);
  // A crashed/abandoned turn can leave approval-requested tool parts in the
  // wire history (no decision, no result). Without ignoreIncompleteToolCalls
  // the SDK throws MissingToolResultsError mid-convert and EVERY later prompt
  // in the chat 400s forever (the bricked-chat loop, 2026-10-11). Dropping
  // the incomplete call is safe: the orphan purge below handles the rest.
  modelMessages = await convertToModelMessages(
    hoistFilePartsToLastUser(labelFileAttachments(messagesForConvert)) as typeof messagesForConvert,
    {
      ignoreIncompleteToolCalls: true,
    },
  );
  // Orphan tool-call purge: terminated turns can persist an assistant
  // tool-call whose result never arrived; re-sending it 400s with "Tool
  // result is missing for tool call …" and the chat is bricked (2026-09-01).
  {
    const answered = new Set<string>();
    // Approval responses answer a tool call too, via approvalId → the
    // approval-request part's toolCallId. Without this the purge below dropped
    // a resume's tool-call (its result only lands after execution) and the SDK
    // threw "Tool call not found for approval request" — killing every
    // approval-resume (2026-09-04).
    const approvalToCall = new Map<string, string>();
    for (const m of modelMessages) {
      if (m.role !== "assistant" || typeof m.content === "string") continue;
      for (const part of m.content as Array<{ type: string; approvalId?: string; toolCallId?: string }>) {
        if (part.type === "tool-approval-request" && part.approvalId && part.toolCallId) {
          approvalToCall.set(part.approvalId, part.toolCallId);
        }
      }
    }
    for (const m of modelMessages) {
      if (m.role !== "tool") continue;
      const parts = (m.content ?? []) as Array<{ type: string; toolCallId?: string; approvalId?: string }>;
      for (const part of parts) {
        if (part.type === "tool-result" && part.toolCallId) answered.add(part.toolCallId);
        if (part.type === "tool-approval-response" && part.approvalId) {
          const tc = approvalToCall.get(part.approvalId);
          if (tc) answered.add(tc);
        }
      }
    }
    // GAP C (2026-10-10): a STILL-PENDING approval-requested call must survive
    // the purge — its approval-request part is the gate, and stripping the
    // tool-call means the resumed model never sees the second gated call (the
    // user answered card #1; card #2 was silently dropped). Only truly dead
    // calls (no result AND no pending approval) are orphans. approvalToCall
    // holds every approval-requested callId (whether or not a response landed),
    // so reverse it into a set.
    const gatedCallIds = new Set(approvalToCall.values());
    for (const id of gatedCallIds) answered.add(id);
    modelMessages = (modelMessages as Array<{ role: string; content: unknown }>).flatMap(
      (m) => {
        if (m.role !== "assistant" || typeof m.content === "string") return [m];
        const content = (
          m.content as Array<{ type: string; toolCallId?: string }>
        ).filter(
          (part) =>
            part.type !== "tool-call" ||
            !part.toolCallId ||
            answered.has(part.toolCallId),
        );
        return content.length === 0 ? [] : [{ ...m, content }];
      },
    ) as typeof modelMessages;
    // NIM rejects tool_calls missing `arguments` with a 400 that kills the
    // whole turn ("missing field `arguments`", 2026-09-07 — a persisted
    // approval-pending tool part can carry no input). Default empty input.
    for (const m of modelMessages as Array<{ role: string; content: unknown }>) {
      if (m.role !== "assistant" || !Array.isArray(m.content)) continue;
      for (const part of m.content as Array<{ type: string; input?: unknown }>) {
        if (part.type === "tool-call" && part.input == null) part.input = {};
      }
    }
  }
  // Φ-latency · T4 + T1 (see helpers above). Applied AFTER the context window
  // pass so they hold on every path: (T4) drop reasoning-only/empty assistant
  // rows — a force-settled max-effort think that never reached a text answer
  // leaves one in history and the recurring NIM 400 "Empty content is not
  // allowed for assistant messages" blocks every later turn — and (T1) bound
  // input prefill to a token budget, the model-speed-independent latency
  // driver on long chats.
  modelMessages = modelMessages.filter(hasModelWorthyAssistantContent);
  modelMessages = trimModelMessagesToBudget(
    modelMessages,
    historyBudgetTokens,
  );
  };

  // 8. Title gen: driven by the PERSISTED title, not the message shape — a
  //    missed or empty title is retried on any later turn (see titleForTurn).
  const titlePromise = titleForTurn({
    chatId: realChatId,
    userId: userId ?? DEV_USER_ID,
    messages,
  });
  const titleOutcome = titlePromise.then(
    (title) => ({ title }),
    (e) => {
      console.warn("[title] generation failed:", String(e).slice(0, 300));
      return { title: null as string | null };
    },
  );
  let titlePersisted = false;
  const persistTitleOnce = async (title: string) => {
    if (titlePersisted) return;
    titlePersisted = true;
    await persistChatTitle({
      chatId: realChatId,
      userId: userId ?? DEV_USER_ID,
      title,
    });
  };
  after(async () => {
    const { title } = await titleOutcome;
    if (!title) return;
    console.log("[title] generated:", title, "for chat", realChatId);
    await persistTitleOnce(title);
  });

  // 8b. Latest question text → drives auto-skill injection (diagram-clarity when
  //     the user asks for a diagram, math-typeset when asking for math).
  const promptContext = lastUserMessage(messages)?.parts
    ?.map((p) => (p.type === "text" ? p.text : ""))
    .join(" ");

  // 8c. Resumable-stream re-attach (x-resumable-stream-id). The detached
  //     generation keeps running after the client disconnects; a reloaded page
  //     can re-attach to the LIVE SSE instead of relying on Convex polling
  //     patches. The stream id IS the assistant row id this turn will persist
  //     under: the client records it (sessionStorage, per chat) from this
  //     response header, then on remount GETs /api/chat/[chatId]/stream, which
  //     re-subscribes to the in-process generation bus (server-generation).
  //     Minted HERE (before the response headers are sent) because the id is
  //     otherwise only known inside the stream execute. Approval-RESUME posts
  //     resolve their row id via the pendingRow poll INSIDE execute, so they
  //     emit no header — the client keeps the entry from the original send
  //     (same row id either way).
  const isApprovalResumeEarly = approvalMsgEarly != null;
  const resumableStreamId = generateId();

  // The id the "start" chunk carries decides which bubble the client keeps
  // writing into: the SDK overwrites its streaming message id with the chunk's
  // id, and a mismatch makes it PUSH a second bubble. An approval resume
  // continues the assistant message the client already holds, so the stream
  // must announce THAT id. The wire's trailing assistant message IS the
  // client's bubble (same array the SDK posted), so its id is the one to
  // reuse. Every other turn gets a fresh id, as before.
  const resumeMessageId = approvalMsgEarly?.id;

  // 9. Build the UIMessage stream.
  const stream = createUIMessageStream({
      // TEMP-DBG: catch any error from streamText + merge so we see the actual
    execute: async ({ writer: dataStream }) => {
      // TEMP-DBG: catch any error from streamText + merge so we see the actual
      // upstream stack. The createUIMessageStream onError only catches errors
      // INSIDE the stream iteration; throws from streamText() or merge() bubble
      // to Next.js as 500. We need to know what's being thrown.
      // Φ10/#3 — assistant reply id + its abort controller, created BEFORE the
      // streamText call so (a) the signal can be wired in (review M1: abort =
      // deliberate stop or settle timeout, never reload), and (b) the id the
      // route broadcasts matches what backgroundServe persists. unregister on
      // settle is handled inside backgroundServe's done().finally().
      // Φ-approval-resume: an Allow/Deny resend arrives as a new POST whose LAST
      // message is the assistant row carrying a `state:"approval-responded"` tool
      // part. Reuse that message's id so the server-side persistence UPSERTS the
      // same row (a fresh id would dup the bubble via the client's live-mirror)
      // and the SDK's streamText continues the paused tool call from history.
      const lastWire = messages[messages.length - 1];
      // Approval-resume: find the wire message carrying the decision — the tool
      // part flips to state "approval-responded" (or a bare tool-approval-response
      // part rides along). Reuse THAT message's id so persistence upserts the
      // same assistant row (a fresh id duplicates the bubble via the mirror).
      // Same staleness gate as approvalMsgEarly above: only a trailing
      // approval-carrying assistant row makes this request a resume.
      const approvalMsg = hasApprovalDecision(lastWire) ? lastWire : undefined;
      const isApprovalResume = !!approvalMsg;
      // Tools the user DENIED this turn — hoisted to the execute scope so the
      // backgroundServe call can hand them to the hold path (auto-denied
      // retries must not park the turn as approval-requested).
      const deniedThisTurn: Set<string> = new Set(
        ((approvalMsg?.parts ?? []) as Array<Record<string, unknown>>)
          .filter(
            (p) =>
              typeof p?.type === "string" &&
              (p.type.startsWith("tool-") || p.type === "dynamic-tool") &&
              (p as { state?: string }).state === "approval-responded" &&
              (p as { approval?: { approved?: boolean } }).approval?.approved === false,
          )
          .map((p) => {
            const part = p as { toolName?: string; type?: string };
            if (part.toolName) return part.toolName;
            const t = part.type ?? "";
            return t.startsWith("tool-") &&
              t !== "tool-approval-request" &&
              t !== "tool-approval-response"
              ? t.slice(5)
              : undefined;
          })
          .filter((n): n is string => typeof n === "string" && n.length > 0),
      );
      // The wire id is the CLIENT's message id, which can diverge from the
      // persisted row's id (server assigns assistant ids mid-stream). Anchor the
      // resumed generation to the actual persisted row holding the pending
      // approval — otherwise the old row stays stuck at "approval-requested"
      // (live Allow/Deny card on every reload) and the turn forks into two rows.
      // Race: the client clicks Allow from the LIVE-STREAM card, so the resume
      // POST can land before the server's throttled approval-requested patch
      // commits. Poll briefly before giving up on the anchor.
      let pendingRow: Awaited<ReturnType<typeof resolvePendingApprovalRowId>> = null;
      for (let attempt = 0; isApprovalResume && attempt < 6; attempt++) {
        pendingRow = await resolvePendingApprovalRowId({
          chatId: realChatId,
          userId: userId ?? DEV_USER_ID,
        });
        if (pendingRow) break;
        await new Promise((r) => setTimeout(r, 400));
      }
      console.log(
        `[approval-resume] detected: ${isApprovalResume} rowId: ${pendingRow?.id ?? "null"} seedParts: ${pendingRow?.parts?.length ?? 0}`,
      );
      // Anchor-miss on a resume must NOT kill the turn. The client already
      // carries the decision (approval-responded) and the prelude executes the
      // approved tool from the WIRE parts, so the anchor row is only needed to
      // (a) pick the assistant row id and (b) seed the persisted parts. When it
      // is gone (the turn settled before the decision landed) the old code
      // emitted a stream-level error chunk → the client painted the red "That
      // didn't go through" card and the chat looked broken even though the
      // previous response had succeeded (2026-10-27 live repro). Continue the
      // turn instead: seed from the client's own decision message and let the
      // history repair close the orphaned approval as a tool error.
      const anchorMissed = isApprovalResume && !pendingRow;
      if (anchorMissed) {
        console.warn(
          `[approval-resume] anchor missing — continuing on the wire message id`,
        );
      }
      // The client CONTINUES the same assistant message on a resume: the SDK
      // reuses that message's id for every resumed chunk (chat.ts
      // createStreamingUIMessageState keeps `lastMessage` when it is an
      // assistant row). The client adopted the server's row id via the
      // `data-assistant-id` chunk, so the wire id IS the persisted row id.
      // Falling back to it on an anchor miss keeps the resumed answer in the
      // SAME row — minting a fresh id forked the turn into two bubbles
      // (2026-10-09 repro: 3× gated webFetch → 6 assistant rows).
      const assistantId = pendingRow?.id ?? approvalMsg?.id ?? resumableStreamId;
      // Carry the persisted tool parts into the resumed generation: the row is
      // re-persisted from a fresh accumulator, so without the seed the tool card
      // vanishes on reload. Mark them approval-responded so the gate card does
      // not reappear in progressive patches before the output lands.
      // Seed ALL persisted parts (reasoning + text + tools), not just tools:
      // the pre-approval pass's reasoning was dropped on resume, so the
      // re-persisted row opened with the tool card and the first "Thought"
      // block vanished (2026-09-05 RCA). Tool entries still get state-patched
      // below; reasoning/text pass through untouched.
      // Anchor-miss: the persisted row is gone, so seed from the CLIENT's
      // decision message — it carries the same reasoning/text/tool parts the
      // row held, so the tool card survives the resume either way.
      const seedSource = pendingRow?.parts ?? approvalMsg?.parts ?? [];
      const seedToolParts = seedSource
        .filter(
          (p) =>
            typeof p?.type === "string" &&
            p.type !== "tool-approval-request" && // matches startsWith("tool-")! Seeding it dangles the resumed stream ("Tool call not found for approval request").
            p.type !== "tool-approval-response" &&
            (p.type.startsWith("tool-") ||
              p.type === "dynamic-tool" ||
              p.type === "reasoning" ||
              p.type === "text"),
        )
        .map((p) => {
          // Reasoning/text seeds pass through untouched — the state patch
          // below is tool-only.
          if (p.type === "reasoning" || p.type === "text") return p;
          const tcid = (p as { toolCallId?: string }).toolCallId ?? "";
          const out = resumeOutputs.get(tcid);
          // Denied calls render as DENIED (not "output-available" with an error
          // payload — that reads as if the fetch ran). 2026-09-05 QA.
          if (deniedToolCallIds.has(tcid)) {
            return { ...p, state: "output-denied", output: out };
          }
          // GAP C (2026-10-10): a tool the user answered executes/denies above.
          // A tool whose approval is STILL pending (the model gated TWO calls;
          // the user only answered the first) must NOT be flipped to
          // approval-responded — that buried card #2 under card #1's resume and
          // left a perpetual "calling…" ghost on the completed turn. Pass the
          // untouched part through so the resumed stream can surface its own
          // AskCard for the still-unanswered call.
          if ((p as { state?: string }).state === "approval-requested") {
            return p;
          }
          // Tools already executed above land as output-available (card +
          // model both read the result); the rest stay approval-responded.
          return out !== undefined
            ? { ...p, state: "output-available", output: out }
            : { ...p, state: "approval-responded" };
        });
      // Approval-pause cleanup (2026-10-10): the PRE-approval generation is still
      // parked inside its paused SDK stream (approval-requested → no chunks → the
      // settle timer is disarmed while a decision is pending, so it would sit
      // FOREVER holding an upstream slot). The resume POST is the user's decision
      // — the old stream is dead weight. Abort it AND await its final write
      // before the resumed generation's first write lands: without the await the
      // old finalizePartial could supersede the resume's progressive patch on the
      // shared row and resurrect the stale approval-requested state.
      if (isApprovalResume) {
        try {
          await abortAndSettle(assistantId);
        } catch {}
      }
      const genCtrl = createGenerationController(assistantId, realChatId);
      generationSignal = genCtrl.signal;
      // Declared OUTSIDE the try (its catch rethrows on streamText construction
      // errors) so the retry factory stays visible to backgroundServe below.
      let buildStream: (() => any) | null = null;
      // Lookups used so far this turn. prepareStep counts them and withdraws
      // the lookup tools once the budget is spent, so the next step has to
      // write the answer instead of fetching again.
      let lookupsUsed = 0;
      // Per-turn lookup accounting, shared by the stop condition and the tool
      // filter below. `spent` flips once the budget is used up.
      // Φ-fallback (P1.2) · cross-model failover. AI SDK v7 has no native
      // cross-model dispatch (customProvider fallbackProvider is interface
      // inheritance, not error failover — see lib/ai/fallback.ts). The
      // backgroundServe retry loop builds a FRESH streamText per attempt, so
      // each call to buildStream advances to the next id in an ordered
      // allow-list (requested → best candidate). Escalation only on a
      // content-free HARD failure (isFallbackableErrorText); auth/rate-limit
      // errors stop instead of burning a reshot candidate. Declared OUTSIDE the
      // try so the retry factory + model recorder stay visible to the
      // backgroundServe call below; the image/video branches earlier already
      // excluded gen models from reaching here.
      const fallbackModels = buildFallbackModelChain(modelId, { max: 2 });
      let attemptIndex = 0;
      let actualModel = modelId;
      // MCP connects ONCE per request (before the retry factory) so a retry
      // never re-spawns child processes/sessions; released after the turn.
      const mcpHandle = await loadMcpTools(
        await listUserMcpServers(userId ?? DEV_USER_ID),
      );
      try {
        // webFetch + webSearch are CORE tools — hardcoded ON (operator
        // 2026-09-05: env gates silently broke "go fetch this" asks; and a
        // failed fetch with no search fallback made the model conclude things
        // "don't exist"). webSearch is keyless DuckDuckGo. The user can
        // retract fetch per-send from the composer + menu (`webFetch:false`);
        // ENABLE_WEB_SEARCH=0 disables search explicitly if ever needed.
        const webFetchEnabled = body.webFetch !== false;
        const webSearchEnabled = process.env.ENABLE_WEB_SEARCH !== "0";
        // LEOPARD MCP — operator-configured external tool servers (http/sse/
        // stdio). Fail-closed: LEOPARD_MCP_SERVERS unset → no MCP at all. A
        // broken server is logged + skipped; healthy ones contribute tools.
        // MCP tools keep the `mcp__server__tool` prefix (docs agent-sdk__mcp
        // naming) so approval rules (`^mcp__=deny`), the per-tool ask/deny gate,
        // and the audit trail all scope them cleanly.
        const mcpHasTools = mcpHandle.toolNames.length > 0;
        // Φ-docs · per-user memory loop. LEOPARD_MEMORY=1 → give the model
        // remember / listMemories / forgetById over the user's Convex-backed
        // long-term facts (injected into the system prompt on every turn).
        const memEnabled = process.env.LEOPARD_MEMORY === "1";
        const memUserId = userId ?? DEV_USER_ID;
        // Φ-docs · deep-research — LEOPARD_DEEP_RESEARCH=1 gives the model a
        // detached multi-source research worker (lib/ai/research/worker). It
        // shares the chat model + Tavily; spawn is fire-and-forget (jobId back,
        // report later in the research panel).
        const researchEnabled = process.env.LEOPARD_DEEP_RESEARCH === "1";
        // Φ-multi-agent — LEOPARD_MULTI_AGENTS=1 gives the master model a
        // spawn_agents tool: named subagents run headless on the utility model
        // (lib/ai/agents/orchestrator), stream data-orchestration snapshots for
        // the inline AgentRunCard, and return compacted outputs the master
        // synthesizes. NOT low-risk — gates behind the AskCard.
        const multiAgentsEnabled = process.env.LEOPARD_MULTI_AGENTS === "1";
        // Φ6: createDocument — the downloadable-file tool. Gate consistent with
        // the other server tools: ENABLE_ARTIFACTS=1 (the flag the client uses
        // to decide whether artifact/file cards render). The tool needs the
        // dataStream writer (to stream the assembled doc) + the resolved model.
        const artifactsEnabled = process.env.ENABLE_ARTIFACTS === "1";
        const tools = {
          ...(webFetchEnabled ? { webFetch: webFetch({ dataStream }) } : {}),
          ...(webSearchEnabled ? { webSearch: webSearch() } : {}),
          // askUser: the model's structured clarifying-question tool — approval
          // -gated (the card shows options; the choice rides the resume as the
          // output). Always available; the prompt limits it to real forks.
          askUser: askUser(),
          ...(memEnabled ? memoryTools({ userId: memUserId }) : {}),
          ...(researchEnabled ? researchTools({ userId: memUserId, modelId }) : {}),
          ...(multiAgentsEnabled
            ? agentsTools({ dataStream, userId: memUserId, abortSignal: genCtrl.signal })
            : {}),
          ...(artifactsEnabled
            ? { createDocument: createDocument({ dataStream, modelId, userId: userId ?? DEV_USER_ID }) }
            : {}),
          // Generative UI: render interactive widgets inline in chat. No
          // approval gate — rendering is read-only, not a side effect.
          renderWidget: renderWidget(),
          presentUI: presentUI(),
          ...mcpHandle.tools,
        };
        resumeToolSet = tools;
        // renderWidget is always available — generative UI needs no gate.
        // supportsTools must include it or the tools object never reaches
        // streamText (the model then says "renderWidget is not available").
        const supportsTools =
          webFetchEnabled ||
          webSearchEnabled ||
          memEnabled ||
          researchEnabled ||
          multiAgentsEnabled ||
          artifactsEnabled ||
          mcpHasTools ||
          true; // renderWidget is always on
        // Φ-docs · recall injection — the user's stored facts ride into the
        // system prompt each turn (listUserMemories returns [] when the admin
        // client or storage is unavailable; memory is additive, never fatal).
        // Φ-semantic: LEOPARD_SEMANTIC_MEMORY=1 reranks recall by similarity to
        // the current question (pinned first, others by cosine desc) so the
        // prompt-bound slice surfaces the most relevant facts — no vector DB
        // (embeddings stored on the row; brute-force cosine over the set).
        const memories = memEnabled
          ? process.env.LEOPARD_SEMANTIC_MEMORY === "1"
            ? await semanticRankMemories({ userId: memUserId, query: promptContext ?? "" })
            : await listUserMemories(memUserId)
          : undefined;

        // Sprint 2 — permission gating (deny→ask→allow). With
        // ENABLE_TOOL_APPROVAL=1, webFetch triggers a `tool-approval-request`
        // (client renders an AskCard → Allow/Deny → `tool-approval-response`
        // before the tool runs).
        //
        // Φ-docs (hooks/mcp): operator-declarative rules via TOOL_APPROVAL_RULES,
        // e.g. "webSearch=allow,webFetch=ask,^mcp__=deny" — per-tool regex
        // matchers with deny>allow>ask precedence (any deny vetoes). Global
        // TOOL_APPROVAL_POLICY (allow/deny/ask) remains; legacy default (ask)
        // still auto-approves the read-only webSearch. Rules unset → policy alone.
        const approvalEnabled = process.env.ENABLE_TOOL_APPROVAL === "1";
        const hadRules = process.env.TOOL_APPROVAL_RULES;
        const approvalRules = parseApprovalRules(hadRules);
        const approveAll =
          approvalEnabled && process.env.TOOL_APPROVAL_POLICY === "allow";
        const approveNone =
          approvalEnabled && process.env.TOOL_APPROVAL_POLICY === "deny";
        // Approval layer is active when tools are on + EITHER rules exist (their
        // deny veto must apply even under an otherwise-allow policy) OR the
        // legacy ask/deny policy is in effect.
        const approveOn =
          supportsTools && approvalEnabled && (approvalRules.length > 0 || !approveAll);

        // Φ-approval-resume: on a resume POST the user ALREADY decided — the
        // SDK re-invokes the tool and would ask AGAIN (the approval-request
        // part was never persisted, so the fresh gate also dangles the
        // live-mirror with an unknown toolCallId → "Tool call not found for
        // approval request"). Auto-approve exactly the tools the user just
        // decided on (2026-09-01).
        // APPROVED only (2026-09-06): the state filter alone also collected
        // DENIED tools — a denied webFetch then auto-approved the model's
        // silent retry in the same turn (executed with no second AskCard).
        // Resume auto-approve is keyed by TOOLCALLID, not name (2026-10-10
        // GAP A): a name-keyed set silently auto-approved a brand-new same-
        // name gated call on the resume turn (e.g. user allowed webFetch of
        // example.com, the model's retry of webFetch example.org ran with no
        // card). The SDK re-invokes the EXACT paused call by id; only that id
        // earns auto-approval. A same-name NEW call falls through to the
        // normal rule resolution (and shows its own AskCard).
        const resumedApprovedCallIds = new Set(
          (approvalMsg?.parts ?? [])
            .filter(
              (p) =>
                typeof p?.type === "string" &&
                (p.type.startsWith("tool-") || p.type === "dynamic-tool") &&
                (p as { state?: string }).state === "approval-responded" &&
                (p as { approval?: { approved?: boolean } }).approval
                  ?.approved !== false,
            )
            .map((p) => (p as { toolCallId?: string }).toolCallId)
            .filter((id): id is string => typeof id === "string" && id.length > 0),
        );
        // deniedThisTurn is hoisted to the execute scope (the hold path needs
        // it too) — see the approvalMsg declaration above.
        const toolApprovalDecision = (toolName: string | undefined, toolCallId?: string): "approved" | "denied" | "user-approval" => {
          if (toolName && deniedThisTurn.has(toolName)) return "denied";
          // GAP A (2026-10-10): auto-approve ONLY the exact call the user just
          // allowed (keyed by toolCallId) — a same-name NEW call on the resume
          // turn (the model's silent retry of a different URL) must NOT inherit
          // the approval; it falls through to the normal rules + shows its own
          // AskCard.
          if (isApprovalResume && toolCallId && resumedApprovedCallIds.has(toolCallId)) {
            return "approved";
          }
          const d = resolveApproval(
            toolName ?? "",
            approvalRules,
            approveNone ? "deny" : approveAll ? "allow" : "ask",
          );
          // Φ-docs · low-risk tools auto-approve unless the operator's rules
          // EXPLICITLY deny them. Low-risk = read-only network + content tools
          // the user already invoked by asking, whose result lands only in their
          // own chat (webFetch/webSearch read the web; createDocument generates
          // an in-chat artifact), plus the user's own reversible recall store /
          // a read-only background search (memory_/research_).
          //
          // BUGFIX (tool-approval freeze): these used to return "user-approval"
          // under the default ask policy, but the detached backgroundServe drain
          // has no resume path for the client's tool-approval-response — the SDK
          // paused the stream, the card never resolved, and the model response
          // froze until the settle timeout. Auto-approving read-only/content
          // tools removes the freeze on the common path; genuinely risky MCP
          // tools still gate behind the AskCard.
          const lowRiskTool =
            (toolName ?? "").startsWith("memory_") ||
            (toolName ?? "").startsWith("research_") ||
            toolName === "webFetch" ||
            toolName === "webSearch" ||
            toolName === "createDocument" ||
            toolName === "renderWidget" ||
            toolName === "presentUI";
          let decision: "approved" | "denied" | "user-approval" =
            d.mode === "allow" ? "approved" : d.mode === "deny" ? "denied" : "user-approval";
          // Auto-approve low-risk tools ONLY under the bare default (no operator
          // rules). An explicit TOOL_APPROVAL_RULES entry (e.g. webFetch=ask)
          // must win — else the AskCard can never surface and the gate is theatre.
          // renderWidget is ALWAYS auto-approved — rendering a widget is not a
          // side effect and the approval card would freeze the turn (the SDK
          // ends the stream on an unresolved approval, and the resume path for
          // a read-only render is unnecessary complexity).
          if (toolName === "renderWidget" || toolName === "presentUI" || (lowRiskTool && approvalRules.length === 0 && d.mode !== "deny")) {
            decision = "approved";
          }
          // Φ-docs: append the gate decision to the enterprise tool-audit trail
          // (who/what-tool/when/was-it-approved). Fire-and-forget; a failed
          // write is logged, never fatal to the stream.
          void recordAudit({
            assistantId,
            chatId: realChatId,
            userId: userId ?? DEV_USER_ID,
            event: "approval",
            toolName: toolName ?? "",
            decision,
            reason: d.reason,
          });
          return decision;
        };

        buildStream = async () => {
          const attemptModel = fallbackModels[Math.min(attemptIndex, fallbackModels.length - 1)];
          attemptIndex += 1;
          actualModel = attemptModel;
          const attemptCfg = getModelById(attemptModel);
          const instructions = systemPrompt({
            requestHints: {},
            supportsTools,
            availableTools: Object.keys(tools),
            context: promptContext,
            memories,
            // Client-selected skill bodies (permanent library + local "+" skills).
            // Bounded server-side; rendered as ## Instructions blocks.
            skills: body.skills
              ?.filter((s) => typeof s === "string" && s.trim().length > 0)
              .slice(0, 20),
            // Φ-docs · output style (addon A): per-turn override wins, else the
            // LEOPARD_OUTPUT_STYLE env default; sanitized in output-styles.ts.
            styleDirective: resolveOutputStyleDirective({ style: body.styleRequested }),
            chatContext: [notesBlock(chatContext?.notes), summaryBlock(compactedSummary)]
              .filter(Boolean)
              .join("\n\n"),
          });
          const historyBudgetTokens = getHistoryBudget(
            attemptCfg?.contextWindow ?? modelConfig?.contextWindow ?? 128_000,
            fixedOverheadTokens(instructions, tools),
            responseTokenReserve,
          );
          if (!modelMessages) await buildModelMessages(historyBudgetTokens);
          // Vision gating applies per ATTEMPT (fallback may escalate to a VLM
          // that legitimately accepts the images). Text-only models must never
          // receive image/video file parts from earlier turns — NIM/vLLM throws
          // "multimodal data but multimodal processing is not enabled" and the
          // turn dies (QA M3).
          const attemptAccepted = attemptCfg?.supportsVision
            ? (attemptCfg.visionModalities ?? ["image"])
            : ([] as ("image" | "video")[]);
          const attemptMessages = stripUnsupportedFileParts(
            modelMessages!,
            attemptAccepted,
          );
          return streamText({
        model: getLanguageModel(attemptModel),
        // Φ10/#3 — aborts only on deliberate stop / settle-timeout, NOT on the
        // request signal (reload/close must let the detached generation finish).
        // Tool streams inherit this controller, so a reload mid-webFetch no longer
        // tears down the in-flight fetch (review M2); an explicit stop does.
        abortSignal: genCtrl.signal,
        // `supportsTools` gates the artifact-style prompt block in prompts.ts.
        // With only webFetch active (no createDocument client), we pass the
        // canonical web-fetch prompt semantics — prompt.ts owns the wording.
        // AI SDK v7: `system` → `instructions`.
        instructions,
        messages: attemptMessages,
        // Cap output tokens — NIM rejects chat completions with no explicit
        // `max_tokens` (returns "Internal server error" / HTTP 500) since
        // 2026-07. Tiered by reasoning level (operator 2026-09-06): lower
        // efforts get smaller caps so cheap turns can't balloon; high/max
        // keep headroom for long think+answer runs. AI SDK v6 streams use
        // `maxOutputTokens` (NOT `maxTokens`).
        maxOutputTokens: responseTokenReserve,
        // Φ-docs · per-turn cost/latency/tool observability (P2.4 feeder).
        // recordInputs/outputs:false still emits the usage/latency/tool-call
        // events (it only drops payloads) — cost estimate + latency + tool list
        // logged per LLM call; the usage ROW stays owned by backgroundServe's
        // committed-turn recordUsage (no double-count, no failed-attempt rows).
        telemetry: {
          functionId: "chat-turn",
          recordInputs: false,
          recordOutputs: false,
          integrations: [
            chatUsageTelemetry({ chatId: realChatId, userId: userId ?? DEV_USER_ID }),
          ],
        },
        providerOptions: {
          ...(attemptCfg?.gatewayOrder && {
            gateway: { order: attemptCfg.gatewayOrder },
          }),
          ...nimReasoningProviderOptions(
            attemptCfg,
            resolveLevelFor(attemptCfg?.reasoningConfig, requestedLevel),
          ),
        },
        ...(supportsTools && {
          // Every tool stays registered on a resume. The prelude already ran
          // the approved call and buildModelMessages folds its result in as a
          // tool-result, which is what stops the SDK from executing it twice —
          // removing the tool from the map instead made a SECOND call to the
          // same tool (new toolCallId) unparseable, and the SDK answered
          // "Model tried to call unavailable tool 'webFetch'" (2026-10-27 live).
          // A same-name NEW call now falls through to the normal approval
          // rules and shows its own AskCard (GAP A).
          tools,
          // Salvage Hermes-DSL / mangled spawn_agents inputs from weaker
          // master models instead of erroring the whole turn (2026-09-01).
          repairToolCall,
          // 2026-09-01: was stepCountIs(3) — a 3-tool burst (even all-failed)
          // ate the whole turn and the reply terminated with NO synthesis.
          // 8 leaves room for search→fetch→retry bursts + the final text step.
          // Lookup budget (2026-10-20). stepCountIs alone counts every step, so
          // a wandering model burned all 8 on fetches and the turn ended with
          // no answer at all — 5 fetch rounds across 4 domains, zero text
          // parts. prepareStep (below) withdraws the lookup tools once the
          // budget is spent, which leaves exactly one guaranteed synthesis
          // step; this condition is the backstop for a model that ignores it.
          prepareStep: ({ steps, instructions }) => {
            let n = 0;
            for (const step of (steps ?? []) as Array<{
              staticToolCalls?: Array<{ toolName?: unknown }>;
            }>) {
              for (const call of step?.staticToolCalls ?? []) {
                if (LOOKUP_TOOLS.includes(String(call?.toolName))) n += 1;
              }
            }
            lookupsUsed = n;
            // An invalid tool call (arguments failed the schema) is fed back
            // to the model as an error and the model gets another step. A
            // model that cannot fix the arguments re-issues the IDENTICAL
            // broken call until the step cap — eight failure cards, no
            // answer. Name the broken fields so it can adapt; if it repeats
            // the same call, tell it to answer in text instead.
            const retryDirective = toolRetryDirective(steps);
            const repeatDirective = repeatedToolCallDirective(steps);
            const synthesisDirective =
              n < MAX_LOOKUPS_PER_TURN ? null : SYNTHESIS_NUDGE;
            if (!retryDirective && !repeatDirective && !synthesisDirective) {
              return {};
            }
            // Budget spent: no tool calls at all this step. Withholding only
            // the lookup tools just moves the model to the next one
            // (2026-10-20: webFetch/webSearch withdrawn → research_deep, then
            // spawn_agents — both unbounded, both left the row at
            // status:streaming with zero text). toolChoice "none" removes the
            // Keep the tools AVAILABLE and instead append a hard synthesis
            // directive to the system prompt for this step.
            //
            // Why not toolChoice "none": with the tools removed, step-5-preview
            // emits tool-call syntax as prose instead of answering
            // (2026-10-20: "<invoke name=webFetch>…" as the entire reply,
            // fake-tool-syntax true, twice). Leaving them registered but
            // telling the model to write gives it a legal way to finish.
            return {
              instructions: [
                instructions,
                retryDirective,
                repeatDirective,
                synthesisDirective,
              ]
                .filter(Boolean)
                .join("\n\n"),
            };
          },
          stopWhen: stepCountIs(8),
        }),
        // Φ-docs: enterprise tool-execution audit. onToolExecutionEnd fires per
        // tool execution with toolCall (toolName/toolCallId/input) + toolOutput
        // (result, or `error` for a failed run). Append ONE ROW PER EXECUTED
        // TOOL with redacted+truncated input + output summary; failed runs are
        // flagged event:"tool-error". Approvals are audited separately in
        // toolApprovalDecision. Fire-and-forget — never fails the stream.
        onToolExecutionEnd: (event: any) => {
          try {
            const tc = event?.toolCall ?? {};
            const name = String(tc?.toolName ?? "");
            const input = tc?.input ?? tc?.args;
            const out = event?.toolOutput as Record<string, unknown> | undefined;
            const isErr = !!out && "error" in out;
            // Success envelope is {type:'tool-result', …, output}; failure is
            // {type:'tool-error', …, error}. Read the real field, not the
            // wrapper (the `fullOutput` shape doesn't exist in ai@7) — review F1.
            const value = isErr
              ? (out?.error ?? out)
              : out && "output" in out
                ? out.output
                : out;
            void recordAudit({
              assistantId,
              chatId: realChatId,
              userId: userId ?? DEV_USER_ID,
              event: isErr ? "tool-error" : "tool-execution",
              toolName: name,
              inputJson: scrubAuditField(input).slice(0, 2000),
              outputSummary: scrubAuditField(
                typeof value === "string" ? value : JSON.stringify(value ?? ""),
              ).slice(0, 4000),
            });
          } catch {
            /* audit is best-effort */
          }
        },
        // Sprint 2 / Φ-docs approval layer — delegating to the rules engine
        // (deny>allow>ask). Generic fn inspects the tool name; the typed param
        // is narrowed via the toolCall.
        ...(approveOn && {
          toolApproval: async ({
            toolCall,
          }: {
            toolCall?: { toolName?: string; toolCallId?: string };
          }) => toolApprovalDecision(toolCall?.toolName, toolCall?.toolCallId),
        }),
        });
        };
      } catch (err) {
        try {
          require("node:fs").appendFileSync(
            process.env.LEOPARD_DEBUG_LOG ?? "",
            new Date().toISOString() +
              " streamText_THROW msg=" +
              redact(String((err as Error)?.message ?? err)) +
              " stack=" +
              redact(String((err as Error)?.stack ?? "").slice(0, 4000)) +
              "\n",
          );
          console.error("[/api/chat] streamText_THROW_MSG=", (err as Error)?.message ?? "");
        } catch {}
        throw err;
      }

      // Φ10 / #3 — detached background generation. The streamText result is
      // handed to backgroundServe, which drives it to completion INDEPENDENT of
      // this HTTP request: it persists the assistant reply to Convex (progressive
      // `streaming` patches + a final `completed` patch) and broadcasts the live
      // UI-protocol chunks over an in-process bus. This SSE mirrors that bus to
      // the connected browser. If the page reloads/exits, the response aborts —
      // only this mirror stops; the detached task + model call + Convex writes
      // keep running, so the reply completes and is there on remount.
      const gen = backgroundServe({
        // Retry = a FRESH streamText per attempt (only fires when nothing
        // committed yet → no duplicate tool runs; docs/errors.md idempotency).
        streamFactory: buildStream! as () => Promise<any>,
        // P1.2: one attempt per model in the fallback chain; record the model
        // that ACTUALLY served; only escalate on a hard/transient error (not
        // 4xx/auth/rate-limit — those fail on any candidate).
        maxAttempts: fallbackModels.length,
        modelProvider: () => actualModel,
        retryPredicate: isFallbackableErrorText,
        sendReasoning: isReasoningModel,
        reasoningLevel,
        assistantId,
        chatId: realChatId,
        userId: userId ?? DEV_USER_ID,
        model: modelId,
        seedToolParts,
        autoDeniedToolNames: deniedThisTurn,
        abortController: genCtrl,
        settleTimeoutMs: maxDuration * 1000,
        // Φ-approval-resume: run the approved tools AFTER the SSE opened and
        // the seeded tool parts went out (card live instantly) but BEFORE the
        // synthesis stream starts. Orchestration snapshots stream through the
        // same emit path, so the Subagents card updates per agent.
        prelude: pendingExecParts.length
          ? async (emitChunk) => {
              await executeApprovedTools(emitChunk);
            }
          : undefined,
      });
      // Title is fully DETACHED (fire-and-forget): a slow title-model call must
      // never hold the chat stream open — an awaited titlePromise here kept the
      // turn in `submitted`/`streaming` for MINUTES when the title endpoint
      // stalled (2026-09-02, 4.8-min title → client never saw `ready` until it
      // resolved). Persist is durable + server-side; the dataStream write is a
      // cosmetic fast-path that no-ops if the stream already closed.
      void titleOutcome.then(async ({ title }) => {
        if (!title) {
          console.log("[title] skipped — chat already titled");
          return;
        }
        console.log("[title] generated:", title, "for chat", realChatId);
        await persistTitleOnce(title);
        try {
          dataStream.write({ type: "data-chat-title", data: title });
        } catch {
          /* mirror already released — the durable write above is enough */
        }
      });

      const unsubGen = gen.subscribe((chunk) => {
        try {
          // Mirror each protocol chunk (text-delta/reasoning-*/finish/error/…) to
          // the browser. Failures mean the browser is gone → drop the mirror only.
          dataStream.write(chunk as never);
        } catch {
          /* detached generation continues regardless */
        }
      });


      // Broadcast a compaction notice when the route folded older history.
      if (didFold && compactedSummary) {
        try {
          dataStream.write({ type: "data-compaction", data: compactedSummary, transient: true });
        } catch {
          /* cosmetic — the model already ran on compacted history */
        }
      }

      // Keep this response open until the generation settles (so suspended SSE
      // flushes its buffered chunks), then release the mirror. The detached
      // task has already persisted by now, so release is safe even if the
      // browser closed mid-flight.
      try {
        await gen.done;
      } catch {
        /* the mirror may be gone; generation already persisted */
      }
      unsubGen();
      // Release MCP server connections (stdio child processes / http sessions).
      // Best-effort — a close failure must never surface as a route error.
      try {
        await mcpHandle.close();
      } catch {}
    },
    generateId: resumeMessageId ? () => resumeMessageId : generateId,
    onError: (error: unknown) => {
      try {
        require("node:fs").appendFileSync(
          process.env.LEOPARD_DEBUG_LOG ?? "",
          new Date().toISOString() +
            " ROUTE_onError model=" +
            errModel(error) +
            " msg=" +
            redact(errMessage(error)) +
            " stack=" +
            redact(errStack(error).slice(0, 4000)) +
            "\n=====\n",
        );
      } catch {}
      // Map known upstream errors to user-safe strings; never leak internals.
      if (error instanceof Error) {
        if (error.message.includes("AI Gateway requires a valid credit card")) {
          return "AI Gateway requires a valid credit card on file. See your Vercel AI settings.";
        }
        if (/401|unauthorized|api key/i.test(error.message)) {
          return "The selected model's API key is not configured on the server.";
        }
      }
      console.error("[/api/chat] stream error:", error);
      return "Oops, an error occurred while generating the response.";
    },
  });

  // x-resumable-stream-id → see 8c above. Approval-resume posts resolve their
  // row id only inside the stream (pendingRow), so no header rides those.
  return createUIMessageStreamResponse({
    stream,
    headers: isApprovalResumeEarly
      ? undefined
      : { "x-resumable-stream-id": resumableStreamId },
  });
}
