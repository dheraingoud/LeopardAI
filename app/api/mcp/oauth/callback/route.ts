// GET /api/mcp/oauth/callback: where a server's sign-in page sends the user back. Checks the state belongs to this
// user, trades the code for tokens, checks the server again and shows a short page that closes itself.
import { auth as clerkAuth } from "@clerk/nextjs/server";
import { auth } from "@ai-sdk/mcp";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";
import { findMcpOAuthState, getUserMcpServer, mcpOAuthSaver, recordMcpCheck } from "@/lib/chat/db";
import { StoredOAuth } from "@/lib/mcp/oauth";
import { probeServer } from "@/lib/mcp/probe";

export const runtime = "nodejs";
export const maxDuration = 30;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(status: number, title: string, text: string, close = false) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title></head>`
    + `<body style="font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem">`
    + `<h1 style="font-size:1.1rem">${esc(title)}</h1><p>${esc(text)}</p>`
    + (close ? "<script>setTimeout(() => window.close(), 1200)</script>" : "")
    + `</body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

const EXPIRED = "This sign-in has expired. Start it again from the MCP servers panel.";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const state = params.get("state");
  const found = state ? await findMcpOAuthState(state) : null;
  if (!state || !found) return page(400, "Sign-in expired", EXPIRED);
  const { userId: authId } = await clerkAuth();
  const userId = authId ?? (BYPASS_CLERK ? DEV_USER_ID : null);
  if (userId !== found.userId) return page(403, "Wrong account", "This sign-in was started from another Leopard account.");
  const server = await getUserMcpServer(found.userId, found.id);
  if (!server || server.type === "stdio") return page(400, "Sign-in expired", EXPIRED);
  const code = params.get("code");
  if (!code) return page(400, "Sign-in cancelled", `${server.name} didn't finish the sign-in. You can try again from the MCP servers panel.`);
  const provider = new StoredOAuth({ data: server.oauth?.data, expectedState: state, save: mcpOAuthSaver(found.userId, found.id) });
  try {
    await auth(provider, { serverUrl: server.url, authorizationCode: code, callbackState: state, callbackIssuer: params.get("iss") ?? undefined });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return page(400, "Sign-in didn't work", `${server.name} refused the sign-in: ${reason.slice(0, 200)}`);
  }
  const fresh = await getUserMcpServer(found.userId, found.id);
  if (fresh) await recordMcpCheck(found.userId, found.id, await probeServer(fresh));
  return page(200, `Signed in to ${server.name}`, "You can close this window and go back to Leopard.", true);
}
