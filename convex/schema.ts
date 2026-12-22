import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// ═══════════════════════════════════════════════════════════════════════
// Φ3 — Transitional schema (vercel-chatbot adaptation, Convex-native).
//
// New fields (parts / id / memory / votes / documents) are OPTIONAL here so
// existing rows validate against this schema IMMEDIATELY — the idempotent
// migration `migrations:stringContentToParts` backfills them. Tightening to
// `parts` is preferred; `content` stays optional (legacy readers). type /
// workspaceId kept OPTIONAL on chats — a stale "SQL Viz" test row (id j571…)
// still carries `type:"sql"`; dropping the fields = destructive backfill.
// Kept optional instead — permanent minor tech-debt. New writers never set them.
//
// Tables: users(+memory) · chats(+id, legacy type/workspaceId optional) ·
// messages(+id, +parts, +attachments, content optional legacy) ·
// votes(NEW) · documents(NEW artifacts) · summaries. schemaSessions DROPPED
// (docs deleted by migration before this schema is pushed).
// ═══════════════════════════════════════════════════════════════════════

export const mcpCheck = v.object({
  status: v.union(v.literal("ok"), v.literal("failed")),
  checkedAt: v.number(),
  error: v.optional(v.string()),
  needsSignIn: v.optional(v.boolean()),
  tools: v.optional(v.array(v.object({ name: v.string(), description: v.optional(v.string()) }))),
  prompts: v.optional(
    v.array(
      v.object({
        name: v.string(),
        description: v.optional(v.string()),
        arguments: v.optional(v.array(v.object({ name: v.string(), description: v.optional(v.string()), required: v.optional(v.boolean()) }))),
      }),
    ),
  ),
});

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    name: v.string(),
    email: v.string(),
    imageUrl: v.optional(v.string()),
    defaultModel: v.optional(v.string()),
    // Φ3: lightweight cross-chat memory blob (plan H). Backfilled "" by migration.
    memory: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_clerk_id", ["clerkId"]),

  userPrefs: defineTable({
    clerkId: v.string(),
    lastModel: v.optional(v.string()),
    theme: v.optional(v.string()),
    sendWithEnter: v.optional(v.boolean()),
    webFetchEnabled: v.optional(v.boolean()),
    reasoning: v.optional(v.record(v.string(), v.string())),
    mcpServers: v.optional(v.any()),
    skills: v.optional(v.any()),
    permanentToggles: v.optional(v.record(v.string(), v.boolean())),
    skillOverrides: v.optional(v.record(v.string(), v.string())),
    updatedAt: v.number(),
  }).index("by_clerk_id", ["clerkId"]),

  chats: defineTable({
    userId: v.string(),
    title: v.string(),
    model: v.string(),
    // Φ3: client UUID (vercel-chatbot chat.id for deferred-create flow).
    // Backfilled to _id.toString() by migration.
    id: v.optional(v.string()),
    shared: v.boolean(), // visibility: shared=true ↔ "public"
    shareId: v.optional(v.string()),
    // LEGACY optional — schema-viz era. Kept optional so the stale "SQL Viz"
    // test row (id j571…) still validates; new createChat (P9) never sets them.
    // Permanent minor tech-debt (dropping needs a destructive backfill). ⤵ Φ9
    workspaceId: v.optional(v.string()),
    type: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    // leopard ThreadListItem pin port (2026-10-10): pinned chats sort above
    // recency in the sidebar. Optional so existing rows validate unchanged.
    pinned: v.optional(v.boolean()),
    // leopard ThreadListItem archive port (2026-10-10): archived rows hide from
    // the sidebar (listPage filters them) but stay in the table — unarchive
    // or a direct link brings them back.
    archived: v.optional(v.boolean()),
    // True while a detached generation for this chat is live (sidebar blink).
    generating: v.optional(v.boolean()),
    abortRequestedAt: v.optional(v.number()),
    draft: v.optional(v.string()),
    readAt: v.optional(v.number()),
    repliedAt: v.optional(v.number()),
  })
    .index("by_user", ["userId"])
    .index("by_share_id", ["shareId"])
    .index("by_public_id", ["id"])
    // Stale-generating sweep (audit 2026-10-06) — the cron clears orphaned
    // generating flags without scanning the whole table.
    .index("by_generating", ["generating"])
    // Φ-docs · retention sweep — oldest-first drain for the periodic cleanup.
    .index("by_created_at", ["createdAt"]),

  messages: defineTable({
    chatId: v.id("chats"),
    role: v.union(
      v.literal("user"),
      v.literal("assistant"),
      v.literal("system")
    ),
    // Φ3: AI SDK v6 UIMessage parts. Source of truth post-migration.
    parts: v.optional(v.array(v.any())),
    // LEGACY plain-text content. Interim chat path still writes this until
    // Phase 5 swaps writers to parts. Read path prefers `parts` when present.
    content: v.optional(v.string()),
    attachments: v.optional(v.array(v.any())),
    // Φ3: client UUID (UIMessage.id). Backfilled to _id by migration.
    id: v.optional(v.string()),
    model: v.optional(v.string()),
    // Φ10: server-owned generation lifecycle. Rows written by the detached
    // /api/chat background task are `streaming` until they complete, then
    // flipped to `completed`. Client-persisted rows (user msgs) leave it unset
    // — `undefined` reads as "settled". Lets a reloaded page distinguish an
    // in-flight reply (re-render as it fills) from a finished one.
    status: v.optional(
      v.union(v.literal("streaming"), v.literal("completed"))
    ),
    createdAt: v.number(),
  })
    .index("by_chat", ["chatId"])
    // Φ9: composite index — replaces the unbounded `.filter(q.gte(createdAt))`
    // scan in messages.deleteAfterTimestamp.
    .index("by_chat_createdAt", ["chatId", "createdAt"])
    // m7 (review): composite index scoping the upsertAssistant id lookup to a
    // single chat, so a colliding client id in a different chat can never fold
    // into an unrelated row.
    .index("by_chat_public_id", ["chatId", "id"])
    .index("by_public_id", ["id"]),

  // Φ3 NEW — message votes (thumbs up/down). One vote per message; value is "up" | "down".
  votes: defineTable({
    chatId: v.id("chats"),
    messageId: v.string(), // matches messages.id (client UUID)
    isUpvoted: v.optional(v.boolean()),
    value: v.optional(v.string()),
    reasons: v.optional(v.array(v.string())),
    note: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_message", ["messageId"])
    .index("by_chat", ["chatId"]),

  // Φ3 NEW — artifact documents. Versioned: multiple rows share `id`, differ
  // by createdAt (mirrors vercel-chatbot document table).
  documents: defineTable({
    id: v.string(), // artifact logical id (client UUID)
    title: v.string(),
    kind: v.union(
      v.literal("text"),
      v.literal("code"),
      v.literal("image"),
      v.literal("sheet"),
      v.literal("file")
    ),
    content: v.optional(v.string()),
    userId: v.string(),
    createdAt: v.number(),
  })
    .index("by_public_id", ["id"])
    // Φ9: composite index — replaces the unbounded `.filter(q.gte(createdAt))`
    // scan in documents.deleteAfterTimestamp / updateContent.
    .index("by_id_createdAt", ["id", "createdAt"])
    .index("by_user", ["userId"]),

  summaries: defineTable({
    chatId: v.id("chats"),
    startMessageIndex: v.number(),
    endMessageIndex: v.number(),
    summary: v.string(),
    tokenCount: v.number(),
    createdAt: v.number(),
  }).index("by_chat", ["chatId"]),

  chatContext: defineTable({
    chatId: v.id("chats"),
    notes: v.optional(v.string()),
    summary: v.optional(v.string()),
    summarizedThroughId: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_chat", ["chatId"]),

  // Φ-docs · enterprise cost observability — one row per assistant generation,
  // written by the detached /api/chat task from streamText's real result.usage.
  // Drives the per-user daily token cap (sumTokensSince) + spend dashboards.
  usageLog: defineTable({
    chatId: v.id("chats"),
    userId: v.string(),
    model: v.string(),
    provider: v.optional(v.string()),
    inputTokens: v.number(),
    outputTokens: v.number(),
    totalTokens: v.number(),
    durationMs: v.optional(v.number()),
    estimatedCostUsd: v.optional(v.number()),
    ts: v.number(),
  })
    .index("by_user_ts", ["userId", "ts"])
    .index("by_chat", ["chatId"]),

  // Φ-docs · per-user long-term memory (recall loop). One row per recalled fact.
  // Route injects these into the system prompt (on unless LEOPARD_MEMORY=0); a memory
  // tool can add/remove them mid-conversation; the UI affordance lists the
  // count and lets the user delete. Pinned facts float to the top. Index by
  // user + recency so recall pulls newest-first (pinned first).
  userMemory: defineTable({
    userId: v.string(),
    text: v.string(), // the fact, as the model/memory tool stored it
    pinned: v.optional(v.boolean()),
    sourceChatId: v.optional(v.id("chats")),
    // Φ-semantic (LEOPARD_SEMANTIC_MEMORY): the fact's NIM embedding as a plain
    // float array — brute-force cosine over it at recall, no vector DB. All
    // three optional so rows written before / without semantic recall still
    // validate (and the model swap guard stays cheap).
    embedding: v.optional(v.array(v.number())),
    embedModel: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user_updatedAt", ["userId", "updatedAt"])
    .index("by_user", ["userId"]),

  // The user's own skills: one row per (userId, name), added by hand or
  // installed from skills.sh. Enabled rows join the model's skill catalog.
  userSkills: defineTable({
    userId: v.string(),
    name: v.string(),
    title: v.string(),
    description: v.string(),
    body: v.string(),
    enabled: v.boolean(),
    source: v.union(v.literal("user"), v.literal("skills.sh")),
    sourceRef: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_name", ["userId", "name"]),

  mcpServers: defineTable({
    userId: v.string(),
    name: v.string(),
    transport: v.union(v.literal("http"), v.literal("sse"), v.literal("stdio")),
    url: v.optional(v.string()),
    command: v.optional(v.string()),
    headers: v.optional(v.record(v.string(), v.string())),
    enabled: v.boolean(),
    check: v.optional(mcpCheck),
    disabledTools: v.optional(v.array(v.string())),
    autoApproveTools: v.optional(v.array(v.string())),
    oauth: v.optional(v.string()),
    oauthState: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_name", ["userId", "name"])
    .index("by_oauth_state", ["oauthState"]),

  // Φ-skill-library · retired: built-in skills now live in lib/skills/builtin
  // and reach the client through /api/skills. The table stays so rows already
  // seeded still validate; drop it once those rows are cleared.
  skillLibrary: defineTable({
    slug: v.string(), // stable id, e.g. "frontend-design" — seeded/enabled by this
    name: v.string(), // display name, e.g. "Frontend Design"
    description: v.string(),
    triggers: v.array(v.string()), // context keywords (informational for now)
    body: v.string(), // instruction body injected into the system prompt
    origin: v.string(), // provenance: "anthropic", "github", "community", ...
    enabled: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_enabled", ["enabled"]),

  // Φ-docs · enterprise tool audit trail — append-only log of every gate
  // decision + tool execution the model runs. Written via internal.audit.record
  // (internalMutation; no public client surface). Immutable: insert-only.
  toolAuditLog: defineTable({
    assistantId: v.string(),
    chatId: v.id("chats"),
    userId: v.string(),
    event: v.union(
      v.literal("approval"),
      v.literal("tool-execution"),
      v.literal("tool-error"),
    ),
    toolName: v.string(),
    decision: v.optional(v.string()),
    reason: v.optional(v.string()),
    inputJson: v.optional(v.string()),
    outputSummary: v.optional(v.string()),
    ts: v.number(),
  })
    .index("by_user_ts", ["userId", "ts"])
    .index("by_chat_ts", ["chatId", "ts"])
    .index("by_assistant", ["assistantId"]),

  // Model health cache (2026-10-09, operator: probing every model on every
  // login cost real upstream spend + stalled the picker for minutes). A Convex
  // cron probes the fleet server-side on a slow cadence and stores the latest
  // result here; the client reads THIS (no per-login burst). Rows upsert by
  // model id; stale rows are simply overwritten on the next sweep.
  modelHealth: defineTable({
    modelId: v.string(),
    ok: v.boolean(),
    latencyMs: v.optional(v.number()),
    reason: v.optional(v.string()),
    speed: v.optional(v.string()), // "fast" | "slow" | "very_slow"
    checkedAt: v.number(),
  }).index("by_model", ["modelId"]),

  errors: defineTable({
    key: v.string(),
    where: v.string(),
    message: v.string(),
    count: v.number(),
    firstAt: v.number(),
    lastAt: v.number(),
  }).index("by_key", ["key"]),
});
