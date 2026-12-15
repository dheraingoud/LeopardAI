// POST /api/mcp/oauth/start { id }: begins sign-in to one of the user's remote MCP servers. Returns { url } for the
// browser to open, or { signedIn: true } when a saved refresh token was enough. Tokens never leave the server.
import { auth as clerkAuth } from "@clerk/nextjs/server";
import { auth } from "@ai-sdk/mcp";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";
import { getUserMcpServer, mcpOAuthSaver, recordMcpCheck } from "@/lib/chat/db";
import { StoredOAuth } from "@/lib/mcp/oauth";
import { probeServer } from "@/lib/mcp/probe";
import { checkConnect } from "@/lib/mcp/safety";

export const runtime = "nodejs";
export const maxDuration = 30;

function origin(req: Request) {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  return host ? `${proto}://${host}` : url.origin;
}

export async function POST(req: Request) {
  const { userId: authId } = await clerkAuth();
  if (!authId && !BYPASS_CLERK) return Response.json({ error: "unauthorized" }, { status: 401 });
  const userId = authId ?? DEV_USER_ID;
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const server = id ? await getUserMcpServer(userId, id) : null;
  if (!server) return Response.json({ error: "That server isn't in your list." }, { status: 404 });
  if (server.type === "stdio") return Response.json({ error: "Only remote servers have a sign-in." }, { status: 400 });
  const refused = await checkConnect(server);
  if (refused) return Response.json({ error: refused }, { status: 400 });
  const provider = new StoredOAuth({
    data: server.oauth?.data,
    redirectUrl: `${origin(req)}/api/mcp/oauth/callback`,
    save: mcpOAuthSaver(userId, id),
  });
  try {
    if ((await auth(provider, { serverUrl: server.url })) === "REDIRECT" && provider.authorizationUrl) {
      return Response.json({ url: provider.authorizationUrl.href });
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return Response.json({ error: `The server's sign-in didn't start: ${reason.slice(0, 200)}` }, { status: 502 });
  }
  const fresh = await getUserMcpServer(userId, id);
  if (fresh) await recordMcpCheck(userId, id, await probeServer(fresh));
  return Response.json({ signedIn: true });
}
