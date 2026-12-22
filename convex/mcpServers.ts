// The user's MCP servers: owner-scoped by the userId the client or route passes. Header values stay on the server;
// listMine returns only their names. importLegacy moves the old userPrefs.mcpServers list into this table once.
// recordCheck keeps the last connection check on the row; any edit clears it. setToolPrefs turns one tool off
// or lets it run without asking; the route reads both lists through listEnabledForUser. Sign-in state (oauth, a JSON
// string of tokens and client registration) stays on the server: listMine says only whether the user is signed in.
import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { mcpCheck } from "./schema";
import type { Id } from "./_generated/dataModel";
import { checkServer, isSignedIn, MCP_TRANSPORTS, type McpServerInput } from "../lib/mcp/format";
import { isCaller, requireCaller } from "./_auth";

const transport = v.union(v.literal("http"), v.literal("sse"), v.literal("stdio"));

const row = v.object({
  _id: v.id("mcpServers"),
  name: v.string(),
  transport,
  url: v.optional(v.string()),
  command: v.optional(v.string()),
  headerNames: v.array(v.string()),
  enabled: v.boolean(),
  updatedAt: v.number(),
  check: v.optional(mcpCheck),
  disabledTools: v.optional(v.array(v.string())),
  autoApproveTools: v.optional(v.array(v.string())),
  signedIn: v.boolean(),
});

async function byName(ctx: MutationCtx, userId: string, name: string) {
  return ctx.db.query("mcpServers").withIndex("by_user_name", (q) => q.eq("userId", userId).eq("name", name)).first();
}

async function owned(ctx: MutationCtx, userId: string, id: Id<"mcpServers">) {
  const doc = await ctx.db.get(id);
  if (!doc || doc.userId !== userId) throw new Error("That server isn't in your list.");
  return doc;
}

function clean(input: McpServerInput) {
  const name = input.name.trim();
  const fields = input.transport === "stdio"
    ? { name, transport: input.transport, command: input.command?.trim(), url: undefined }
    : { name, transport: input.transport, url: input.url?.trim(), command: undefined };
  const problem = checkServer(fields);
  if (problem) throw new Error(problem);
  return fields;
}

export const listMine = query({
  args: { userId: v.optional(v.string()) },
  returns: v.array(row),
  handler: async (ctx, { userId }) => {
    if (!(await isCaller(ctx, userId))) return [];
    if (!userId) return [];
    const rows = await ctx.db.query("mcpServers").withIndex("by_user", (q) => q.eq("userId", userId)).collect();
    return rows
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ _id, name, transport, url, command, headers, enabled, updatedAt, check, disabledTools, autoApproveTools, oauth }) => ({
        _id, name, transport, url, command, headerNames: Object.keys(headers ?? {}), enabled, updatedAt, check, disabledTools, autoApproveTools,
        signedIn: isSignedIn(oauth),
      }));
  },
});

export const save = mutation({
  args: {
    userId: v.string(),
    id: v.optional(v.id("mcpServers")),
    name: v.string(),
    transport,
    url: v.optional(v.string()),
    command: v.optional(v.string()),
    headers: v.optional(v.record(v.string(), v.string())),
    enabled: v.optional(v.boolean()),
  },
  returns: v.id("mcpServers"),
  handler: async (ctx, { userId, id, headers, enabled, ...input }) => {
    await requireCaller(ctx, userId);
    const fields = clean(input);
    const clash = await byName(ctx, userId, fields.name);
    if (clash && clash._id !== id) throw new Error(`You already have a server called ${fields.name}.`);
    const now = Date.now();
    const headerPatch = headers === undefined ? {} : { headers: Object.keys(headers).length ? headers : undefined };
    if (id) {
      const doc = await owned(ctx, userId, id);
      const moved = doc.url !== fields.url ? { oauth: undefined, oauthState: undefined } : {};
      await ctx.db.patch(id, { ...fields, ...headerPatch, ...moved, ...(enabled === undefined ? {} : { enabled }), check: undefined, updatedAt: now });
      return id;
    }
    return ctx.db.insert("mcpServers", {
      userId, ...fields, ...headerPatch, enabled: enabled ?? true, createdAt: now, updatedAt: now,
    });
  },
});

export const setEnabled = mutation({
  args: { userId: v.string(), id: v.id("mcpServers"), enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, id, enabled }) => {
    await requireCaller(ctx, userId);
    await owned(ctx, userId, id);
    await ctx.db.patch(id, { enabled, updatedAt: Date.now() });
    return null;
  },
});

export const remove = mutation({
  args: { userId: v.string(), id: v.id("mcpServers") },
  returns: v.null(),
  handler: async (ctx, { userId, id }) => {
    await requireCaller(ctx, userId);
    await owned(ctx, userId, id);
    await ctx.db.delete(id);
    return null;
  },
});

