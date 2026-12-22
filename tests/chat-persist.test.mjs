// Tests the real lib/chat/persist.ts against the real ai stream reader.

import { persistUIStream } from "../lib/chat/persist.ts";
import { createAssert, sleep } from "./harness.mjs";

function slow(chunks, gap) {
  return new ReadableStream({
    async start(c) {
      for (const x of chunks) {
        await sleep(gap);
        c.enqueue(x);
      }
      c.close();
    },
  });
}

export async function run() {
  const t = createAssert();
  const saves = [];
  const save = async (message, status) => {
    await sleep(5);
    saves.push({ status, message: structuredClone(message) });
  };
  const chunks = [
    { type: "start", messageId: "a1" },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: "Hel" },
    { type: "text-delta", id: "t", delta: "lo" },
    { type: "text-end", id: "t" },
    { type: "finish" },
  ];
  await persistUIStream({ stream: slow(chunks, 15), messageId: "a1", save, intervalMs: 20 });
  const last = saves.at(-1);
  t.equal(last.status, "completed", "last write is completed");
  t.equal(last.message.id, "a1", "server id kept");
  t.equal(last.message.parts.find((p) => p.type === "text").text, "Hello", "final text saved");
  t.equal(saves.filter((s) => s.status === "completed").length, 1, "completed written once");
  t.ok(saves.some((s) => s.status === "streaming"), "snapshots written while streaming");
  t.ok(saves.length < chunks.length, "snapshots are throttled");

  saves.length = 0;
  await persistUIStream({ stream: slow([{ type: "error", errorText: "boom" }], 1), messageId: "a2", save, intervalMs: 20 });
  t.equal(saves.length, 0, "an empty reply is never saved");

  saves.length = 0;
  const gate = { type: "tool-x", toolCallId: "c", state: "approval-responded", input: {}, approval: { id: "p", approved: true } };
  await persistUIStream({
    stream: slow([{ type: "start" }, { type: "tool-output-available", toolCallId: "c", output: "done" }, { type: "finish" }], 1),
    messageId: "a3",
    initial: { id: "a3", role: "assistant", parts: [gate] },
    save,
    intervalMs: 20,
  });
  t.equal(saves.at(-1).message.parts[0].output, "done", "continuation updates the existing part");

  return t;
}
