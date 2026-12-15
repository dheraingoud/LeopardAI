// Slash-command matching, extracted from components/chat/slash-menu.tsx.
// Explicit .ts extension (allowImportingTsExtensions) so tests can import it.

import { skillSlug, type SkillConfig } from "./skill-config.ts";
import { firstLine } from "./skills/format.ts";

export type SlashMatch = {
  id: string;
  name: string;
  slug: string;
  description: string;
  group: "builtin" | "user" | "mcp";
};

export type SlashPrompt = { server: string; name: string; description?: string };

export function getSlashMatches(
  value: string,
  skills: readonly SkillConfig[] | undefined,
  prompts: readonly SlashPrompt[] = [],
): SlashMatch[] {
  if (!value.startsWith("/")) return [];
  const query = value.slice(1).toLowerCase();
  const fromSkills = (skills ?? [])
    .filter((s) => s.enabled)
    .map((s): SlashMatch => ({
      id: s.id,
      name: s.name,
      slug: skillSlug(s),
      description: s.description?.trim() || firstLine(s.body),
      group: s.permanent ? "builtin" : "user",
    }));
  const fromPrompts = prompts
    .filter((p) => /^[\w-]+$/.test(p.name))
    .map((p): SlashMatch => {
      const slug = `mcp__${p.server}__${p.name}`;
      return { id: slug, name: p.name, slug, description: p.description?.trim() || `Prompt from ${p.server}`, group: "mcp" };
    });
  const matches = [...fromSkills, ...fromPrompts].filter(({ name, slug }) => {
    if (!query) return true;
    return name.toLowerCase().startsWith(query) || slug.startsWith(query);
  });
  return [
    ...matches.filter((m) => m.group === "builtin"),
    ...matches.filter((m) => m.group === "user"),
    ...matches.filter((m) => m.group === "mcp"),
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
