// Fails when a component uses a raw colour, or a colour class with no matching design token.
import { createAssert } from "./harness.mjs";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
const files = execSync("git ls-files components app", { encoding: "utf8" }).split("\n").filter((f) => f.endsWith(".tsx"));
const css = readFileSync("app/globals.css", "utf8");
const tokens = new Set([...css.matchAll(/--color-([\w-]+):/g)].map((m) => m[1]));
const allowed = new Set(["transparent", "current", "inherit", "none"]);
const raw = /(?:^|[\s"'`:!])((?:text|bg|border|ring|from|to|via|fill|stroke)-(?:\[(?:#|rgb)[^\]]*\]|(?:amber|red|emerald|green|blue|yellow|neutral|zinc|gray|slate)-\d+|white|black)(?:\/\S+)?)/g;
const rawAllowed = { "components/chat/artifact-panel.tsx": 1, "components/chat/leopard/image-lightbox.tsx": 1, "components/chat/leopard/widget-renderer.tsx": 1 };
const semantic = /(?:^|[\s"'`:!])(?:text|bg|border|ring|divide|outline|fill|stroke|from|to|via)-(foreground|background|brand|soft|muted-foreground|hairline|wash|fill-strong|fill|scrim|danger|success|warning|info|primary-foreground|primary|destructive-foreground|destructive|popover|card|border|ring|chart-\d|secondary|sidebar)(?=[/\s"'`])/g;
const bad = [];
for (const f of files) {
  const s = readFileSync(f, "utf8");
  const hits = [...s.matchAll(raw)].map((m) => m[1]);
  if (hits.length > (rawAllowed[f] ?? 0)) bad.push(`${f}: ${hits.join(" ")}`);
  for (const [, t] of s.matchAll(semantic)) if (!tokens.has(t) && !allowed.has(t)) bad.push(`${f}: missing --color-${t}`);
}
export function run() {
  const t = createAssert();
  t.equal(bad.join("; "), "", `${files.length} files use design tokens only`);
  return { passed: t.passed, failed: t.failed };
}
