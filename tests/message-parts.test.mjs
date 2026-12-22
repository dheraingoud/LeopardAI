// Tests the real lib/ai/message-parts.ts: the wire must carry ONE part per
// tool call. Two parts for one call become two tool-call/tool-result pairs,
// and the provider rejects the duplicate id — the next message in the chat
// fails even though the turn itself succeeded.

import {
  dedupeToolParts,
  normalizeUIMessageParts,
} from "../lib/ai/message-parts.ts";
import { createAssert } from "./harness.mjs";

const tool = (toolCallId, state, extra = {}) => ({
  type: "tool-webFetch",
  toolCallId,
  state,
  ...extra,
});

export async function run() {
  const t = createAssert();

  {
    const parts = [
      tool("call-a", "input-available"),
      tool("call-a", "output-available", { output: "done" }),
    ];
    const out = dedupeToolParts(parts);
    t.equal(out.length, 1, "a duplicated tool call collapses to one part");
    t.equal(out[0].state, "output-available", "the most advanced copy wins");
  }

  {
    const parts = [
      { type: "reasoning", text: "thinking" },
      tool("call-a", "input-available"),
      tool("call-a", "output-available", { output: "done" }),
      { type: "text", text: "answer" },
    ];
    const out = dedupeToolParts(parts);
    t.equal(out.length, 3, "only the duplicate tool part is dropped");
    t.equal(out[0].type, "reasoning", "the reasoning part keeps its place");
    t.equal(out[1].state, "output-available", "the winner sits at the first position");
    t.equal(out[2].type, "text", "the answer keeps its place");
  }

  {
    const parts = [
      tool("call-a", "output-available", { output: "first" }),
      tool("call-a", "output-available", { output: "second" }),
    ];
    const out = dedupeToolParts(parts);
    t.equal(out.length, 1, "identical duplicates collapse");
    t.equal(out[0].output, "second", "the later copy wins a tie");
  }

  {
    const parts = [
      tool("call-a", "input-available"),
      tool("call-b", "input-available"),
    ];
    const out = dedupeToolParts(parts);
    t.equal(out.length, 2, "distinct tool calls are untouched");
  }

  {
    const parts = [
      { type: "tool-approval-request", toolCallId: "call-a", approvalId: "ap-1" },
      tool("call-a", "approval-requested"),
    ];
    const out = dedupeToolParts(parts);
    t.equal(out.length, 2, "the approval request part is never merged away");
  }

  {
    const parts = [
      { type: "tool-approval-request", toolCallId: "call-a", approvalId: "ap-1" },
      { type: "tool-approval-response", toolCallId: "call-a", approvalId: "ap-1" },
    ];
    const out = dedupeToolParts(parts);
    t.equal(out.length, 2, "the approval pair survives");
  }

  {
    const parts = [
      { type: "dynamic-tool", toolName: "x", toolCallId: "call-a", state: "input-available" },
      { type: "dynamic-tool", toolName: "x", toolCallId: "call-a", state: "output-error" },
    ];
    const out = dedupeToolParts(parts);
    t.equal(out.length, 1, "dynamic tool duplicates collapse too");
    t.equal(out[0].state, "output-error", "the error copy wins");
  }

  {
    const parts = [{ type: "text", text: "hi" }, { type: "text", text: "there" }];
    const out = dedupeToolParts(parts);
    t.equal(out.length, 2, "text parts are never merged");
  }

  {
    const parts = [tool("call-a", "input-available"), { type: "text", text: "x" }];
    const out = normalizeUIMessageParts(parts);
    t.equal(out.length, 2, "normalize keeps the parts it has");
    t.equal(
      normalizeUIMessageParts([{ type: "step-start" }, tool("call-a", "input-available")]).length,
      1,
      "normalize drops step-start",
    );
  }

  {
    const parts = [
      { type: "step-start" },
      tool("call-a", "input-available"),
      tool("call-a", "output-available", { output: "done" }),
    ];
    const out = normalizeUIMessageParts(parts);
    t.equal(out.length, 1, "normalize collapses a duplicated tool call");
    t.equal(out[0].state, "output-available", "the settled copy is the one kept");
  }

  {
    t.equal(dedupeToolParts([]).length, 0, "an empty part list stays empty");
    t.equal(normalizeUIMessageParts(undefined).length, 0, "undefined parts yield none");
  }

  return { passed: t.passed, failed: t.failed };
}
