// Internal skills registry — Anthropic-Skills-style blocks that inject
// instruction bodies into the system prompt when contextually relevant.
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

/**
 * Skills whose triggers appear in the given input, at most one per name.
 * Used to inject `auto` skills into the system prompt based on recent chat
 * context. Cheap substring match — no NLP, by design.
 */
export function getRelevantSkills(input: string): Skill[] {
  const haystack = input.toLowerCase();
  return listSkills().filter(
    (s) =>
      s.auto &&
      s.triggers.some((t) => haystack.includes(t.toLowerCase())),
  );
}

/** The full instruction block for a set of skills, or empty string if none. */
export function renderSkillBlocks(skills: Skill[]): string {
  if (skills.length === 0) return "";
  const blocks = skills
    .map((s) => `## ${s.name}\n${s.body.trim()}`)
    .join("\n\n---\n\n");
  return `\n\n## Instructions\n${blocks}`;
}
