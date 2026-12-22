// Server-side Convex client and the persistence calls the chat routes and tools use.

import { packParts } from "@/lib/chat/stored-parts";
import { ConvexHttpClient } from "convex/browser";
import { api, internal } from "@/convex/_generated/api";
import { MAX_MEMORIES } from "@/lib/ai/prompts";
import { EMBED_MODEL_DEFAULT, embedTexts, isSemanticMemoryEnabled, rankMemoriesByQuery } from "@/lib/ai/embeddings";
import type { HealthRow } from "@/lib/ai/model-status";
import { toConnectConfig, type McpConnectConfig, type McpServerInput, type McpToolPrefs } from "@/lib/mcp/format";
import type { McpCheck } from "@/lib/mcp/probe";

export type GenerationStatus = "streaming" | "completed";

function deployKey(url: string | undefined): string | undefined {
  const slug = url?.match(/^https:\/\/([^.]+)\.convex\.cloud/)?.[1];
  const candidates = [process.env.CONVEX_DEPLOY_KEY, process.env.CONVEX_DEPLOY_KEY_DEV].filter((k): k is string => !!k);
  if (!slug) return candidates[0];
  const key = candidates.find((k) => k.match(/^(?:prod|dev):([^|]+)\|/)?.[1] === slug);
  if (!key && candidates.length > 0) {
    logWarn(`no deploy key matches deployment "${slug}" — server-side persistence off (set CONVEX_DEPLOY_KEY_DEV for the dev deployment)`);
  }
  return key;
}

function adminClient(actingAs?: { subject: string; issuer: string }): ConvexHttpClient | null {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  const key = deployKey(url);
  if (!url || !key) return null;
  const client = new ConvexHttpClient(url);
  (client as unknown as { setAdminAuth: (key: string, identity?: unknown) => void }).setAdminAuth(key, actingAs);
  return client;
}

let _client: ConvexHttpClient | null = null;

export function convexClient(): ConvexHttpClient | null {
  return (_client ??= adminClient());
}

export function convexAs(userId: string): ConvexHttpClient | null {
  return adminClient({ subject: userId, issuer: "https://leopard.server" });
}

export async function persistAssistantRow(input: {
  chatId: string;
  userId: string;
  id: string;
  model?: string;
  parts: unknown[];
  status: GenerationStatus;
}): Promise<void> {
  const c = convexClient();
  if (!c) return; // no admin key configured → skip persistence (local dev fallback)
  const args = {
    chatId: input.chatId,
    userId: input.userId,
    id: input.id,
    model: input.model,
    parts: packParts(input.parts),
    status: input.status,
  } as never;
  await c.mutation(internal.messages.upsertAssistant as never, args);
}

export async function readModelHealth(): Promise<HealthRow[]> {
  const c = convexClient();
  if (!c) return [];
  try {
    return (await c.query(internal.health.latest as never, {} as never)) as HealthRow[];
  } catch (e) {
    console.warn("[health] read failed:", String(e).slice(0, 200));
    return [];
  }
}

export async function readDocument(id: string, userId: string): Promise<string | undefined> {
  try {
    const doc = await convexAs(userId)?.query(api.documents.getLatest, { id });
    return doc?.content;
  } catch (e) {
    console.warn("[document] read failed:", String(e).slice(0, 200));
    return undefined;
  }
}

export async function recordModelDown(modelId: string): Promise<void> {
  await convexClient()
    ?.mutation(internal.health.record as never, { modelId, ok: false, reason: "timeout", checkedAt: Date.now() } as never)
    .catch((e) => console.warn("[health] record failed:", String(e).slice(0, 200)));
}

export async function persistChatTitle(input: {
  chatId: string;
  userId: string;
  title: string;
}): Promise<void> {
  const c = convexClient();
  if (!c) {
    console.warn("[title] no convex admin client (NEXT_PUBLIC_CONVEX_URL / CONVEX_DEPLOY_KEY missing?)");
    return;
  }
  try {
    await c.mutation(internal.chats.setTitleIfUntitled as never, {
      chatId: input.chatId,
      userId: input.userId,
      title: input.title,
    } as never);
    console.log("[title] persisted:", input.title);
  } catch (e) {
    console.warn("[title] persist failed:", String(e).slice(0, 300));
  }
}

export async function readChatTitle(input: {
  chatId: string;
  userId: string;
}): Promise<string | null> {
  const c = convexAs(input.userId);
  if (!c) return null;
  try {
    const chat = (await c.query(api.chats.get as never, {
      chatId: input.chatId,
      userId: input.userId,
    } as never)) as { title?: string } | null;
    return chat?.title ?? null;
  } catch (e) {
    console.warn("[title] read failed:", String(e).slice(0, 300));
    return null;
  }
}

type UsageInput = {
  chatId: string;
  userId: string;
  model: string;
  provider?: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  durationMs?: number;
  estimatedCostUsd?: number;
};

