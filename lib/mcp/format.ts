// The MCP server format shared by the browser, Convex and the chat route: names, checks, JSON import and export.
// Pure, with no imports, so Convex functions can use it too.

export type McpTransport = "http" | "sse" | "stdio";

export type McpServerInput = {
  name: string;
  transport: McpTransport;
  url?: string;
  command?: string;
  headers?: Record<string, string>;
};

export type McpServerView = Omit<McpServerInput, "headers"> & { headerNames?: string[] };

export type McpToolPrefs = { disabledTools?: string[]; autoApproveTools?: string[] };

export type McpOAuthLink = { data: string; save(data: string, state?: string): Promise<void> };

export type McpConnectConfig = (
  | { name: string; type: "http" | "sse"; url: string; headers?: Record<string, string>; oauth?: McpOAuthLink }
  | { name: string; type: "stdio"; command: string; args?: string[] }
) & McpToolPrefs;

export function isSignedIn(oauth: string | undefined): boolean {
  if (!oauth) return false;
  try {
    return !!(JSON.parse(oauth) as { tokens?: { access_token?: string } }).tokens?.access_token;
  } catch {
    return false;
  }
}

export const MCP_TRANSPORTS: McpTransport[] = ["http", "sse", "stdio"];

export function isServerName(name: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) && name.length <= 32;
}

export function serverNameFrom(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "");
}

export function checkServer(s: McpServerInput): string | null {
  if (!isServerName(s.name)) return "A server name is lowercase letters and numbers joined by hyphens, up to 32 characters.";
  if (s.transport === "stdio") return s.command?.trim() ? null : "A stdio server needs a command to run.";
  if (!s.url?.trim()) return "A remote server needs an address.";
  try {
    const u = new URL(s.url.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
  } catch {
    return "A server address starts with http:// or https://.";
  }
  return null;
}

export function splitCommand(cmd: string): { command: string; args: string[] } {
  const parts = (cmd.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []).map((p) => p.replace(/^"|"$/g, ""));
  return { command: parts[0] ?? cmd, args: parts.slice(1) };
}

const joinCommand = (command: string, args: string[]) =>
  [command, ...args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");

export function toConnectConfig(s: McpServerInput & McpToolPrefs): McpConnectConfig {
  const prefs = {
    ...(s.disabledTools?.length ? { disabledTools: s.disabledTools } : {}),
    ...(s.autoApproveTools?.length ? { autoApproveTools: s.autoApproveTools } : {}),
  };
  if (s.transport === "stdio") {
    const { command, args } = splitCommand(s.command ?? "");
    return { name: s.name, type: "stdio", command, ...(args.length ? { args } : {}), ...prefs };
  }
  return { name: s.name, type: s.transport, url: s.url ?? "", ...(s.headers && Object.keys(s.headers).length ? { headers: s.headers } : {}), ...prefs };
}

function headersFrom(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) if (typeof v === "string" && k.trim()) out[k.trim()] = v;
  return Object.keys(out).length ? out : undefined;
}

export function serverFromJson(nameHint: string, value: unknown): McpServerInput | null {
  if (!value || typeof value !== "object") return null;
  const it = value as Record<string, unknown>;
  const name = serverNameFrom(typeof it.name === "string" ? it.name : nameHint);
  const args = Array.isArray(it.args) ? it.args.map(String) : [];
  const command = typeof it.command === "string" && it.command.trim() ? joinCommand(it.command.trim(), args) : undefined;
  const url = typeof it.url === "string" ? it.url.trim() : typeof it.endpoint === "string" ? it.endpoint.trim() : undefined;
  const transport: McpTransport =
    it.type === "stdio" || (it.type === undefined && command && !url) ? "stdio" : it.type === "sse" ? "sse" : "http";
  const headers = headersFrom(it.headers);
  const server: McpServerInput = transport === "stdio"
    ? { name, transport, command }
    : { name, transport, url, ...(headers ? { headers } : {}) };
  return checkServer(server) ? null : server;
}

export function parseMcpJson(raw: string): { ok: true; servers: McpServerInput[] } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "That isn't valid JSON." };
  }
  const holder = data && typeof data === "object" && !Array.isArray(data) ? (data as { mcpServers?: unknown }).mcpServers : undefined;
  const entries: [string, unknown][] = Array.isArray(data)
    ? data.map((v, i) => [`server-${i + 1}`, v])
    : Array.isArray(holder)
      ? holder.map((v, i) => [`server-${i + 1}`, v])
      : holder && typeof holder === "object"
        ? Object.entries(holder)
        : [];
  const servers = entries.map(([hint, v]) => serverFromJson(hint, v)).filter((s): s is McpServerInput => !!s);
  if (!servers.length) return { ok: false, error: "No servers found. Paste a list, or an object with an mcpServers field." };
  return { ok: true, servers };
}

export function toMcpJson(servers: McpServerView[]): string {
  const out: Record<string, unknown> = {};
  for (const s of servers) {
    if (s.transport === "stdio") {
      const { command, args } = splitCommand(s.command ?? "");
      out[s.name] = { type: "stdio", command, args };
    } else {
      out[s.name] = {
        type: s.transport,
        url: s.url,
        ...(s.headerNames?.length ? { headers: Object.fromEntries(s.headerNames.map((h) => [h, ""])) } : {}),
      };
    }
  }
  return JSON.stringify({ mcpServers: out }, null, 2);
}

export const MCP_PRESETS: McpServerInput[] = [
  { name: "github", transport: "http", url: "https://api.githubcopilot.com/mcp/" },
  { name: "filesystem", transport: "stdio", command: "npx -y @modelcontextprotocol/server-filesystem ./" },
  { name: "sequential-thinking", transport: "stdio", command: "npx -y @modelcontextprotocol/server-sequential-thinking" },
];
