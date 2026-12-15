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
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>${esc(title)}</title><style>`
    + `:root{color-scheme:dark;--bg:#0a0a0a;--card:#141414;--line:rgba(255,255,255,.08);--text:#e5e5e5;--muted:#8a8a8a;--accent:#ffb400}`
    + `@media (prefers-color-scheme: light){:root{color-scheme:light;--bg:#faf7f0;--card:#fff;--line:rgba(0,0,0,.08);--text:#262626;--muted:#6a6a6a;--accent:#d49600}}`
    + `body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,sans-serif}`
    + `main{width:min(24rem,calc(100vw - 2rem));padding:1.5rem;border:1px solid var(--line);border-radius:1rem;background:var(--card)}`
    + `.brand{font-family:Georgia,serif;font-size:1.1rem;color:var(--accent)}h1{margin:.75rem 0 .25rem;font-size:1rem;font-weight:500}p{margin:0;color:var(--muted)}`
    + `</style></head><body><main><div class="brand">Leopard</div><h1>${esc(title)}</h1><p>${esc(text)}</p></main>`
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