export async function recordUsage(input: UsageInput): Promise<void> {
  const c = convexClient();
  if (!c) return; // no admin key → nothing to record
  try {
    await c.mutation(internal.usage.record as never, {
      chatId: input.chatId,
      userId: input.userId,
      model: input.model,
      provider: input.provider ?? undefined,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      totalTokens: input.totalTokens,
      durationMs: input.durationMs ?? undefined,
      estimatedCostUsd: input.estimatedCostUsd ?? undefined,
      ts: Date.now(),
    } as never);
  } catch (err) {
    logWarn("usage record failed", err);
  }
}

type AuditInput = {
  assistantId: string;
  chatId: string;
  userId: string;
  event: "approval" | "tool-execution" | "tool-error";
  toolName: string;
  decision?: string;
  reason?: string;
  inputJson?: string;
  outputSummary?: string;
};

export type ChatUsage = {
  count: number;
  totalTokens: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalDurationMs: number;
  estimatedCostUsd: number;
  rows: Array<{
    model: string;
    ts: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    durationMs?: number;
    estimatedCostUsd?: number;
  }>;
};

export async function listChatUsage(input: {
  userId: string;
  chatId: string;
}): Promise<ChatUsage | null> {
  const c = convexClient();
  if (!c) return null;
  try {
    return (await c.query(internal.usage.listForChat as never, {
      userId: input.userId,
      chatId: input.chatId,
    } as never)) as unknown as ChatUsage;
  } catch (err) {
    logWarn("usage readout failed", err);
    return null;
  }
}

export async function recordAudit(input: AuditInput): Promise<void> {
  const c = convexClient();
  if (!c) return; // no admin key → observability gap, not a failure
  try {
    await c.mutation(internal.audit.record as never, {
      assistantId: input.assistantId,
      chatId: input.chatId,
      userId: input.userId,
      event: input.event,
      toolName: input.toolName,
      decision: input.decision ?? undefined,
      reason: input.reason ?? undefined,
      inputJson: input.inputJson ?? undefined,
      outputSummary: input.outputSummary ?? undefined,
      ts: Date.now(),
    } as never);
  } catch (err) {
    logWarn("audit record failed", err);
  }
}

export type UserMemory = {
  id: string;
  text: string;
  pinned?: boolean;
  updatedAt: number;
  embedding?: number[];
  embedModel?: string;
};

type McpRow = McpServerInput & McpToolPrefs & { oauth?: string };

export function mcpOAuthSaver(userId: string, id: string) {
  return async (oauth: string, state?: string) => {
    const c = convexClient();
    if (!c) return;
    try {
      await c.mutation(internal.mcpServers.saveOAuth as never, { userId, id, oauth, state } as never);
    } catch (err) {
      logWarn("mcp sign-in save failed", err);
    }
  };
}

function withSignIn(userId: string, id: string, row: McpRow): McpConnectConfig {
  const config = toConnectConfig(row);
  return config.type !== "stdio" && row.oauth ? { ...config, oauth: { data: row.oauth, save: mcpOAuthSaver(userId, id) } } : config;
}

export async function findMcpOAuthState(state: string): Promise<{ userId: string; id: string } | null> {
  const c = convexClient();
  if (!c) return null;
  try {
    return (await c.query(internal.mcpServers.findOAuthState as never, { state } as never)) as { userId: string; id: string } | null;
  } catch {
    return null;
  }
}

export async function listUserMcpServers(userId: string): Promise<McpConnectConfig[]> {
  const c = convexClient();
  if (!c) return [];
  try {
    const rows = (await c.query(internal.mcpServers.listEnabledForUser as never, { userId } as never)) as Array<McpRow & { id: string }>;
    return rows.map((row) => withSignIn(userId, row.id, row));
  } catch (err) {
    logWarn("mcp config recall failed", err);
    return [];
  }
}

export async function getUserMcpServer(userId: string, id: string): Promise<McpConnectConfig | null> {
  const c = convexClient();
  if (!c) return null;
  try {
    const row = (await c.query(internal.mcpServers.getForUser as never, { userId, id } as never)) as McpRow | null;
    return row ? withSignIn(userId, id, row) : null;
  } catch {
    return null;
  }
}

export async function recordMcpCheck(userId: string, id: string, check: McpCheck): Promise<void> {
  const c = convexClient();
  if (!c) return;
  try {
    await c.mutation(internal.mcpServers.recordCheck as never, { userId, id, check } as never);
  } catch (err) {
    logWarn("mcp check save failed", err);
  }
}

export type UserSkill = { name: string; description: string; body: string };

export async function listUserSkills(userId: string): Promise<UserSkill[]> {
  const c = convexClient();
  if (!c) return [];
  try {
    const rows = (await c.query(internal.userSkills.listEnabledForUser as never, { userId } as never)) as unknown;
    return Array.isArray(rows) ? (rows as UserSkill[]) : [];
  } catch (err) {
    logWarn("user skills recall failed", err);
    return [];
  }
}

