// Every public Convex function must check who is calling, or be on the short list of open ones.
import { readFileSync, readdirSync } from "node:fs";
import { createAssert } from "./harness.mjs";
const OPEN = new Set(["chats.getShared", "retention.status"]);
export function run() {
  const t = createAssert();
  for (const file of readdirSync("convex").filter((f) => f.endsWith(".ts") && !f.startsWith("_"))) {
    const src = readFileSync(`convex/${file}`, "utf8");
    const starts = [...src.matchAll(/^export const (\w+) = (query|mutation|action)\(/gm)];
    for (const m of starts) {
      const name = `${file.slice(0, -3)}.${m[1]}`;
      if (OPEN.has(name)) continue;
      const next = src.indexOf("\nexport const", m.index + 5);
      const body = src.slice(m.index, next < 0 ? undefined : next);
      const guard = m[2] === "query" ? /await (isCaller|callerId)\(ctx/ : /await requireCaller\(ctx/;
      t.ok(guard.test(body), `${name} checks its caller`);
    }
  }
  t.ok(/NODE_ENV === "development"/.test(readFileSync("lib/dev-user.ts", "utf8")), "the login bypass is development only");
  return { passed: t.passed, failed: t.failed };
}
