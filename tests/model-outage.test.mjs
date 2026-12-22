// Silent and down models: the header deadline, the fallback order and what is remembered.
process.env.NVIDIA_API_KEY_1 = process.env.NVIDIA_API_KEY_1 || "outage-key-1";
import { createServer } from "node:http";
import { createAssert } from "./harness.mjs";
const { nimKeyFetch } = await import("../lib/ai/nim-keys.ts");
const { buildFallbackModelChain } = await import("../lib/ai/fallback.ts");
const { streamWithFallback } = await import("../lib/chat/fallback-stream.ts");
const { getActiveModels } = await import("../lib/ai/models.ts");
const { statusFromRows } = await import("../lib/ai/model-status.ts");

export async function run() {
  const t = createAssert();
  const server = createServer((req, res) => {
    if (req.url === "/silent") return;
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (req.url === "/slow-body") { res.write("a"); setTimeout(() => res.end("b"), 250); return; }
    res.end("ok");
  });
  await new Promise((r) => server.listen(0, r));
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const f = nimKeyFetch(fetch, { headersMs: 100, headersWithMediaMs: 400 });
  const body = (extra = "") => JSON.stringify({ model: "m", stream: true, extra });

  let started = Date.now();
  let error = await f(url("/silent"), { method: "POST", body: body() }).catch((e) => e);
  t.equal(error?.name, "TimeoutError", "a model that sends no headers times out");
  t.ok(Date.now() - started < 350, "within the deadline");
  started = Date.now();
  error = await f(url("/silent"), { method: "POST", body: body("image_url") }).catch((e) => e);
  t.ok(Date.now() - started >= 380, "a turn with media waits longer");
  const slow = await f(url("/slow-body"), { method: "POST", body: body() });
  t.equal(await slow.text(), "ab", "the deadline ends once headers arrive");
  const stop = new AbortController();
  setTimeout(() => stop.abort(new Error("user stop")), 20);
  error = await f(url("/silent"), { method: "POST", body: body(), signal: stop.signal }).catch((e) => e);
  t.equal(error?.message, "user stop", "the caller's own abort still wins");
  server.closeAllConnections();
  server.close();

  const A = "minimaxai/minimax-m3.1-flash", B = "nvidia/nemotron-3.5-super-vl-120b-a12b", C = "nvidia/nemotron-3.5-lightning-30b-a3b";
  const now = 10_000_000;
  const status = statusFromRows([
    { modelId: A, ok: false, reason: "timeout", checkedAt: now },
    { modelId: B, ok: true, latencyMs: 900, checkedAt: now },
    { modelId: C, ok: true, latencyMs: 300, checkedAt: now },
    { modelId: "stepfun-ai/step-5-preview", ok: false, reason: "rate_limited", checkedAt: now },
    { modelId: "z-ai/glm-5.3-flash", ok: false, reason: "timeout", checkedAt: now - 60 * 60_000 },
  ], now);
  t.equal(status.get(A)?.down, true, "a fresh timeout means down");
  t.equal(status.has("stepfun-ai/step-5-preview"), false, "a rate limit is not an outage");
  t.equal(status.has("z-ai/glm-5.3-flash"), false, "an old failure is forgotten");
  t.equal(buildFallbackModelChain(A, { max: 2, status }).join(), [B, C].join(), "a down model is skipped, and equally fast models keep the catalogue order");
  const slowB = new Map([...status, [B, { down: false, latencyMs: 12_000 }]]);
  t.equal(buildFallbackModelChain(A, { max: 2, status: slowB })[0], C, "a fast model beats a slow one");
  t.equal(buildFallbackModelChain(B, { max: 2, status }).join(), [B, C].join(), "a healthy pick stays first");
  t.equal(buildFallbackModelChain(A, { max: 2, status, needs: ["image"] })[0], B, "an image turn goes to a healthy vision model");
  t.equal(buildFallbackModelChain(A, { max: 2 })[0], A, "with nothing known the pick is tried");
  const vision = new Map(getActiveModels().map((m) => [m.id, { down: true }]));
  const eye = getActiveModels().find((m) => m.supportsVision && m.id !== A).id;
  vision.set(eye, { down: false });
  t.equal(buildFallbackModelChain(A, { max: 3, needs: ["image"], status: vision }).join(), eye, "a known-down pick is not waited for again after the others fail");
  const allDown = new Map([...status, [B, { down: true }], [C, { down: true }]]);
  t.ok(!buildFallbackModelChain(A, { max: 2, status: allDown }).some((id) => allDown.get(id)?.down), "unknown models beat known-down ones");

  const reports = [];
  const fail = () => new ReadableStream({ start(c) { c.enqueue({ type: "error", errorText: "x" }); c.close(); } });
  const late = () => new ReadableStream({ start(c) { c.enqueue({ type: "text-delta", delta: "hi" }); c.enqueue({ type: "error", errorText: "x" }); c.close(); } });
  for await (const _ of streamWithFallback([fail, late], () => true, { report: (i, r, silent) => reports.push(silent) }));
  t.equal(reports.join(), "true,false", "a report says whether the model had answered anything");
  return { passed: t.passed, failed: t.failed };
}
