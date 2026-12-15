// POST /api/mcp/check { id }: connects to one of the user's saved MCP servers, lists its tools and stores the result.
// Header values are read on the server only and never returned.
import { auth } from "@clerk/nextjs/server";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";
import { getUserMcpServer, recordMcpCheck } from "@/lib/chat/db";
import { probeServer } from "@/lib/mcp/probe";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  const { userId: authId } = await auth();
  if (!authId && !BYPASS_CLERK) return Response.json({ error: "unauthorized" }, { status: 401 });
  const userId = authId ?? DEV_USER_ID;
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const server = id ? await getUserMcpServer(userId, id) : null;
  if (!server) return Response.json({ error: "That server isn't in your list." }, { status: 404 });
  const check = await probeServer(server);
  await recordMcpCheck(userId, id, check);
  return Response.json(check);
}
