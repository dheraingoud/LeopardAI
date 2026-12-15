"use client";

/**
 * SkillConfig — persistence for the "+ → add skill" surface. Mirrors
 * Claude Code's ~/.claude/skills concept: each skill is a name + a body (the
 * instructions/definition that gets injected into context). Persisted in
 * Convex (the `userSkills` table).
 *
 * Two tiers:
 *  - LIBRARY skills — the built-ins in lib/skills/builtin, served by /api/skills
 *    (same on every account). Permanent + non-removable, but toggleable per-install.
 *  - USER skills — the user's own "+ → add skill" entries in Convex.
 * The UI merges them: library skills first (with a "Permanent" tag), then local.
 * Only ENABLED skills' bodies ride the /api/chat payload for injection.
 */

import { getPrefsSnapshot, writePrefs } from "./prefs-cache.ts";
import type { UserSkillInput } from "./skills/format.ts";

export type SkillConfig = {
  id: string;
  name: string;
  description?: string;
  body: string;
  /** original filename if added from a file picker */
  filename?: string;
  enabled: boolean;
  /** library skills are global/permanent — non-removable, toggleable */
  permanent?: boolean;
  /** TRUE when a permanent skill's body is locally overridden (edited). */
  overridden?: boolean;
};

/** A built-in skill as it comes back from /api/skills. */
export type LibrarySkill = {
  slug: string;
  name: string;
  description: string;
  body: string;
  enabled: boolean;
};

/** A user skill row as it comes back from Convex `userSkills.listMine`. */
export type UserSkillRow = UserSkillInput & { enabled: boolean; source?: "user" | "skills.sh"; sourceRef?: string };

function asRecord<T>(value: unknown): Record<string, T> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, T>;
}

/** Per-install body edits for PERMANENT (library) skills. The built-in skill
 *  is shared across accounts, so an edit can't write back to it — it's stored
 *  as a per-account override that wins on merge. slug → edited body. */
export function loadSkillOverrides(): Record<string, string> {
  if (typeof window === "undefined") return {};
  return asRecord<string>(getPrefsSnapshot().skillOverrides);
}

export function saveSkillOverrides(overrides: Record<string, string>): void {
  if (typeof window === "undefined") return;
  writePrefs({ skillOverrides: overrides });
}

/** Library-skill toggle state (slug → enabled), persisted per-account.
 *  Stored separately so it survives edits to the local skill list and so the
 *  built-in set can never be removed — only flipped on/off. */
export function loadPermanentToggles(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  return asRecord<boolean>(getPrefsSnapshot().permanentToggles);
}

export function savePermanentToggles(toggles: Record<string, boolean>): void {
  if (typeof window === "undefined") return;
  writePrefs({ permanentToggles: toggles });
}

/** Merge built-in library skills (permanent) with the user's local skills.
 *  Library skills come first, flagged permanent; enabled = table default
 *  overridden by any saved per-install toggle. Local skills keep their own
 *  enabled state (defaulting on). */
export function mergeSkills(
  library: LibrarySkill[],
  user: UserSkillRow[],
): SkillConfig[] {
  const toggles = loadPermanentToggles();
  const overrides = loadSkillOverrides();
  const lib: SkillConfig[] = (library ?? []).map((s) => {
    const body = overrides[s.slug];
    return {
      id: `lib-${s.slug}`,
      name: s.name,
      description: s.description,
      body: body ?? s.body,
      enabled: toggles[s.slug] ?? s.enabled,
      permanent: true,
      overridden: body !== undefined,
    };
  });
  const mine: SkillConfig[] = (user ?? []).map((s) => ({
    id: `user-${s.name}`,
    name: s.title,
    description: s.description,
    body: s.body,
    enabled: s.enabled,
  }));
  return [...lib, ...mine];
}

/** Slug for a skill — library skills carry `lib-<slug>`, user skills `user-<name>`. */
export function skillSlug(s: SkillConfig): string {
  return s.id.replace(/^(lib|user)-/, "");
}

/**
 * Slash-command invocation. A skill body is injected ONLY when the user message
 * invokes it with `/<slug>` (e.g. `/frontend-design build me a hero`). Returns
 * the bodies of enabled skills whose slug appears as a `/token` in `text`.
 * Matches `/slug` at a word boundary; disabled skills never fire.
 */
export function getInvokedBodies(all: SkillConfig[], text: string): string[] {
  if (!text) return [];
  const invoked = new Set(
    [...text.matchAll(/\/([a-z0-9][a-z0-9-]*)/gi)].map((m) => m[1].toLowerCase()),
  );
  if (invoked.size === 0) return [];
  return all
    .filter((s) => s.enabled && invoked.has(skillSlug(s)))
    .map((s) => s.body.trim())
    .filter(Boolean);
}