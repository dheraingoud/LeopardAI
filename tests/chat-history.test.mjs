// Tests the real lib/chat/history.ts.

import { rowsToUIMessages } from "../lib/chat/history.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();
  const gate = { type: "tool-x", toolCallId: "c", state: "approval-requested", input: {}, approval: { id: "p" } };
  const rows = [
    { _id: "db1", role: "user", content: "legacy text" },
    { _id: "db2", id: "a1", role: "assistant", parts: [gate, { type: "tool-y", toolCallId: "d", state: "interrupted", input: {} }] },
    { _id: "db3", id: "u2", role: "user", parts: [{ type: "text", text: "next" }], model: "m" },
    { _id: "db4", id: "a2", role: "assistant", parts: [] },
    { _id: "db5", id: "u2", role: "user", parts: [{ type: "text", text: "dupe id" }] },
    { _id: "db6", id: "a3", role: "assistant", parts: [gate] },
  ];
  const out = rowsToUIMessages(rows);

  t.equal(out[0].id, "db1", "row without client id uses the row id");
  t.equal(out[0].parts[0].text, "legacy text", "legacy content becomes a text part");
  t.equal(out[1].parts[0].state, "output-denied", "an old unanswered gate is closed");
  t.equal(out[1].parts[1].state, "output-error", "legacy interrupted state becomes an SDK state");
  t.equal(out.some((m) => m.id === "a2"), false, "empty replies are dropped");
  t.equal(out.filter((m) => m.id === "u2").length, 1, "duplicate ids collapse");
  t.equal(out.at(-1).parts[0].state, "approval-requested", "the latest gate stays open");

  return t;
}