export const importLegacy = mutation({
  args: { userId: v.string() },
  returns: v.number(),
  handler: async (ctx, { userId }) => {
    await requireCaller(ctx, userId);
    const prefs = await ctx.db.query("userPrefs").withIndex("by_clerk_id", (q) => q.eq("clerkId", userId)).first();
    if (!prefs || !Array.isArray(prefs.mcpServers)) return 0;
    let moved = 0;
    const now = Date.now();
    for (const old of prefs.mcpServers as Array<Record<string, unknown>>) {
      if (!old || typeof old.name !== "string") continue;
      const t = MCP_TRANSPORTS.includes(old.type as never) ? (old.type as McpServerInput["transport"]) : "http";
      let fields;
      try {
        fields = clean({ name: old.name, transport: t, url: old.url as string | undefined, command: old.command as string | undefined });
      } catch {
        continue;
      }
      if (await byName(ctx, userId, fields.name)) continue;
      const headers = old.headers && typeof old.headers === "object"
        ? Object.fromEntries(Object.entries(old.headers).filter(([, val]) => typeof val === "string")) as Record<string, string>
        : undefined;
      await ctx.db.insert("mcpServers", {
        userId, ...fields, ...(headers && Object.keys(headers).length ? { headers } : {}),
        enabled: old.enabled !== false, createdAt: now, updatedAt: now,
      });
      moved += 1;
    }
    await ctx.db.patch(prefs._id, { mcpServers: undefined, updatedAt: now });
    return moved;
  },
});

export const listEnabledForUser = internalQuery({
  args: { userId: v.string() },
  returns: v.array(v.object({
    name: v.string(),
    transport,
    url: v.optional(v.string()),
    command: v.optional(v.string()),
    headers: v.optional(v.record(v.string(), v.string())),
    disabledTools: v.optional(v.array(v.string())),
    autoApproveTools: v.optional(v.array(v.string())),
    id: v.id("mcpServers"),
    oauth: v.optional(v.string()),
  })),
  handler: async (ctx, { userId }) => {
    const rows = await ctx.db.query("mcpServers").withIndex("by_user", (q) => q.eq("userId", userId)).collect();
    return rows
      .filter((r) => r.enabled)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ _id, name, transport, url, command, headers, disabledTools, autoApproveTools, oauth }) => ({
        name, transport, url, command, headers, disabledTools, autoApproveTools, id: _id, oauth,
      }));
  },
});

const connectRow = v.object({
  name: v.string(),
  transport,
  url: v.optional(v.string()),
  command: v.optional(v.string()),
  headers: v.optional(v.record(v.string(), v.string())),
  oauth: v.optional(v.string()),
});

export const getForUser = internalQuery({
  args: { userId: v.string(), id: v.id("mcpServers") },
  returns: v.union(connectRow, v.null()),
  handler: async (ctx, { userId, id }) => {
    const doc = await ctx.db.get(id);
    if (!doc || doc.userId !== userId) return null;
    const { name, transport, url, command, headers, oauth } = doc;
    return { name, transport, url, command, headers, oauth };
  },
});

export const recordCheck = internalMutation({
  args: { userId: v.string(), id: v.id("mcpServers"), check: mcpCheck },
  returns: v.null(),
  handler: async (ctx, { userId, id, check }) => {
    await owned(ctx, userId, id);
    await ctx.db.patch(id, { check });
    return null;
  },
});

const toggle = (list: string[] | undefined, tool: string, on: boolean) => {
  const next = (list ?? []).filter((t) => t !== tool);
  if (on) next.push(tool);
  return next.length ? next.sort() : undefined;
};

export const setToolPrefs = mutation({
  args: { userId: v.string(), id: v.id("mcpServers"), tool: v.string(), enabled: v.optional(v.boolean()), autoApprove: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, { userId, id, tool, enabled, autoApprove }) => {
    await requireCaller(ctx, userId);
    const doc = await owned(ctx, userId, id);
    await ctx.db.patch(id, {
      ...(enabled === undefined ? {} : { disabledTools: toggle(doc.disabledTools, tool, !enabled) }),
      ...(autoApprove === undefined ? {} : { autoApproveTools: toggle(doc.autoApproveTools, tool, autoApprove) }),
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const saveOAuth = internalMutation({
  args: { userId: v.string(), id: v.id("mcpServers"), oauth: v.string(), state: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { userId, id, oauth, state }) => {
    await owned(ctx, userId, id);
    await ctx.db.patch(id, { oauth, oauthState: state });
    return null;
  },
});

export const findOAuthState = internalQuery({
  args: { state: v.string() },
  returns: v.union(v.object({ userId: v.string(), id: v.id("mcpServers") }), v.null()),
  handler: async (ctx, { state }) => {
    const doc = await ctx.db.query("mcpServers").withIndex("by_oauth_state", (q) => q.eq("oauthState", state)).first();
    return doc ? { userId: doc.userId, id: doc._id } : null;
  },
});

export const signOut = mutation({
  args: { userId: v.string(), id: v.id("mcpServers") },
  returns: v.null(),
  handler: async (ctx, { userId, id }) => {
    await requireCaller(ctx, userId);
    await owned(ctx, userId, id);
    await ctx.db.patch(id, { oauth: undefined, oauthState: undefined, check: undefined, updatedAt: Date.now() });
    return null;
  },
});
