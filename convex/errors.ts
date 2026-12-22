// One row per distinct failure, with how often and when it happened. Written only by the app's server.

import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

const QUIET_MS = 60 * 60 * 1000;

export const record = internalMutation({
  args: { key: v.string(), where: v.string(), message: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { key, where, message }) => {
    const now = Date.now();
    const known = await ctx.db.query("errors").withIndex("by_key", (q) => q.eq("key", key)).first();
    if (!known) {
      await ctx.db.insert("errors", { key, where, message, count: 1, firstAt: now, lastAt: now });
      return true;
    }
    await ctx.db.patch(known._id, { message, count: known.count + 1, lastAt: now });
    return now - known.lastAt > QUIET_MS;
  },
});
