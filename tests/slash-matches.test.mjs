// Tests the real lib/slash-matches.ts: a query narrows by display name OR slug.
// Library skills take their slug from id, local ones from the kebab-cased name.

import { getSlashMatches } from "../lib/slash-matches.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  const local = (name, enabled = true) => ({
    id: `user-${name.toLowerCase().replaceAll(" ", "-")}`,
    name,
    body: "b",
    enabled,
  });

  const library = (name, slug, enabled = true) => ({
    id: `lib-${slug}`,
    name,
    body: "b",
    enabled,
    permanent: true,
  });

  const skills = [
    local("Web Fetch"),
    local("Diagram"),
    library("Frontend Design", "frontend-design"),
    local("Disabled One", false),
  ];

  const slugs = (value, list = skills) =>
    getSlashMatches(value, list)
      .map((m) => m.slug)
      .join(",");

  {
    t.equal(
      slugs("/"),
      "frontend-design,web-fetch,diagram",
      '"/" lists every enabled skill',
    );
    t.ok(
      !getSlashMatches("/", skills).some((m) => m.slug === "disabled-one"),
      "disabled skills excluded from the open menu",
    );
  }

  {
    t.equal(slugs("/web"), "web-fetch", '"/web" matches a local skill via its derived slug');
    t.equal(slugs("/fetch"), "", '"/fetch" matches neither name nor slug → empty');
    t.equal(slugs("/diag"), "diagram", '"/diag" matches via slug prefix');
  }

  {
    t.equal(slugs("/frontend"), "frontend-design", '"/frontend" matches a library skill via its id-derived slug');
    t.equal(slugs("/design"), "", '"/design" is mid-name, not a prefix → empty');
  }

  {
    const withProbe = [...skills, local("Probe Skill")];
    t.equal(slugs("/probe", withProbe), "probe-skill", '"/probe" matches via display name');
    t.equal(slugs("/Probe", withProbe), "probe-skill", "matching is case-insensitive");
  }

  {
    const list = [local("Diagram"), local("Diagram Pro")];
    t.equal(slugs("/diagram", list), "diagram,diagram-pro", "shared prefix keeps both");
  }

  {
    t.equal(getSlashMatches("web", skills).length, 0, "no leading slash → no matches");
    t.equal(getSlashMatches("", skills).length, 0, "empty value → no matches");
  }

  t.equal(getSlashMatches("/", undefined).length, 0, "undefined skills → empty");

  {
    const [match] = getSlashMatches("/web", skills);
    t.equal(match.slug, "web-fetch", "match exposes the slug");
    t.equal(match.name, "Web Fetch", "match exposes the name");
  }

  t.equal(slugs("/disabled"), "", "disabled skill unreachable even by exact slug");

  return { passed: t.passed, failed: t.failed };
}
