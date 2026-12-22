// The user's own skills (added by hand or from skills.sh): owner-scoped by the userId the client or route passes.
// importLegacy moves the old userPrefs.skills array into this table once.
import { v } from "convex/values";
import { internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { BUILTIN_SKILL_NAMES, isSkillName, userSkillFrom } from "../lib/skills/format";
import { isCaller, requireCaller } from "./_auth";

const MAX_BODY = 100_000;

const row = v.object({
  _id: v.id("userSkills"),
  name: v.string(),
  title: v.string(),
  description: v.string(),
  body: v.string(),
  enabled: v.boolean(),
  source: v.union(v.literal("user"), v.literal("skills.sh")),
  sourceRef: v.optional(v.string()),
  updatedAt: v.number(),
});

async function find(ctx: MutationCtx, userId: string, name: string) {
  return ctx.db.query("userSkills").withIndex("by_user_name", (q) => q.eq("userId", userId).eq("name", name)).first();
}

export const listMine = query({
  args: { userId: v.optional(v.string()) },
  returns: v.array(row),
  handler: async (ctx, { userId }) => {
    if (!(await isCaller(ctx, userId))) return [];
    if (!userId) return [];
    const rows = await ctx.db.query("userSkills").withIndex("by_user", (q) => q.eq("userId", userId)).collect();
    return rows
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ _id, name, title, description, body, enabled, source, sourceRef, updatedAt }) => ({
        _id, name, title, description, body, enabled, source, sourceRef, updatedAt,
      }));
  },
});

export const save = mutation({
  args: {
    userId: v.string(),
    name: v.string(),
    title: v.string(),
    description: v.string(),
    body: v.string(),
    enabled: v.optional(v.boolean()),
    source: v.optional(v.union(v.literal("user"), v.literal("skills.sh"))),
    sourceRef: v.optional(v.string()),
  },
  returns: v.id("userSkills"),
  handler: async (ctx, args) => {
    await requireCaller(ctx, args.userId);
    const description = args.description.trim();
    const body = args.body.trim();
    if (!isSkillName(args.name)) throw new Error("A skill name is lowercase words joined by hyphens.");
    if (BUILTIN_SKILL_NAMES.includes(args.name)) throw new Error(`"${args.name}" is a built-in skill.`);
    if (!description || description.length > 1024) throw new Error("A description is 1 to 1024 characters.");
    if (!body || body.length > MAX_BODY) throw new Error("A skill needs instructions, up to 100,000 characters.");
    const now = Date.now();
    const fields = {
      title: args.title.trim() || args.name,
      description,
      body,
      source: args.source ?? ("user" as const),
      sourceRef: args.sourceRef,
      updatedAt: now,
    };
    const existing = await find(ctx, args.userId, args.name);
    if (existing) {
      await ctx.db.patch(existing._id, { ...fields, ...(args.enabled === undefined ? {} : { enabled: args.enabled }) });
      return existing._id;
    }
    return ctx.db.insert("userSkills", { userId: args.userId, name: args.name, enabled: args.enabled ?? true, createdAt: now, ...fields });
  },
});

export const setEnabled = mutation({
  args: { userId: v.string(), name: v.string(), enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, name, enabled }) => {
    await requireCaller(ctx, userId);
    const existing = await find(ctx, userId, name);
    if (existing) await ctx.db.patch(existing._id, { enabled, updatedAt: Date.now() });
    return null;
  },
});

export const remove = mutation({
  args: { userId: v.string(), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, name }) => {
    await requireCaller(ctx, userId);
    const existing = await find(ctx, userId, name);
    if (existing) await ctx.db.delete(existing._id);
    return null;
  },
});

export const importLegacy = mutation({
  args: { userId: v.string() },
  returns: v.number(),
  handler: async (ctx, { userId }) => {
    await requireCaller(ctx, userId);
    const prefs = await ctx.db.query("userPrefs").withIndex("by_clerk_id", (q) => q.eq("clerkId", userId)).first();
    if (!prefs || !Array.isArray(prefs.skills)) return 0;
    let moved = 0;
    const now = Date.now();
    for (const old of prefs.skills as Array<{ name?: unknown; body?: unknown; enabled?: unknown }>) {
      if (typeof old?.name !== "string" || typeof old.body !== "string" || !old.body.trim()) continue;
      const s = userSkillFrom(old.name, old.body);
      if (await find(ctx, userId, s.name)) continue;
      await ctx.db.insert("userSkills", {
        userId, ...s, body: s.body.slice(0, MAX_BODY), description: s.description.slice(0, 1024),
        enabled: old.enabled !== false, source: "user", createdAt: now, updatedAt: now,
      });
      moved += 1;
    }
    await ctx.db.patch(prefs._id, { skills: undefined, updatedAt: now });
    return moved;
  },
});

export const listEnabledForUser = internalQuery({
  args: { userId: v.string() },
  returns: v.array(v.object({ name: v.string(), description: v.string(), body: v.string() })),
  handler: async (ctx, { userId }) => {
    const rows = await ctx.db.query("userSkills").withIndex("by_user", (q) => q.eq("userId", userId)).collect();
    return rows.filter((r) => r.enabled).sort((a, b) => a.name.localeCompare(b.name)).map(({ name, description, body }) => ({ name, description, body }));
  },
});
