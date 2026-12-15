// Where the user's MCP servers may connect: public https servers only, unless LEOPARD_MCP_LOCAL=1 marks a local run,
// which also allows stdio and plain http. Every address a host name resolves to is checked, not just the first.
import { BlockList, isIP } from "node:net";
import { lookup } from "node:dns/promises";
import type { McpConnectConfig } from "./format";

const blocked = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) {
  blocked.addSubnet(net, bits, "ipv4");
}
for (const [net, bits] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) {
  blocked.addSubnet(net, bits, "ipv6");
}

function mappedV4(addr: string): string | null {
  const m = /^::ffff:(.+)$/i.exec(addr);
  if (!m) return null;
  if (isIP(m[1]) === 4) return m[1];
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(m[1]);
  if (!hex) return null;
  const n = (parseInt(hex[1], 16) << 16) | parseInt(hex[2], 16);
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

export function isPrivateAddress(raw: string): boolean {
  const addr = raw.replace(/^\[|\]$/g, "");
  const v4 = mappedV4(addr);
  if (v4) return blocked.check(v4, "ipv4");
  const family = isIP(addr);
  if (family === 4) return blocked.check(addr, "ipv4");
  if (family === 6) return blocked.check(addr, "ipv6");
  return false;
}

export function mcpLocalMode(env: Record<string, string | undefined> = process.env): boolean {
  return env.LEOPARD_MCP_LOCAL === "1";
}

const privateName = (host: string) => host === "localhost" || /\.(localhost|local|internal|home\.arpa)$/i.test(host);

async function resolveAll(host: string): Promise<string[]> {
  return (await lookup(host, { all: true })).map((a) => a.address);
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
  if (privateName(host) || isPrivateAddress(host)) return "That address is on a private network, which Leopard can't reach.";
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
