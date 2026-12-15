// Where the user's MCP servers may connect: public https servers only, except in a local run (next dev, or
// LEOPARD_MCP_LOCAL=1; =0 turns it off), which also allows stdio and plain http. Every address a host name resolves to is checked, not just the first.
import { isIP } from "node:net";
import { isPrivateAddress, isPrivateName, resolveAll } from "@/lib/private-address";
import type { McpConnectConfig } from "./format";

export { isPrivateAddress };

export function mcpLocalMode(env: Record<string, string | undefined> = process.env): boolean {
  if (env.LEOPARD_MCP_LOCAL === "1") return true;
  if (env.LEOPARD_MCP_LOCAL === "0") return false;
  return env.NODE_ENV === "development";
}

export async function checkConnect(
  server: McpConnectConfig,
  opts: { local?: boolean; resolve?: (host: string) => Promise<string[]> } = {},
): Promise<string | null> {
  const local = opts.local ?? mcpLocalMode();
  if (server.type === "stdio") {
    return local ? null : "Stdio servers run a program on Leopard's server, so they only work when Leopard runs locally.";
  }
  let url: URL;
  try {
    url = new URL(server.url);
  } catch {
    return "The server address isn't a valid web address.";
  }
  if (local) return url.protocol === "http:" || url.protocol === "https:" ? null : "The server address must use http or https.";
  if (url.protocol !== "https:") return "Remote servers must use https.";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isPrivateName(host) || isPrivateAddress(host)) return "That address is on a private network, which Leopard can't reach.";
  if (isIP(host)) return null;
  let addrs: string[];
  try {
    addrs = await (opts.resolve ?? resolveAll)(host);
  } catch {
    return `Leopard couldn't find ${host}.`;
  }
  if (!addrs.length) return `Leopard couldn't find ${host}.`;
  return addrs.some(isPrivateAddress) ? "That address is on a private network, which Leopard can't reach." : null;
}
