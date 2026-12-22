// The forked diagrammatic text helpers must survive the label shapes a model
// can emit: a missing label used to throw "reading 'length'" inside every
// chart that measures text.

import { textWidth, truncate } from "../leopard-ui/diagrammatic/src/core/text.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  t.equal(truncate(undefined, 11, 200), "", "truncate tolerates undefined");
  t.equal(truncate(null, 11, 200), "", "truncate tolerates null");
  t.equal(truncate(42, 11, 200), "42", "truncate renders a number label");
  t.equal(textWidth(undefined, 11), 0, "textWidth of undefined is zero");
  t.equal(textWidth(null, 11), 0, "textWidth of null is zero");
  t.equal(textWidth("ab", 10), 12, "textWidth keeps its measurement");
  t.equal(truncate("abcdef", 10, 200), "abcdef", "truncate keeps a fitting label");
  t.equal(truncate("abcdef", 10, 1), "", "truncate drops an unfitting label");

  return { passed: t.passed, failed: t.failed };
}
