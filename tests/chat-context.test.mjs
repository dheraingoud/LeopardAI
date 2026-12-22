// Tests the real lib/ai/chat-context.ts: which turns may be folded into a
// chat's rolling summary, and where the live window may legally start.

import {
  buildSummarySource,
  clampSummary,
  clearToolOutputs,
  estimateContextTokens,
  extractiveSummary,
  isValidWindowStart,
  legalWindowStarts,
  messageText,
  planFold,
  resolveLiveWindow,
  summaryBlock,
  summaryPartsFor,
} from "../lib/ai/chat-context.ts";
import { estimateJsonTokens, getHistoryBudget } from "../lib/token-estimator.ts";
import { createAssert } from "./harness.mjs";

const user = (id, text) => ({ id, role: "user", parts: [{ type: "text", text }] });
const assistant = (id, text) => ({ id, role: "assistant", parts: [{ type: "text", text }] });
const toolTurn = (id, callId, output) => ({
  id,
  role: "assistant",
  parts: [
    { type: "tool-webFetch", toolCallId: callId, state: "output-available", output: output ?? "ok" },
  ],
});
const approvalTurn = (id, callId) => ({
  id,
  role: "assistant",
  parts: [{ type: "tool-approval-response", toolCallId: callId, state: "approval-responded" }],
});

const size = (messages) => messages.length;

