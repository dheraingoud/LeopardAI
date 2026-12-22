// The reason a failed tool shows in the chat.
import { createAssert } from "./harness.mjs";
const { toolFailureText, HUNG_APPROVAL_ERROR } = await import("../lib/tools/parts.ts");
export async function run() {
  const t = createAssert();
  const eq = (a, b, n) => t.ok(a === b, n);
eq(toolFailureText({ state: "output-error", errorText: "The site did not answer." }), "The site did not answer.", "error text is shown");
eq(toolFailureText({ state: "output-error", errorText: HUNG_APPROVAL_ERROR }), HUNG_APPROVAL_ERROR, "interrupted approval stays recognisable");
eq(toolFailureText({ output: { error: "http_error", status: 404 } }), "The page answered with status 404.", "http status is explained");
eq(toolFailureText({ output: { error: "search_failed", detail: "timeout" } }), "timeout", "detail wins over the code");
eq(toolFailureText({ output: { error: "host_blocked" } }), "Host blocked.", "a code reads as words");
eq(toolFailureText({ state: "output-error", errorText: "a\nb\n   at stack" }), "a", "stack traces are cut");
eq(toolFailureText({}), "This step did not finish.", "nothing known");
  return { passed: t.passed, failed: t.failed };
}
