// Tests the real lib/chat/fallback-stream.ts.

import { streamWithFallback } from "../lib/chat/fallback-stream.ts";
import { createAssert } from "./harness.mjs";

const from = (chunks) => () =>
  new ReadableStream({
    start(c) {
      for (const x of chunks) c.enqueue(x);
      c.close();
    },
  });

async function collect(stream) {
  const out = [];
  for await (const x of stream) out.push(x);
  return out;
}

export async function run() {
  const t = createAssert();
  const retryable = (text) => text.includes("429");
  const start = { type: "start", messageId: "m" };
  const ok = [start, { type: "text-delta", id: "t", delta: "ok" }, { type: "finish" }];

  let second = 0;
  const secondOk = () => { second++; return from(ok)(); };

  let out = await collect(streamWithFallback([from([start, { type: "error", errorText: "429 busy" }]), secondOk], retryable));
  t.equal(second, 1, "retryable error before content moves to the next model");
  t.equal(out.filter((c) => c.type === "start").length, 1, "failed attempt leaves nothing behind");
  t.equal(out.some((c) => c.type === "error"), false, "failed attempt error hidden");

  second = 0;
  out = await collect(streamWithFallback([from([start, { type: "reasoning-delta", id: "r", delta: "x" }, { type: "error", errorText: "429" }]), secondOk], retryable));
  t.equal(second, 0, "no retry once content was sent");
  t.equal(out.at(-1).type, "error", "late error is surfaced");

  second = 0;
  out = await collect(streamWithFallback([from([{ type: "error", errorText: "bad request" }]), secondOk], retryable));
  t.equal(second, 0, "non-retryable error is not retried");
  t.equal(out[0].errorText, "bad request", "and is surfaced");

  out = await collect(streamWithFallback([from([{ type: "error", errorText: "429 a" }]), from([{ type: "error", errorText: "429 b" }])], retryable));
  t.equal(out.at(-1).errorText, "429 b", "last attempt error surfaces");

  out = await collect(streamWithFallback([() => { throw new Error("429 thrown"); }, from(ok)], retryable));
  t.equal(out.length, 3, "a thrown attempt also falls back");

  second = 0;
  out = await collect(streamWithFallback([from([start, { type: "abort", reason: "429 timeout" }]), secondOk], retryable));
  t.equal(second, 1, "an abort before content falls back when retryable");

  const finals = [];
  const report = (attempt, reason, silent, final) => finals.push([attempt, final]);
  await collect(streamWithFallback([from([{ type: "error", errorText: "429 a" }]), from([{ type: "error", errorText: "429 b" }])], retryable, { report }));
  t.equal(JSON.stringify(finals), "[[0,false],[1,true]]", "only the failure the user sees is reported as final");
  finals.length = 0;
  await collect(streamWithFallback([() => { throw new Error("broken"); }, from(ok)], retryable, { report })).catch(() => {});
  t.equal(JSON.stringify(finals), "[[0,true]]", "a thrown failure that is not retried is final");

  return t;
}
