// SKILL.md format: YAML-style frontmatter (name, description, optional title and user-invocable) then the body.
// Pure and client-safe: the server registry, Convex, the skills dialog and skills.sh installs all parse through here.

export interface ParsedSkill {
  name: string;
  title: string;
  description: string;
  userInvocable: boolean;
  body: string;
}

export type ParseResult = { ok: true; skill: ParsedSkill } | { ok: false; error: string };

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const BUILTIN_SKILL_NAMES: readonly string[] = [
  "brainstorm", "code-gen", "code-review", "debug-mode", "deep-research", "diagram-clarity", "explain-sql", "frontend-design",
  "math-typeset", "mermaid-gen", "mobile-format", "optimize", "response-customization", "security-review", "skill-creator", "svg-gen",
];

export const isSkillName = (name: string) => NAME.test(name) && name.length <= 64;

function value(raw: string): unknown {
  const v = raw.trim();
  if (v === "true" || v === "false") return v === "true";
  if (v.startsWith("[") || v.startsWith('"')) {
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length > 1) return v.slice(1, -1);
  return v;
}

export function titleFromName(name: string): string {
  return name.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export function parseSkillFile(text: string): ParseResult {
  const m = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { ok: false, error: "The file has no frontmatter between --- lines." };
  const fields: Record<string, unknown> = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0 && !line.startsWith(" ")) fields[line.slice(0, i).trim()] = value(line.slice(i + 1));
  }
  const name = typeof fields.name === "string" ? fields.name : "";
  const description = typeof fields.description === "string" ? fields.description.trim() : "";
  const body = m[2].trim();
  if (!NAME.test(name) || name.length > 64) return { ok: false, error: "The name must be lowercase words joined by hyphens, 64 characters at most." };
  if (!description || description.length > 1024) return { ok: false, error: "The description must be 1 to 1024 characters." };
  if (!body) return { ok: false, error: "The skill has no instructions after the frontmatter." };
  return {
    ok: true,
    skill: {
      name,
      title: typeof fields.title === "string" && fields.title.trim() ? fields.title.trim() : titleFromName(name),
      description,
      userInvocable: fields["user-invocable"] !== false,
      body,
    },
  };
}

export type UserSkillInput = { name: string; title: string; description: string; body: string };

export function skillNameFrom(text: string): string {
  return text.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64).replace(/-+$/, "") || "skill";
}

export function firstLine(body: string): string {
  const line = body
    .split("\n")
    .map((l) => l.replace(/^[>*\-\s]+/, "").replace(/[*_`]/g, "").trim())
    .find((l) => l && !l.startsWith("#") && l !== "---");
  return (line ?? "").slice(0, 200);
}

export function userSkillFrom(title: string, text: string): UserSkillInput {
  const parsed = parseSkillFile(text);
  const base = parsed.ok
    ? { name: parsed.skill.name, title: parsed.skill.title, description: parsed.skill.description, body: parsed.skill.body }
    : { name: skillNameFrom(title), title: title.trim() || "Skill", description: "", body: text.trim() };
  const name = BUILTIN_SKILL_NAMES.includes(base.name) ? `${base.name}-mine` : base.name;
  return { ...base, name, description: base.description || firstLine(base.body) || `Custom skill: ${base.title}` };
}
