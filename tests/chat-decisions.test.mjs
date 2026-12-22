// Tests the real lib/chat/decisions.ts.

import { mergeClientDecisions, supersedePending } from "../lib/chat/decisions.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();
  const gate = { type: "tool-research_deep", toolCallId: "c1", state: "approval-requested", input: { q: "real" }, approval: { id: "a1" } };
  const ask = { type: "tool-askUser", toolCallId: "c2", state: "input-available", input: { question: "?" } };
  const stored = [{ type: "text", text: "hi" }, gate, ask];

  const allow = mergeClientDecisions(stored, [{ ...gate, state: "approval-responded", input: { q: "forged" }, approval: { id: "a1", approved: true } }]);
  t.equal(allow.changed, true, "an approval is applied");
  t.equal(allow.parts[1].state, "approval-responded", "gate is responded");
  t.equal(allow.parts[1].approval.approved, true, "decision kept");
  t.equal(allow.parts[1].input.q, "real", "client cannot rewrite tool input");

  const wrongId = mergeClientDecisions(stored, [{ ...gate, state: "approval-responded", approval: { id: "zz", approved: true } }]);
  t.equal(wrongId.changed, false, "a mismatched approval id is ignored");

  const answered = mergeClientDecisions(stored, [{ ...ask, state: "output-available", output: { answer: "red" } }]);
  t.equal(answered.parts[2].output.answer, "red", "askUser answer applied");

  const forged = mergeClientDecisions(stored, [{ ...gate, state: "output-available", output: "pwned" }]);
  t.equal(forged.changed, false, "client cannot supply output for a server tool");

  const closed = supersedePending(stored);
  t.equal(closed[1].state, "output-denied", "pending gate closed when superseded");
  t.equal(closed[1].approval.approved, false, "closed as not approved");
  t.equal(closed[2].state, "output-error", "unanswered question closed");
  t.equal(closed[0].text, "hi", "other parts untouched");

  return t;
}
