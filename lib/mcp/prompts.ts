// MCP prompts picked in the / menu. The sent text starts with /mcp__<server>__<prompt> tokens; the rest of the
// message fills the prompt's arguments, and the server's prompt text goes to the model next to the picked skills.
import { createMCPClient, type MCPClient } from "@ai-sdk/mcp";
import { transportFor, type McpServerConfig } from "./connect";
import { checkConnect } from "./safety";

export type PromptPick = { server: string; name: string };
type PromptArg = { name: string; required?: boolean };

const MAX_PICKS = 5;
const TIMEOUT_MS = 8000;

export function pickedPrompts(text: string): { picks: PromptPick[]; rest: string } {
  const picks: PromptPick[] = [];
  let rest = text.trim();
  for (let m = /^\/([\w-]+)(?:\s+|$)/.exec(rest); m; m = /^\/([\w-]+)(?:\s+|$)/.exec(rest)) {
    const pick = /^mcp__(.+?)__(.+)$/.exec(m[1]);
    if (pick) picks.push({ server: pick[1], name: pick[2] });
    rest = rest.slice(m[0].length);
  }
  return picks.length ? { picks, rest } : { picks, rest: text.trim() };
}

export function promptArguments(args: readonly PromptArg[] | undefined, rest: string): Record<string, string> {
  const text = rest.trim();
  if (!args?.length || !text) return {};
  if (args.length === 1) return { [args[0].name]: text };
  const words = text.split(/\s+/);
  const out: Record<string, string> = {};
  args.forEach((a, i) => {
    const value = i === args.length - 1 ? words.slice(i).join(" ") : words[i];
    if (value) out[a.name] = value;
  });
  return out;
}

const within = <T>(p: Promise<T>): Promise<T> =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS))]);

export async function resolvePromptPicks(servers: readonly McpServerConfig[], text: string): Promise<string[]> {
  const { picks, rest } = pickedPrompts(text);
  const out: string[] = [];
  for (const pick of picks.slice(0, MAX_PICKS)) {
    const server = servers.find((s) => s.name === pick.server);
    if (!server || (await checkConnect(server))) continue;
    let client: MCPClient | undefined;
    try {
      client = await within(createMCPClient({ transport: transportFor(server), maxRetries: 0 }));
      const listed = await within(client.experimental_listPrompts());
      const def = listed.prompts.find((p) => p.name === pick.name);
      if (!def) continue;
      const got = await within(client.experimental_getPrompt({ name: def.name, arguments: promptArguments(def.arguments, rest) }));
      const body = got.messages
        .map((m) => (m.content.type === "text" ? m.content.text : ""))
        .filter(Boolean)
        .join("\n\n");
      if (body.trim()) out.push(body);
    } catch (e) {
      console.error(`[mcp] prompt '${pick.name}' from '${pick.server}' failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      await client?.close().catch(() => {});
    }
  }
  return out;
}
