import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { requireCaller } from "./_auth";

export const updateSettings = mutation({
  args: {
    clerkId: v.string(),
    defaultModel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireCaller(ctx, args.clerkId);
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", args.clerkId))
      .first();
    if (user) {
      await ctx.db.patch(user._id, {
        defaultModel: args.defaultModel,
      });
    }
  },
});

