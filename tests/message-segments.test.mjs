// How a message's stored parts become the ordered pieces the transcript draws.
import { createAssert } from "./harness.mjs";
import { buildSegments, collectSources, getMessageText, groupToolRuns, isRefusal, plainText } from "../lib/chat/message-segments.ts";

const tool = (name, state, extra = {}) => ({ type: `tool-${name}`, state, toolCallId: `${name}-${Math.random()}`, ...extra });
const kinds = (segs) => segs.map((s) => s.state ?? s.kind).join();

export function run() {
  const t = createAssert();
  const fetched = tool("webFetch", "output-available", { input: { url: "https://www.example.com/a" }, output: { ok: true } });

  t.equal(kinds(buildSegments([
    { type: "step-start" }, { type: "reasoning", text: "a", durationMs: 5 }, { type: "reasoning", text: "b" },
    { type: "text", text: "one " }, { type: "text", text: "two" }, fetched, { type: "reasoning", text: "c" }, { type: "text", text: "end" },
  ])), "reasoning,text,complete,reasoning,text", "neighbours join, order is kept");
  t.equal(buildSegments([{ type: "reasoning", text: "a", durationMs: 5 }])[0].durationMs, 5, "a thought keeps its time");
  t.equal(kinds(buildSegments([{ type: "reasoning", text: "x" }, { type: "text", text: "y" }], { hideReasoning: true })), "text", "thoughts can be left out");
  t.equal(kinds(buildSegments([{ type: "reasoning", text: "  " }, { type: "text", text: "" }])), "", "empty pieces are dropped");
  t.equal(buildSegments([{ type: "text", text: "a<tool_call>{}</tool_call>b" }])[0].content, "ab", "leaked tool syntax is removed");
  t.equal(buildSegments([{ type: "text", text: "one " }, { type: "text", text: "two" }])[0].content, "one two", "text pieces keep the space between them");

  const states = { "input-streaming": "streaming", "input-available": "pending", "approval-requested": "ask", "approval-responded": "pending", "output-available": "complete", "output-error": "error", "output-denied": "denied", interrupted: "skipped", odd: "unknown" };
  for (const [from, to] of Object.entries(states)) t.equal(buildSegments([tool("webFetch", from)])[0].state, to, `${from} shows as ${to}`);
  t.equal(buildSegments([tool("webFetch", "output-available", { preliminary: true })])[0].state, "pending", "a preliminary result is still running");
  t.equal(buildSegments([tool("webFetch", "input-available"), tool("webFetch", "input-available")]).length, 2, "two calls of one tool at once are two pieces");
  t.equal(buildSegments([{ type: "dynamic-tool", toolName: "mcp__x__y", state: "output-available" }])[0].toolName, "mcp__x__y", "connected tools show");
  t.equal(buildSegments([tool("webFetch", "output-error", { errorText: "no" })])[0].output, "no", "an error carries its text");
  t.equal(buildSegments([tool("webFetch", "input-available", { approval: { id: "1" } })])[0].gated, true, "a call behind an approval is marked");

  t.equal(kinds(buildSegments([tool("presentUI", "output-available")])), "surface", "a widget is a surface");
  t.equal(kinds(buildSegments([tool("presentUI", "output-error")])), "error", "a failed widget is an error, not an empty frame");
  t.equal(kinds(buildSegments([tool("madeUp", "output-error")])), "", "a failed call to a tool that does not exist is hidden");
  t.equal(kinds(buildSegments([tool("createDocument", "output-error")])), "error", "a failed document shows its error");
  t.equal(kinds(buildSegments([tool("createDocument", "output-error"), tool("createDocument", "output-available")])), "surface,surface", "unless another try worked");

  const spawn = (state, extra) => tool("spawn_agents", state, extra);
  const input = { tasks: [{ name: "a", kind: "research", task: "look" }] };
  let segs = buildSegments([spawn("output-error"), { type: "text", text: '{"tasks":[]}' }, spawn("input-available", { toolCallId: "s", input })]);
  t.equal(segs.length, 1, "one agents card, without the echoed task list");
  t.equal(segs[0].orch.agents[0].status, "pending", "agents start from the request");
  segs = buildSegments([{ type: "data-orchestration", data: { toolCallId: "s", agents: [{ name: "a", status: "running" }] } }, spawn("input-available", { toolCallId: "s", input })]);
  t.equal(segs[0].orch.agents[0].status, "running", "live progress wins over the request");
  segs = buildSegments([spawn("output-available", { input, output: { agents: [{ name: "a", kind: "research", status: "done" }] } })]);
  t.equal(segs[0].orch.done, true, "the result settles the card");

  const run3 = buildSegments([fetched, fetched, { type: "text", text: "x" }, fetched]);
  t.equal([...groupToolRuns(run3, false).leaders.keys()].join(), "0", "two finished calls in a row are grouped, one alone is not");
  t.equal(groupToolRuns(buildSegments([fetched, fetched]), true).leaders.size, 0, "the live tail is not grouped");
  t.equal(groupToolRuns(buildSegments([fetched, tool("webFetch", "output-error")]), false).leaders.size, 0, "failures stay visible");

  t.equal(collectSources(run3).map((s) => s.domain).join(), "example.com", "sources list each site once");
  t.equal(collectSources(buildSegments([{ ...fetched, output: { error: "http_error" } }])).length, 0, "a failed page is not a source");

  t.equal(getMessageText({ parts: [{ type: "text", text: "a" }, fetched, { type: "text", text: "b" }] }), "ab", "message text joins the text parts");
  t.ok(isRefusal("![x](y) I can't help with that") && !isRefusal("You can't lose"), "a refusal is recognised only at the start");
  t.equal(plainText("## Hi **you** [a](b)"), "Hi you a", "plain text drops the markup");
  return t;
}
