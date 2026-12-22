// Tests the real lib/ai/approval-gates.ts: EVERY unanswered gate in a turn is
// extracted (a turn can gate several calls at once — returning only the first
// left the others unanswerable and the turn could never finish).

import {
  approvalGatesFromParts,
} from "../lib/tools/parts.ts";
import { createAssert } from "./harness.mjs";

const approvalGateFromPart = (part) => approvalGatesFromParts([part])[0] ?? null;

export async function run() {
  const t = createAssert();

  const gate = (id, tool = "webFetch") => ({
    type: `tool-${tool}`,
    state: "approval-requested",
    approval: { id },
    toolCallId: `call-${id}`,
    input: { url: `https://example.com/${id}` },
  });

  {
    const part = gate("a1");
    const found = approvalGateFromPart(part);
    t.equal(found?.approvalId, "a1", "the approval id is read");
    t.equal(found?.toolName, "webFetch", "the tool name is read");
    t.equal(found?.toolCallId, "call-a1", "the tool call id is read");
    t.equal(
      JSON.stringify(found?.input),
      JSON.stringify({ url: "https://example.com/a1" }),
      "the input is read",
    );
  }

  {
    t.equal(approvalGateFromPart(null), null, "null is not a gate");
    t.equal(approvalGateFromPart({}), null, "an empty part is not a gate");
    t.equal(
      approvalGateFromPart({ type: "tool-webFetch", state: "approval-responded", approval: { id: "a" } }),
      null,
      "a decided gate is not pending",
    );
    t.equal(
      approvalGateFromPart({ type: "tool-webFetch", state: "approval-requested" }),
      null,
      "a gate without an approval id is not a gate",
    );
    t.equal(
      approvalGateFromPart({ type: "text", state: "approval-requested", approval: { id: "a" } }),
      null,
      "a text part is not a gate",
    );
    t.equal(
      approvalGateFromPart({ type: "tool-approval-request", state: "approval-requested", approval: { id: "a" } }),
      null,
      "a raw approval-request part is not a gate",
    );
  }

  {
    const gates = approvalGatesFromParts([gate("a1"), { type: "text", text: "hi" }, gate("a2", "webSearch")]);
    t.equal(gates.length, 2, "BOTH gates in one message are found");
    t.equal(gates[0].approvalId, "a1", "the first gate keeps its order");
    t.equal(gates[1].approvalId, "a2", "the second gate keeps its order");
    t.equal(gates[1].toolName, "webSearch", "the second gate keeps its tool");
  }

  {
    t.equal(approvalGatesFromParts(undefined).length, 0, "no parts yields no gates");
    t.equal(approvalGatesFromParts([]).length, 0, "an empty part list yields no gates");
  }

  {
    const messages = [
      { role: "user", parts: [] },
      { role: "assistant", parts: [gate("a1")] },
      { role: "assistant", parts: [gate("a2"), gate("a3")] },
    ];
    const gates = approvalGatesFromParts(messages[2].parts);
    t.equal(gates.length, 2, "both gates of the trailing turn are found");
    t.equal(gates[0].approvalId, "a2", "the first gate keeps its order");
    t.equal(gates[1].approvalId, "a3", "the second gate keeps its order");
  }

  const ask = { type: "tool-askUser", state: "input-available", toolCallId: "call9", input: { question: "?" } };
  t.equal(approvalGatesFromParts([ask])[0]?.approvalId, "call9", "an unanswered question is a gate keyed by its call");
  t.equal(approvalGatesFromParts([{ ...ask, state: "output-available" }]).length, 0, "an answered question is not");

  return { passed: t.passed, failed: t.failed };
}
