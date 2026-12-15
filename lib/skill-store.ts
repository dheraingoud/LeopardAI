"use client";

/**
 * Shared reactive store for skills. Backs both the client transport
 * (`getEnabledSkillBodies()` → /api/chat `skills`) and the "+ → add skill"
 * modal (merged built-in permanent skills + the user's own skills). Mirrors
 * /api/skills into the client; user skills come from and persist to Convex.
 *
 * Why a store (not just the hook/CSR): multiple independent surfaces — useChat
 * transport, SkillConfigModal, window-focus refresh — must read the same list
 * without prop-drilling. Any write re-emits, and UI re-renders via
 * `useSyncExternalStore`.
 */

import {
  loadPermanentToggles,
  savePermanentToggles,
  loadSkillOverrides,
  saveSkillOverrides,
  mergeSkills,
  getInvokedBodies,
  skillSlug,
  type LibrarySkill,
  type SkillConfig,
  type UserSkillRow,
} from "@/lib/skill-config";
import { parseSkillFile, userSkillFrom, type UserSkillInput } from "@/lib/skills/format";

export type SkillsWriter = {
  save: (skill: UserSkillInput & { source?: "user" | "skills.sh"; sourceRef?: string }) => Promise<unknown> | void;
  setEnabled: (name: string, enabled: boolean) => Promise<unknown> | void;
  remove: (name: string) => Promise<unknown> | void;
};

/** Built-in skills, as hydrated by `useSkillLibrary`. */
let library: LibrarySkill[] = [];

/** The user's own skills, as hydrated by `useUserSkills` from Convex. */
let userRows: UserSkillRow[] = [];

let writer: SkillsWriter | null = null;

/** The merged list (permanent + user) consumed by UI + transport. */
let merged: SkillConfig[] = seedMerged();

function seedMerged(): SkillConfig[] {
  // The merged panel starts empty; library rows arrive on the first
  // /api/skills load and user rows on the first Convex query.
  return mergeSkills([], []);
}

const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

function refreshMerged(): void {
  merged = mergeSkills(library, userRows);
  emit();
}

/** Hydrate the built-in library into the store (called by useSkillLibrary). */
export function setLibrary(rows: LibrarySkill[]): void {
  library = Array.isArray(rows) ? rows : [];
  refreshMerged();
}

/** Snapshot for `useSyncExternalStore`. */
export function getSkillsSnapshot(): SkillConfig[] {
  return merged;
}

export function subscribeSkills(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Hydrate the user's own skills from Convex (called by useUserSkills). */
export function setUserSkills(rows: UserSkillRow[]): void {
  userRows = Array.isArray(rows) ? rows : [];
  refreshMerged();
}

/** Where user-skill changes go; installed by useUserSkills once signed in. */
export function setSkillsWriter(next: SkillsWriter | null): void {
  writer = next;
}

function userRow(id: string): UserSkillRow | undefined {
  return userRows.find((s) => `user-${s.name}` === id);
}

/** Add a skill from a title and pasted text (a SKILL.md keeps its own name). */
export async function addUserSkill(title: string, text: string): Promise<void> {
  const parsed = parseSkillFile(text);
  if (!parsed.ok && text.trimStart().startsWith("---")) {
    throw new Error(`This looks like a SKILL.md, but ${parsed.error.charAt(0).toLowerCase()}${parsed.error.slice(1)}`);
  }
  const skill = userSkillFrom(title, text);
  if (userRows.some((s) => s.name === skill.name)) {
    throw new Error(`You already have a skill called /${skill.name}. Edit that one or pick another name.`);
  }
  await writer?.save(skill);
}

/** Add a skill found on skills.sh, as checked by /api/skills/registry/<id>. */
export async function installRegistrySkill(found: { id: string; installable: boolean; reason?: string; skill?: UserSkillInput }): Promise<void> {
  if (!found.installable || !found.skill) throw new Error(found.reason ?? "This skill can't be added.");
  const skill = found.skill;
  if (userRows.some((s) => s.sourceRef === found.id)) throw new Error(`/${skill.name} is already installed.`);
  if (userRows.some((s) => s.name === skill.name)) {
    throw new Error(`You already have a skill called /${skill.name}. Remove it first to install this one.`);
  }
  await writer?.save({ ...skill, source: "skills.sh", sourceRef: found.id });
}

/** A save error as the user should read it: the Convex request wrapper removed. */
export function skillErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) return "Could not save the skill.";
  return err.message.match(/Uncaught Error: (.+)/)?.[1]?.trim() ?? err.message;
}

/** Switch any skill on or off: library toggles live in prefs, user skills in Convex. */
export async function setSkillEnabled(id: string, enabled: boolean): Promise<void> {
  if (id.startsWith("lib-")) return togglePermanentSkill(id.replace(/^lib-/, ""), enabled);
  const row = userRow(id);
  if (!row) return;
  userRows = userRows.map((s) => (s === row ? { ...s, enabled } : s));
  refreshMerged();
  await writer?.setEnabled(row.name, enabled);
}

/** Delete one of the user's own skills; built-ins cannot be removed. */
export async function deleteUserSkill(id: string): Promise<void> {
  const row = userRow(id);
  if (!row) return;
  userRows = userRows.filter((s) => s !== row);
  refreshMerged();
  await writer?.remove(row.name);
}

/** Flip a library (permanent) skill's per-install enabled toggle. */
export function togglePermanentSkill(slug: string, enabled: boolean): void {
  const toggles = loadPermanentToggles();
  toggles[slug] = enabled;
  savePermanentToggles(toggles);
  refreshMerged();
}

/** Enabled skill bodies, for /api/chat injection. */
export function getEnabledSkillBodies(): string[] {
  return merged.filter((s) => s.enabled).map((s) => s.body.trim());
}

/** Slash-invoked skill bodies for a user message — only `/<slug>` skills fire. */
export function getInvokedSkillBodies(text: string): string[] {
  return getInvokedBodies(merged, text);
}

/** Edit a skill body. Permanent (library) skills get a local override (the
 *  built-in skill is shared across accounts — never written back); user
 *  skills are saved to Convex. */
export function updateSkillBody(id: string, body: string): void {
  const target = merged.find((s) => s.id === id);
  if (!target) return;
  if (target.permanent) {
    const overrides = loadSkillOverrides();
    overrides[skillSlug(target)] = body;
    saveSkillOverrides(overrides);
  } else {
    const row = userRow(id);
    if (!row) return;
    userRows = userRows.map((s) => (s === row ? { ...s, body } : s));
    void writer?.save({ name: row.name, title: row.title, description: row.description, body });
  }
  refreshMerged();
}

/** Revert a permanent skill's local override back to the library body. */
export function resetSkillOverride(id: string): void {
  const target = merged.find((s) => s.id === id);
  if (!target?.permanent) return;
  const overrides = loadSkillOverrides();
  delete overrides[skillSlug(target)];
  saveSkillOverrides(overrides);
  refreshMerged();
}