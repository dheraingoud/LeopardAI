// Server-side client for the skills.sh API (v1): curated and search lists, one skill's SKILL.md and its security audits.
// Calls carry the deployment's Vercel OIDC token; SKILLS_SH_URL points tests at a mock. Results are cached in memory.
import { parseSkillFile, userSkillFrom, type UserSkillInput } from "./format";

export type RegistryListItem = { id: string; name: string; source: string; installs: number; url: string };
export type AuditStatus = "pass" | "warn" | "fail" | "unaudited";
export type RegistrySkill = {
  id: string;
  url: string;
  audit: { status: AuditStatus; findings: Array<{ provider: string; status: string; summary: string }> };
  otherFiles: number;
  installable: boolean;
  reason?: string;
  skill?: UserSkillInput;
};

export class RegistryError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const ID = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*){1,2}$/;
const LIST_TTL = 60_000;
const DETAIL_TTL = 300_000;
const cache = new Map<string, { at: number; ttl: number; value: unknown }>();

function base(): string {
  return (process.env.SKILLS_SH_URL ?? "https://skills.sh/api/v1").replace(/\/$/, "");
}

async function get<T>(path: string, token: string | undefined, ttl: number, allow404 = false): Promise<T | null> {
  if (!token) throw new RegistryError(503, "skills.sh can only be reached when Leopard runs on Vercel, which gives it a sign-in token.");
  const key = `${base()}${path}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as T;
  const res = await fetch(key, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
  if (allow404 && res.status === 404) return null;
  const body = (await res.json().catch(() => null)) as { message?: string } | null;
  if (!res.ok) throw new RegistryError(res.status, body?.message ?? `skills.sh answered ${res.status}.`);
  if (cache.size > 200) cache.clear();
  cache.set(key, { at: Date.now(), ttl, value: body });
  return body as T;
}

type ApiSkill = RegistryListItem & { slug: string; isDuplicate?: boolean };
const item = (s: ApiSkill): RegistryListItem => ({ id: s.id, name: s.name, source: s.source, installs: s.installs, url: s.url });

/** The curated list for an empty or one-letter query, otherwise a search. */
export async function listRegistry(query: string, token: string | undefined): Promise<RegistryListItem[]> {
  const q = query.trim();
  if (q.length >= 2) {
    const res = await get<{ data: ApiSkill[] }>(`/skills/search?q=${encodeURIComponent(q)}&limit=30`, token, LIST_TTL);
    return (res?.data ?? []).filter((s) => !s.isDuplicate).map(item);
  }
  const res = await get<{ data: Array<{ skills: ApiSkill[] }> }>("/skills/curated", token, LIST_TTL);
  return (res?.data ?? [])
    .flatMap((o) => o.skills)
    .filter((s) => !s.isDuplicate)
    .sort((a, b) => b.installs - a.installs)
    .slice(0, 30)
    .map(item);
}

const RANK: Record<string, number> = { pass: 1, warn: 2, fail: 3 };

/** One skill's SKILL.md, parsed into what would be saved, with its worst audit result. */
export async function registrySkill(id: string, token: string | undefined): Promise<RegistrySkill> {
  if (!ID.test(id) || id.split("/").some((part) => part === "." || part === "..")) {
    throw new RegistryError(400, `"${id}" is not a skills.sh skill id.`);
  }
  const [detail, audits] = await Promise.all([
    get<{ files: Array<{ path: string; contents: string }> | null }>(`/skills/${id}`, token, DETAIL_TTL),
    get<{ audits: Array<{ provider: string; status: string; summary: string }> }>(`/skills/audit/${id}`, token, DETAIL_TTL, true),
  ]);
  const findings = (audits?.audits ?? []).map(({ provider, status, summary }) => ({ provider, status, summary }));
  const worst = findings.reduce<AuditStatus>((w, f) => ((RANK[f.status] ?? 0) > (RANK[w] ?? 0) ? (f.status as AuditStatus) : w), findings.length ? "pass" : "unaudited");
  const files = detail?.files ?? [];
  const main = files
    .filter((f) => f.path === "SKILL.md" || f.path.endsWith("/SKILL.md"))
    .sort((a, b) => a.path.length - b.path.length)[0];
  const out: RegistrySkill = {
    id,
    url: `https://skills.sh/${id}`,
    audit: { status: worst, findings },
    otherFiles: main ? files.length - 1 : files.length,
    installable: false,
  };
  if (worst === "fail") return { ...out, reason: "It failed a security audit, so Leopard won't add it." };
  if (!main) return { ...out, reason: "skills.sh has no SKILL.md for it yet." };
  const parsed = parseSkillFile(main.contents);
  if (!parsed.ok) return { ...out, reason: `Its SKILL.md is not valid: ${parsed.error}` };
  return { ...out, installable: true, skill: userSkillFrom(parsed.skill.title, main.contents) };
}
