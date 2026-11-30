// Re-attaches a reloaded tab to the reply still being generated.

import { UI_MESSAGE_STREAM_HEADERS } from "ai";
import { auth } from "@clerk/nextjs/server";
import { after } from "next/server";

import { resumeReplyStream } from "@/lib/chat/resume";
import { loadOwnedChat } from "@/lib/chat/store";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(_request: Request, { params }: { params: Promise<{ chatId: string }> }) {
  const { userId } = await auth();
  if (!userId && !BYPASS_CLERK) return Response.json({ error: "unauthorized" }, { status: 401 });

  const { chatId } = await params;
  if (!(await loadOwnedChat(chatId, userId ?? DEV_USER_ID))) return new Response(null, { status: 204 });

  const stream = await resumeReplyStream(chatId, after);
  if (!stream) return new Response(null, { status: 204 });
  return new Response(stream.pipeThrough(new TextEncoderStream()), { headers: UI_MESSAGE_STREAM_HEADERS });
}