export async function run() {
  const t = createAssert();

  {
    t.equal(messageText(user("a", "hello")), "hello", "message text is read from text parts");
    t.equal(messageText({ role: "user", content: "plain" }), "plain", "string content is read directly");
  }

  {
  }

  {
    t.equal(isValidWindowStart(user("a", "x")), true, "a user turn may start the live window");
    t.equal(isValidWindowStart(toolTurn("b", "c1")), true, "a UI tool turn may start the live window");
    t.equal(isValidWindowStart({ role: "tool", content: [] }), false, "a bare tool result may not start the live window");
    t.equal(isValidWindowStart(undefined), true, "an empty window is a legal start");
  }

  {
    const starts = legalWindowStarts([toolTurn("a", "c1"), user("b", "three")]);
    t.equal(starts[0], true, "a UI tool turn may lead the live window");
    t.equal(starts[1], true, "the window may start again after the tool turn");
  }

  {
    const history = [user("a", "one"), assistant("b", "two"), user("c", "three")];
    const window = resolveLiveWindow(history, "b");
    t.equal(window.live.length, 1, "the live window starts after the summarized turn");
    t.equal(window.live[0].id, "c", "the live window holds the turns after the watermark");
    t.equal(window.watermarkValid, true, "a matched watermark is valid");
  }

  {
    const history = [user("a", "one"), assistant("b", "two")];
    const window = resolveLiveWindow(history, "gone");
    t.equal(window.live.length, 2, "a stale watermark leaves the whole history live");
    t.equal(window.watermarkValid, false, "a watermark naming a missing turn is invalid");
  }

  {
    const history = [user("a", "one"), assistant("b", "two")];
    const window = resolveLiveWindow(history, undefined);
    t.equal(window.live.length, 2, "no watermark leaves the whole history live");
    t.equal(window.watermarkValid, true, "no watermark is valid");
  }

  {
    const twoTools = {
      id: "b",
      role: "assistant",
      parts: [
        { type: "tool-webFetch", toolCallId: "c1", state: "output-available", output: "first" },
        { type: "tool-webSearch", toolCallId: "c2", state: "output-available", output: "second" },
      ],
    };
    const history = [toolTurn("x", "c0", "old"), twoTools, toolTurn("z", "c3", "recent")];
    const cleared = clearToolOutputs(history, 1);
    const outputs = cleared.flatMap((m) =>
      m.parts.filter((p) => String(p.type).startsWith("tool-")).map((p) => p.output),
    );
    t.equal(outputs.length, 4, "every tool output is still present");
    t.equal(outputs[0].includes("cleared"), true, "the oldest tool output is cleared");
    t.equal(outputs[1].includes("cleared"), true, "the older part of a multi-tool turn is cleared");
    t.equal(outputs[2].includes("cleared"), true, "the newer part of a multi-tool turn is cleared too");
    t.equal(outputs[3], "recent", "the newest tool output survives");
    t.equal(history[1].parts[0].output, "first", "clearing does not mutate the input");
  }

  {
    const twoTools = {
      id: "b",
      role: "assistant",
      parts: [
        { type: "tool-webFetch", toolCallId: "c1", state: "output-available", output: "first" },
        { type: "tool-webSearch", toolCallId: "c2", state: "output-available", output: "second" },
      ],
    };
    const history = [twoTools, toolTurn("z", "c3", "recent")];
    const cleared = clearToolOutputs(history, 3);
    const outputs = cleared.flatMap((m) =>
      m.parts.filter((p) => String(p.type).startsWith("tool-")).map((p) => p.output),
    );
    t.equal(outputs[0], "first", "the first tool part of the kept turn survives");
    t.equal(outputs[1], "second", "the second tool part of the kept turn survives");
    t.equal(outputs[2], "recent", "the newest tool output survives");
  }

  {
    const history = [toolTurn("x", "c0", "old"), toolTurn("y", "c1", "new")];
    const cleared = clearToolOutputs(history, 5);
    t.equal(cleared, history, "nothing is cleared when every tool output is within the keep window");
  }

  {
    const pending = {
      id: "p",
      role: "assistant",
      parts: [{ type: "tool-webFetch", toolCallId: "c9", state: "input-available" }],
    };
    const history = [pending, toolTurn("y", "c1", "new")];
    const cleared = clearToolOutputs(history, 1);
    t.equal(cleared[0].parts[0].state, "input-available", "a tool call with no result is left alone");
    t.equal(cleared[1].parts[0].output, "new", "the newest tool output survives");
  }

  {
    const budget = getHistoryBudget(128000, 2000, 3000);
    t.equal(budget > 0, true, "a roomy window leaves the history a budget");
    const tight = getHistoryBudget(128000, 125000, 3000);
    t.equal(tight, 0, "an exhausted window leaves the history nothing");
    const negative = getHistoryBudget(1000, 2000, 3000);
    t.equal(negative, 0, "an over-subscribed window never yields a negative budget");
    const withMargin = getHistoryBudget(100000, 0, 0);
    t.equal(withMargin, 95000, "the safety margin is taken off the remaining window");
  }

  {
    const plan = planFold(
      [user("a", "one"), assistant("b", "two"), user("c", "three"), assistant("d", "four")],
      2,
      size,
      2,
    );
    t.equal(plan.keep.length, 2, "the window is the shortest suffix that fits");
    t.equal(plan.keep[0].id, "c", "the oldest turns leave the window first");
    t.equal(plan.folded.length, 2, "the folded turns are the leading ones");
    t.equal(plan.summaryParts.length, 2, "the folded turns are summarized");
    t.equal(plan.summaryParts[0].text, "one", "the folded user turn is summarized");
    t.equal(plan.viable, true, "the plan is viable");
  }

  {
    const plan = planFold([user("a", "one")], 100, size, 2);
    t.equal(plan.viable, false, "a history too short to reserve a tail is not viable");
    t.equal(plan.keep.length, 1, "nothing is folded when no plan is viable");
    t.equal(plan.summaryParts.length, 0, "no summary material when no plan is viable");
  }

  {
    const live = [toolTurn("a", "c1"), user("b", "three"), assistant("c", "four")];
    const plan = planFold(live, 2, size, 2);
    t.equal(plan.viable, true, "the tool turn can be dropped to fit the budget");
    t.equal(plan.keep[0].id, "b", "the window starts after the dropped tool turn");
    t.equal(plan.keep.length, 2, "the reserve tail is kept");
    t.equal(plan.summaryParts.length, 0, "a tool turn carries no prose to summarize");
  }

  {
    const live = [toolTurn("a", "c1"), user("b", "three"), assistant("c", "four")];
    const plan = planFold(live, 10, size, 2);
    t.equal(plan.keep.length, 3, "a window that already fits keeps every turn");
    t.equal(plan.folded.length, 0, "nothing is folded when the window fits");
  }

  {
    const mixed = {
      id: "x",
      role: "assistant",
      parts: [
        { type: "text", text: "fetching now" },
        { type: "tool-webFetch", toolCallId: "c1", state: "output-available" },
      ],
    };
    const parts = summaryPartsFor([mixed]);
    t.equal(parts.length, 1, "the prose of a tool-bearing turn is still summarized");
    t.equal(parts[0].text, "fetching now", "the prose is kept for the summary");
  }

  {
    const source = buildSummarySource("earlier summary", [
      { role: "user", text: "one" },
      { role: "assistant", text: "two" },
    ]);
    t.equal(source.includes("SUMMARY SO FAR:"), true, "the previous summary leads the source");
    t.equal(source.includes("USER:\none"), true, "the folded user turn is in the source");
    t.equal(source.includes("ASSISTANT:\ntwo"), true, "the folded assistant turn is in the source");
  }

  {
    const source = buildSummarySource(undefined, [{ role: "user", text: "one" }]);
    t.equal(source.includes("SUMMARY SO FAR:"), false, "no previous summary leaves no header");
  }

  {
    t.equal(clampSummary("  hi  "), "hi", "a summary is trimmed");
    const long = "x".repeat(20000);
    t.equal(clampSummary(long).length < 12100, true, "a long summary is clamped");
    t.equal(clampSummary(long).includes("earlier detail trimmed"), true, "the clamp says what it dropped");
  }

  {
    t.equal(summaryBlock(undefined), "", "no summary means no prompt block");
    t.equal(summaryBlock("  facts  ").includes("facts"), true, "the summary block carries the summary");


  }

  {
    const tokens = estimateContextTokens([user("a", "hello"), assistant("b", "world")]);
    t.equal(tokens > 0, true, "prose costs tokens");
    t.equal(estimateContextTokens([]), 0, "no messages cost nothing");
    const plain = estimateContextTokens([user("a", "hello")]);
    const withTool = estimateContextTokens([
      toolTurn("b", "c1", "x".repeat(4000)),
    ]);
    t.equal(withTool > plain, true, "tool output costs tokens");
  }

  {
    const reasoningTurn = {
      id: "r",
      role: "assistant",
      parts: [{ type: "reasoning", text: "thinking about the answer" }],
    };
    const reasoning = estimateContextTokens([reasoningTurn]);
    t.equal(reasoning > 4, true, "reasoning text costs tokens of its own");
    const reasoningLess = estimateContextTokens([
      { id: "r", role: "assistant", parts: [{ type: "reasoning", text: "hi" }] },
    ]);
    t.equal(reasoning > reasoningLess, true, "longer reasoning costs more");
  }

  {
    const inputTurn = {
      id: "i",
      role: "assistant",
      parts: [
        {
          type: "tool-webSearch",
          toolCallId: "c1",
          state: "input-available",
          input: { query: "x".repeat(600) },
        },
      ],
    };
    const withInput = estimateContextTokens([inputTurn]);
    const withoutInput = estimateContextTokens([
      { id: "i", role: "assistant", parts: [{ type: "tool-webSearch", toolCallId: "c1", state: "input-available" }] },
    ]);
    t.equal(withInput > withoutInput, true, "a tool call's input JSON costs tokens");
  }

  {
    t.equal(estimateJsonTokens(""), 0, "no JSON costs nothing");
    t.equal(estimateJsonTokens("a".repeat(30)), 10, "JSON is counted at three characters a token");
    t.equal(estimateJsonTokens("a".repeat(31)), 11, "a partial JSON token still costs one");
  }

  {
    const parts = [
      { role: "user", text: "build me a dashboard" },
      { role: "assistant", text: "here is the plan" },
    ];
    const fallback = extractiveSummary(undefined, parts);
    t.equal(fallback.includes("build me a dashboard"), true, "the fallback keeps the request");
    t.equal(fallback.includes("here is the plan"), true, "the fallback keeps the reply");
    t.equal(fallback.includes("extract fallback"), true, "the fallback says what it is");
    t.equal(extractiveSummary(undefined, []), "", "no material means no fallback");
    const carried = extractiveSummary("earlier facts", [{ role: "user", text: "more" }]);
    t.equal(carried.includes("earlier facts"), true, "the previous summary is carried forward");
  }

  {
    const parts = [
      { role: "user", text: "x".repeat(9000) },
      { role: "assistant", text: "y".repeat(9000) },
    ];
    const fallback = extractiveSummary(undefined, parts);
    t.equal(fallback.length < 12000, true, "the fallback stays inside the summary clamp");
    t.equal(fallback.includes("x".repeat(9000)), false, "the request is clipped");
  }

  return { passed: t.passed, failed: t.failed };
}
