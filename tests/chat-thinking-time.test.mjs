// Saved replies keep how long each thought took.
import { persistUIStream } from "../lib/chat/persist.ts";
import { createAssert } from "./harness.mjs";
export async function run() {
  const t = createAssert();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const saved = [];
  const stream = new ReadableStream({ async start(c) {
    c.enqueue({ type: "start" });
    c.enqueue({ type: "reasoning-start", id: "r" });
    c.enqueue({ type: "reasoning-delta", id: "r", delta: "hm" });
    await wait(300);
    c.enqueue({ type: "reasoning-end", id: "r" });
    c.enqueue({ type: "text-start", id: "x" });
    await wait(300);
    c.enqueue({ type: "text-delta", id: "x", delta: "hi" });
    c.enqueue({ type: "text-end", id: "x" });
    c.enqueue({ type: "finish" });
    c.close();
  } });
  await persistUIStream({ stream, messageId: "m", save: async (m, s) => { saved.push([m, s]); } });
  const part = saved.at(-1)[0].parts.find((p) => p.type === "reasoning");
  t.ok(part.durationMs >= 280 && part.durationMs < 520, `thinking time stops when the thought ends (${part.durationMs})`);
  return { passed: t.passed, failed: t.failed };
}
