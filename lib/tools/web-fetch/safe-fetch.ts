// Fetches a public page for webFetch: every host name is resolved and refused if any address is private,
// and redirects are followed by hand (up to 5) so each hop passes the same check.
import { isIP } from "node:net";
import { bareHost, isPrivateHost, resolveAll } from "@/lib/private-address";
import { resolveFetchHostPolicy } from "./host-policy";

type Deps = { resolve?: (host: string) => Promise<string[]>; fetchImpl?: (url: URL, init: RequestInit) => Promise<Response> };
export type PublicFetch = { ok: true; response: Response; url: URL } | { ok: false; reason: string };

const MAX_REDIRECTS = 5;

async function refused(url: URL, resolve: (host: string) => Promise<string[]>): Promise<string | null> {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "protocol_not_allowed";
  const verdict = resolveFetchHostPolicy(url.hostname);
  if (!verdict.allowed) return verdict.reason ?? "host_blocked";
  const host = bareHost(url.hostname);
  if (isIP(host)) return null;
  let addrs: string[];
  try {
    addrs = await resolve(host);
  } catch {
    return "host_not_found";
  }
  return addrs.length && !addrs.some(isPrivateHost) ? null : "private_or_reserved_host";
}

export async function fetchPublic(start: string | URL, init: RequestInit, deps: Deps = {}): Promise<PublicFetch> {
  const resolve = deps.resolve ?? resolveAll;
  const doFetch = deps.fetchImpl ?? ((url: URL, i: RequestInit) => fetch(url, i));
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const reason = await refused(url, resolve);
    if (reason) return { ok: false, reason };
    const response = await doFetch(url, { ...init, redirect: "manual" });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return { ok: true, response, url };
    await response.body?.cancel().catch(() => {});
    url = new URL(location, url);
  }
  return { ok: false, reason: "too_many_redirects" };
}