export type ChatContextRow = {
  summary?: string;
  summarizedThroughId?: string;
  updatedAt: number;
};

export async function getChatContext(
  chatId: string,
  userId: string,
): Promise<ChatContextRow | null> {
  const c = convexClient();
  if (!c) return null;
  try {
    return (await c.query(internal.chatContext.getForChat as never, {
      chatId,
      userId,
    } as never)) as ChatContextRow | null;
  } catch (err) {
    logWarn("chat context read failed", err);
    return null;
  }
}

export async function saveChatSummary(input: {
  chatId: string;
  userId: string;
  summary: string;
  summarizedThroughId?: string;
}): Promise<void> {
  const c = convexClient();
  if (!c) return;
  try {
    await c.mutation(internal.chatContext.upsertSummary as never, {
      chatId: input.chatId,
      userId: input.userId,
      summary: input.summary,
      summarizedThroughId: input.summarizedThroughId,
    } as never);
  } catch (err) {
    logWarn("chat summary write failed", err);
  }
}

export async function listUserMemories(userId: string): Promise<UserMemory[]> {
  const c = convexClient();
  if (!c) return [];
  try {
    const rows = (await c.query(internal.userMemory.listForUser as never, {
      userId,
    } as never)) as unknown;
    if (!Array.isArray(rows)) return [];
    return rows.map((r: any) => {
      const emb = (r as { embedding?: unknown }).embedding;
      return {
        id: String((r as { _id?: unknown })._id ?? ""),
        text: String((r as { text?: unknown }).text ?? ""),
        pinned: Boolean((r as { pinned?: unknown }).pinned),
        updatedAt: Number((r as { updatedAt?: unknown }).updatedAt ?? 0),
        ...(Array.isArray(emb) && emb.length
          ? { embedding: emb as number[], embedModel: String((r as { embedModel?: unknown }).embedModel ?? "") }
          : {}),
      };
    });
  } catch (err) {
    logWarn("memory recall failed", err);
    return [];
  }
}

export async function rememberUserMemory(input: {
  userId: string;
  text: string;
  pinned?: boolean;
}): Promise<number> {
  const c = convexClient();
  if (!c) return 0;
  let semantic: { embedding: number[]; embedModel: string } | undefined;
  if (isSemanticMemoryEnabled()) {
    try {
      const vecs = await embedTexts([input.text]);
      if (vecs[0]?.length) {
        semantic = {
          embedding: vecs[0],
          embedModel: process.env.NIM_EMBED_MODEL || EMBED_MODEL_DEFAULT,
        };
      }
    } catch {}
  }
  try {
    const total = (await c.mutation(internal.userMemory.remember as never, {
      userId: input.userId,
      text: input.text,
      pinned: input.pinned,
      ...(semantic ? semantic : {}),
    } as never)) as unknown;
    return typeof total === "number" ? total : 0;
  } catch (err) {
    logWarn("memory remember failed", err);
    return 0;
  }
}

export async function semanticRankMemories(input: {
  userId: string;
  query: string;
}): Promise<UserMemory[]> {
  const base = await listUserMemories(input.userId);
  if (!isSemanticMemoryEnabled() || !input.query || base.length <= MAX_MEMORIES) return base;
  try {
    const vec = await embedTexts([input.query]);
    if (!vec[0]?.length) return base;
    return rankMemoriesByQuery(vec[0], base);
  } catch (err) {
    logWarn("semantic recall failed", err);
    return base;
  }
}

export async function forgetUserMemory(input: {
  userId: string;
  memoryId: string;
}): Promise<boolean> {
  const c = convexClient();
  if (!c) return false;
  try {
    const ok = (await c.mutation(internal.userMemory.forgetById as never, {
      userId: input.userId,
      memoryId: input.memoryId,
    } as never)) as unknown;
    return ok === true;
  } catch (err) {
    logWarn("memory forget failed", err);
    return false;
  }
}

export async function isOverDailyTokenCap(userId: string): Promise<boolean> {
  const cap = Number(process.env.LEOPARD_DAILY_TOKEN_CAP ?? 0);
  if (!(cap > 0)) return false;
  const c = convexClient();
  if (!c) return false;
  try {
    const since = Date.now() - 24 * 60 * 60 * 1000;
    const total = (await c.query(
      internal.usage.sumTokensSince as never,
      { userId, since } as never,
    )) as unknown;
    return typeof total === "number" && total >= cap;
  } catch (err) {
    logWarn("daily cap check failed", err);
    return false; // fail-open on check failure (observability gap, not auth)
  }
}

function logWarn(msg: string, err?: unknown): void {
  const detail = err instanceof Error ? `: ${err.message}` : err ? `: ${String(err)}` : "";
  console.error(`[server-generation] ${msg}${detail}`);
  try {
    const fs = require("node:fs");
    const p = process.env.LEOPARD_DEBUG_LOG;
    if (p) fs.appendFileSync(p, new Date().toISOString() + ` [server-generation] ${msg}${detail}\n`);
  } catch {}
}
