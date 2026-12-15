// Internal skills registry — Anthropic-Skills-style blocks the model loads on
// demand: a one-line catalog in the system prompt, the body through loadSkill.
//
// Each skill is a `lib/skills/builtin/<name>/SKILL.md` with a frontmatter
// block (see ./format). The registry reads the files at server runtime so each SKILL.md stays the single source of truth.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSkillFile, type ParsedSkill } from "./format";

export type Skill = ParsedSkill;

export interface LibrarySkill {
  slug: string;
  name: string;
  description: string;
  body: string;
  enabled: boolean;
}

const BUILTIN_DIR = join(process.cwd(), "lib", "skills", "builtin");

let cache: Skill[] | null = null;

/**
 * All built-in skills with their instruction bodies loaded. A folder whose
 * SKILL.md is missing or invalid is skipped.
 */
export function listSkills(): Skill[] {
  if (cache) return cache;
  const skills: Skill[] = [];
  for (const dir of readdirSync(BUILTIN_DIR).sort()) {
    try {
      const parsed = parseSkillFile(readFileSync(join(BUILTIN_DIR, dir, "SKILL.md"), "utf8"));
      if (parsed.ok && parsed.skill.name === dir) skills.push(parsed.skill);
    } catch {
      continue;
    }
  }
  cache = skills;
  return skills;
}

/** Built-in skills the user can pick from the / menu and the skills dialog. */
export function listLibrarySkills(): LibrarySkill[] {
  return listSkills()
    .filter((s) => s.userInvocable)
    .map((s) => ({ slug: s.name, name: s.title, description: s.description, body: s.body, enabled: true }));
}

/** Find one built-in skill by name. */
export function getSkill(name: string): Skill | undefined {
  return listSkills().find((s) => s.name === name);
}

/** One line per skill, for the system prompt; the bodies stay out until loadSkill.
 *  The user's skills follow the built-ins, and never take a built-in's name. */
export function renderSkillCatalog(userSkills: Array<{ name: string; description: string }> = []): string {
  const builtin = listSkills();
  const taken = new Set(builtin.map((s) => s.name));
  return [...builtin, ...userSkills.filter((s) => !taken.has(s.name))].map((s) => `- ${s.name}: ${s.description}`).join("\n");
}
