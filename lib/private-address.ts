// Tells whether a host or address is on a private network, so webFetch and MCP never reach Leopard's own machines.
// Covers loopback, private, link-local, CGNAT, multicast and reserved ranges, bracketed and IPv4-mapped IPv6, and local names.
import { BlockList, isIP } from "node:net";
import { lookup } from "node:dns/promises";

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

export const bareHost = (host: string) => host.replace(/^\[|\]$/g, "");

export function isPrivateAddress(raw: string): boolean {
  const addr = bareHost(raw);
  const v4 = mappedV4(addr);
  if (v4) return blocked.check(v4, "ipv4");
  const family = isIP(addr);
  if (family === 4) return blocked.check(addr, "ipv4");
  if (family === 6) return blocked.check(addr, "ipv6");
  return false;
}

export const isPrivateName = (host: string) => host === "localhost" || /\.(localhost|local|internal|home\.arpa)$/i.test(host);

export const isPrivateHost = (host: string) => isPrivateName(bareHost(host)) || isPrivateAddress(host);

export async function resolveAll(host: string): Promise<string[]> {
  return (await lookup(host, { all: true })).map((a) => a.address);
}
