// Slash-command matching, extracted from components/chat/slash-menu.tsx.
// Explicit .ts extension (allowImportingTsExtensions) so tests can import it.

import { skillSlug, type SkillConfig } from "./skill-config.ts";
import { firstLine } from "./skills/format.ts";

export type SlashMatch = {
  skill: SkillConfig;
  slug: string;
  description: string;
  group: "builtin" | "user";
};

export function getSlashMatches(
  value: string,
  skills: readonly SkillConfig[] | undefined,
): SlashMatch[] {
  if (!skills || !value.startsWith("/")) return [];
  const query = value.slice(1).toLowerCase();
  const matches = skills
    .filter((s) => s.enabled)
    .map((s): SlashMatch => ({
      skill: s,
      slug: skillSlug(s),
      description: s.description?.trim() || firstLine(s.body),
      group: s.permanent ? "builtin" : "user",
    }))
    .filter(({ skill, slug }) => {
      if (!query) return true;
      return (
        skill.name.toLowerCase().startsWith(query) || slug.startsWith(query)
      );
    });
  return [
    ...matches.filter((m) => m.group === "builtin"),
    ...matches.filter((m) => m.group === "user"),
  ];
}

/** The input with the trailing `/query` fragment the menu was opened from removed. */
export function dropSlashFragment(input: string): string {
  return input.replace(/(^|\s)\/[\w-]*$/, "$1");
}

/** The text actually sent: each picked skill as a `/slug` token in front. */
export function withPickedSkills(text: string, slugs: readonly string[]): string {
  return [...slugs.map((s) => `/${s}`), text].filter(Boolean).join(" ");
}
