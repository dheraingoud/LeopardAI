// Documents get the user's request and the earlier version; low-risk tools run unless a rule names them.
import { createAssert } from "./harness.mjs";
const { documentPrompt } = await import("../lib/artifacts/write.ts");
const { approvalPolicy } = await import("../lib/tools/approval.ts");
const { toolExists } = await import("../lib/tools/catalog.ts");
const { artifactsPrompt } = await import("../lib/ai/prompts.ts");
export async function run() {
  const t = createAssert();
  const p = documentPrompt({ title: "a.md", brief: "three tips", request: "make it short", current: "# Old" });
  for (const part of ["a.md", "three tips", "make it short", "# Old"]) t.ok(p.includes(part), `prompt carries ${part}`);
  t.ok(!documentPrompt({ title: "a.md" }).includes("Current content"), "no empty sections");
  process.env.TOOL_APPROVAL_RULES = "webFetch=ask";
  delete process.env.TOOL_APPROVAL_POLICY;
  const decide = async (name) => approvalPolicy(() => {}, { names: [], callIds: new Set() })({ toolCall: { toolName: name, toolCallId: "1" } });
  t.equal(await decide("webFetch"), "user-approval", "a rule that names a tool still asks");
  t.equal(await decide("createDocument"), "approved", "an unrelated rule leaves low-risk tools alone");
  t.equal(await decide("mcp__x__delete"), "user-approval", "MCP tools still ask");
  process.env.TOOL_APPROVAL_POLICY = "deny";
  t.equal(await decide("createDocument"), "denied", "a deny policy still wins");
  delete process.env.TOOL_APPROVAL_POLICY;
  t.ok(!/editDocument|updateDocument|requestSuggestions/.test(artifactsPrompt), "the prompt names no missing tool");
  t.ok(toolExists("webFetch") && toolExists("mcp__a__b") && !toolExists("editDocument"), "known tools are told apart");
  return { passed: t.passed, failed: t.failed };
}
