// Tests the real lib/chat/tool-parts.ts: a FAILED tool must not mount its
// renderer (a failed renderWidget must not paint a TABLE skeleton next to the
// red "Tool call failed" card). In-flight tools keep rendering so their
// surface can fill in progressively.

import {
  isToolPart,
  rendersAskUserChip,
  selectRenderableToolParts,
} from "../lib/tools/parts.ts";
import { createAssert } from "./harness.mjs";

const hasToolOutput = (part) => selectRenderableToolParts(part ? [part] : [], part?.type).length === 1 && isToolPart(part);

export async function run() {
  const t = createAssert();

  const widget = (state, extra = {}) => ({
    type: "tool-renderWidget",
    state,
    ...extra,
  });

  {
    t.equal(isToolPart({ type: "tool-webFetch" }), true, "tool-* is a tool part");
    t.equal(isToolPart({ type: "dynamic-tool" }), true, "dynamic-tool is a tool part");
    t.equal(isToolPart({ type: "text" }), false, "text is not a tool part");
    t.equal(isToolPart(null), false, "null is not a tool part");
  }

  {
  }

  {
    t.equal(hasToolOutput(widget("output-available")), true, "output-available may render");
    t.equal(hasToolOutput(widget("input-available")), true, "an in-flight call may render (progressive)");
    t.equal(hasToolOutput(widget("input-streaming")), true, "streaming input may render (progressive)");
    t.equal(hasToolOutput(widget("approval-requested")), true, "a gated call may render its pending surface");
    t.equal(hasToolOutput(widget("approval-responded")), true, "a decided call may render");
    t.equal(hasToolOutput(widget("output-error", { output: "boom" })), false, "output-error may not render");
    t.equal(hasToolOutput(widget("output-denied")), false, "output-denied may not render");
    t.equal(hasToolOutput(widget("interrupted")), false, "interrupted may not render");
    t.equal(hasToolOutput({ type: "text", state: "output-available" }), false, "non-tool parts may not render");
    t.equal(hasToolOutput(null), false, "null part may not render");
    t.equal(hasToolOutput(undefined), false, "undefined part may not render");
    t.equal(hasToolOutput({ type: "dynamic-tool", state: "output-available" }), true, "dynamic-tool output may render");
    t.equal(hasToolOutput({ type: "dynamic-tool", state: "output-error" }), false, "a failed dynamic-tool may not render");
  }

  {
    const parts = [
      widget("output-available", { id: 1 }),
      widget("output-error", { id: 2 }),
      widget("output-available", { id: 3 }),
      { type: "tool-createDocument", state: "output-available", id: 4 },
      { type: "tool-createDocument", state: "output-error", id: 5 },
    ];
    const widgets = selectRenderableToolParts(parts, "tool-renderWidget");
    t.equal(widgets.length, 2, "only the successful widgets survive");
    t.equal(widgets[0].id, 1, "first successful widget kept");
    t.equal(widgets[1].id, 3, "second successful widget kept");
    const docs = selectRenderableToolParts(parts, "tool-createDocument");
    t.equal(docs.length, 1, "only the successful document survives");
    t.equal(docs[0].id, 4, "successful document kept");
    t.equal(selectRenderableToolParts([], "tool-renderWidget").length, 0, "empty input yields nothing");
  }

  {
    t.equal(rendersAskUserChip("complete"), true, "a settled askUser renders the question chip");
    t.equal(rendersAskUserChip("pending"), true, "a decided askUser renders the question chip");
    t.equal(rendersAskUserChip("error"), false, "a failed askUser does not render the question chip");
    t.equal(rendersAskUserChip("denied"), false, "a denied askUser does not render the question chip");
    t.equal(rendersAskUserChip(undefined), true, "an unknown state renders the question chip");
  }

  return { passed: t.passed, failed: t.failed };
}
