import { isPrivateHost } from "@/lib/private-address";

// ═══════════════════════════════════════════════════════════════════════════
// SSRF gate for the webFetch tool (claude-code-docs/docs/permissions.md
// "WebFetch(domain:…)" + docs/mcp.md domain-safety preflight).
//
// A public webFetch must never be able to reach the operator's internal
// surface. We reject, in order:
//   1. Private / loopback / link-local / CGNAT / ULA / multicast / reserved
//      hosts and local names, bracketed and IPv4-mapped IPv6 included
//      (lib/private-address.ts). Names are resolved and redirects re-checked
//      in safe-fetch.ts.
//   2. Any host in the enforced LEOPARD_FETCH_DENYLIST (always blocks, wins over
//      everything).
//   3. If LEOPARD_FETCH_ALLOWLIST is set, any host not in it.
//
// Allowlist/denylist entries are comma-separated domains, where an entry may be
// an exact host ("docs.example.com") or a bare domain that also matches its
// subdomains ("example.com" → *.example.com). Matching is case-insensitive.
//
// Policy resolution is read per-call (process.env is mutable in tests) and is a
// pure function — unit-testable without touching the network.
// ═══════════════════════════════════════════════════════════════════════════

export type HostVerdict = { allowed: boolean; reason?: string };

function match(hostname: string, entries: string[]): boolean {
  const h = hostname.toLowerCase();
  for (const raw of entries) {
    const e = raw.trim().replace(/^\./, "").toLowerCase();
    if (!e) continue;
    if (h === e) return true;
    if (h.endsWith("." + e)) return true; // bare domain → *.example.com
  }
  return false;
}

function splitEnv(value: string | undefined): string[] {
  return (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

/** Resolve the operator allow/deny policy for a fetched host. Pure + env-aware. */
export function resolveFetchHostPolicy(
  hostname: string,
  opts?: {
    allowlist?: string;
    denylist?: string;
  },
): HostVerdict {
  const denylist = splitEnv(opts?.denylist ?? process.env.LEOPARD_FETCH_DENYLIST);
  const allowlist = splitEnv(opts?.allowlist ?? process.env.LEOPARD_FETCH_ALLOWLIST);

  // Always block internal/private — SSRF remote-host surface is the top threat.
  if (isPrivateHost(hostname)) {
    return { allowed: false, reason: "private_or_reserved_host" };
  }

  if (denylist.length && match(hostname, denylist)) {
    return { allowed: false, reason: "domain_blocked" };
  }

  // No allowlist → the public internet is the default surface.
  if (allowlist.length && !match(hostname, allowlist)) {
    return { allowed: false, reason: "domain_not_allowlisted" };
  }

  return { allowed: true };
}
