import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { callerId, requireCaller } from "./_auth";

// Φ3 NEW — artifact documents (mirrors vercel-chatbot document table).
// Versioned: multiple rows share logical `id`, differ by createdAt. Latest =
// highest createdAt. Kinds: text (ProseMirror) / code (CodeMirror) /
// sheet (react-data-grid) / image (inline). Wired in Phase 6.

export const getLatest = query({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const me = await callerId(ctx);
    const doc = await ctx.db
      .query("documents")
      .withIndex("by_public_id", (q) => q.eq("id", args.id))
      .order("desc")
      .first();
    return me && doc?.userId === me ? doc : null;
  },
});

export const save = mutation({
  args: {
    id: v.string(),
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
  },
  handler: async (ctx, args) => {
    await requireCaller(ctx, args.userId);
    // SECURITY: artifact ids are global (no parent chat ownership). Until
    // chat-scoped artifact ids ship, gate on non-empty title + userId at the
    // persistence edge.
    if (!args.title || args.title.trim().length === 0) {
      throw new Error("title required");
    }
    if (!args.userId || args.userId.length === 0) {
      throw new Error("userId required");
    }
    return await ctx.db.insert("documents", {
      id: args.id,
      title: args.title,
      kind: args.kind,
      content: args.content,
      userId: args.userId,
      createdAt: Date.now(),
    });
  },
});

