// SKILL.md format: YAML-style frontmatter (name, description, optional title, triggers, auto, user-invocable) then the body.
// Pure and client-safe: the server registry, the skills dialog and skills.sh installs all parse through here.

export interface ParsedSkill {
  name: string;
  title: string;
  description: string;
  triggers: string[];
  auto: boolean;
  userInvocable: boolean;
  body: string;
}

export type ParseResult = { ok: true; skill: ParsedSkill } | { ok: false; error: string };

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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
  const triggers = Array.isArray(fields.triggers) ? fields.triggers.filter((t): t is string => typeof t === "string") : [];
  return {
    ok: true,
    skill: {
      name,
      title: typeof fields.title === "string" && fields.title.trim() ? fields.title.trim() : titleFromName(name),
      description,
      triggers,
      auto: fields.auto === true,
      userInvocable: fields["user-invocable"] !== false,
      body,
    },
  };
}
