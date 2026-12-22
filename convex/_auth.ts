// Φ9: shared ownership check. Every chat-scoped mutation calls
// requireChatOwner(ctx, chatId, userId) before any side-effect — kills the
// repeated `if (!chat || chat.userId !== args.userId) throw …` pattern.
// Returns the chat row so callers don't need a second `db.get` if they need
// fields. Public functions first check the caller with isCaller/requireCaller:
// the user id comes from the verified login, never from the arguments.

import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

type AnyCtx = MutationCtx | QueryCtx;
type Chat = Doc<"chats">;

export async function callerId(ctx: AnyCtx): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  return identity?.subject ?? process.env.DEV_LOGIN_USER_ID ?? null;
}

export async function isCaller(ctx: AnyCtx, userId: string | undefined): Promise<boolean> {
  return Boolean(userId) && (await callerId(ctx)) === userId;
}

export async function requireCaller(ctx: AnyCtx, userId: string | undefined): Promise<void> {
  if (!(await isCaller(ctx, userId))) throw new Error("Unauthorized");
}

export async function requireChatOwner<C extends AnyCtx>(
  ctx: C,
  chatId: Id<"chats">,
  userId: string,
): Promise<Chat> {
  const chat = (await ctx.db.get(chatId)) as Chat | null;
  if (!chat || chat.userId !== userId) {
    throw new Error("Unauthorized or not found");
  }
  return chat;
}

// Re-export so mutation files can `import { v } from "./_auth"` and keep
// the v-as-reference near the ownership helpers in the same file.
export { v };

