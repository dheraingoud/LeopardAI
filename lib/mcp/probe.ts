// Checks one MCP server for real: connects, lists its tools and closes, within a time limit.
// The result is what the servers panel shows and what the per-tool switches are built from. Its prompts
// (if the server has any) are what the / menu offers next to skills.
import { createMCPClient, type MCPClient } from "@ai-sdk/mcp";
import type { McpConnectConfig } from "./format";
import { checkConnect } from "./safety";
import { transportFor } from "./connect";

export type McpToolInfo = { name: string; description?: string };
export type McpPromptInfo = { name: string; description?: string; arguments?: { name: string; description?: string; required?: boolean }[] };
export type McpCheck = {
  status: "ok" | "failed";
  checkedAt: number;
  error?: string;
  needsSignIn?: boolean;
  tools?: McpToolInfo[];
  prompts?: McpPromptInfo[];
};

const MAX_TOOLS = 200;
const MAX_DESCRIPTION = 300;

function plainError(err: unknown, timedOut: boolean): string {
  if (timedOut) return "The server didn't answer in time.";
  const text = err instanceof Error ? err.message : String(err);
  if (/\b401\b|unauthori[sz]ed/i.test(text)) return "The server asked for sign-in (HTTP 401). Sign in, or check its headers.";
  if (/\b403\b|forbidden/i.test(text)) return "The server refused access (HTTP 403).";
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|EAI_AGAIN/i.test(text)) return "Leopard couldn't reach the server.";
  const status = /\bHTTP (\d{3})\b/.exec(text);
  if (status) return `The server answered with an error (HTTP ${status[1]}).`;
  return text.replace(/\s+/g, " ").slice(0, 300);
}

export async function probeServer(
  server: McpConnectConfig,
  opts: { local?: boolean; resolve?: (host: string) => Promise<string[]>; timeoutMs?: number } = {},
): Promise<McpCheck> {
  const checkedAt = Date.now();
  const refused = await checkConnect(server, opts);
  if (refused) return { status: "failed", checkedAt, error: refused };
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("timeout"));
  }, opts.timeoutMs ?? 8000);
  const deadline = new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(controller.signal.reason)));
  let client: MCPClient | undefined;
  try {
    client = await Promise.race([
      createMCPClient({ transport: transportFor(server), maxRetries: 0, initializationOptions: { signal: controller.signal } }),
      deadline,
    ]);
    const defs = await Promise.race([client.listTools({ options: { signal: controller.signal } }), deadline]);
    const tools = defs.tools.slice(0, MAX_TOOLS).map((t) => ({
      name: t.name,
      ...(t.description ? { description: t.description.slice(0, MAX_DESCRIPTION) } : {}),
    }));
    const listed = await Promise.race([client.experimental_listPrompts({ options: { signal: controller.signal } }), deadline]).catch(() => null);
    const prompts = (listed?.prompts ?? []).slice(0, MAX_TOOLS).map((p) => ({
      name: p.name,
      ...(p.description ? { description: p.description.slice(0, MAX_DESCRIPTION) } : {}),
      ...(p.arguments?.length
        ? {
            arguments: p.arguments.map((a) => ({
              name: a.name,
              ...(a.description ? { description: a.description.slice(0, MAX_DESCRIPTION) } : {}),
              ...(a.required !== undefined ? { required: a.required } : {}),
            })),
          }
        : {}),
    }));
    return { status: "ok", checkedAt, tools, ...(prompts.length ? { prompts } : {}) };
  } catch (err) {
    const error = plainError(err, timedOut);
    return { status: "failed", checkedAt, error, ...(/HTTP 401/.test(error) ? { needsSignIn: true } : {}) };
  } finally {
    clearTimeout(timer);
    await client?.close().catch(() => {});
  }
}
