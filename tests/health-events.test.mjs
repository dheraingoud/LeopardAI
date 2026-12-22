// Tests the real lib/health-events.ts: the SSE frame splitter that drives the
// per-model dot flip, and the checking→ok/down verdict + badge wording.

import {
  healthLabel,
  healthStatusFor,
  speedLabel,
  takeHealthEvent,
} from "../lib/health-events.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  {
    const { event, rest } = takeHealthEvent(
      'data: {"type":"start","models":["a","b"]}\n\ndata: {"type":"done"}',
    );
    t.equal(event?.type, "start", "start frame parsed");
    t.equal(event?.models?.length, 2, "start frame carries every model id");
    t.equal(rest, 'data: {"type":"done"}', "the incomplete tail is kept for the next read");
  }

  {
    const { event, rest } = takeHealthEvent(
      'data: {"type":"result","result":{"id":"m1","ok":true,"latencyMs":12}}\n\n',
    );
    t.equal(event?.type, "result", "result frame parsed");
    t.equal(event?.result?.id, "m1", "result frame carries the model id");
    t.equal(event?.result?.ok, true, "result frame carries the verdict");
    t.equal(rest, "", "a complete frame leaves no tail");
  }

  {
    const { event } = takeHealthEvent("data: not-json\n\n");
    t.equal(event, null, "a malformed frame yields no event instead of throwing");
  }

  {
    const { event } = takeHealthEvent("data: {\"type\":\"start\"");
    t.equal(event, null, "a partial frame yields no event yet");
  }

  {
    const { event } = takeHealthEvent(
      'data: {"type":"error","message":"boom"}\n\n',
    );
    t.equal(event?.type, "error", "error frame parsed");
    t.equal(event?.message, "boom", "error frame carries the message");
  }

  {
    t.equal(healthStatusFor({ ok: true }), "ok", "a model that answered is ok");
    t.equal(healthStatusFor({ ok: false }), "down", "a model that did not answer is down");
  }

  {
    t.equal(
      healthLabel({ ok: false, status: "checking" }),
      undefined,
      "a model still being probed carries no down badge",
    );
    t.equal(
      healthLabel({ ok: false, status: "down" }),
      "Currently down",
      "a model that failed its probe reads Currently down",
    );
    t.equal(
      healthLabel({ ok: true, status: "ok" }),
      undefined,
      "a healthy model carries no down badge",
    );
    t.equal(healthLabel(undefined), undefined, "an unknown model carries no badge");
  }

  {
    t.equal(speedLabel({ ok: true }), undefined, "a fast model carries no speed badge");
    t.equal(speedLabel({ ok: true, speed: "slow" }), "Slow", "a slow model reads Slow");
    t.equal(
      speedLabel({ ok: true, speed: "very_slow" }),
      "Very slow",
      "a very slow model reads Very slow",
    );
    t.equal(
      speedLabel({ ok: false, speed: "slow" }),
      undefined,
      "a down model carries no speed badge",
    );
  }

  return { passed: t.passed, failed: t.failed };
}
