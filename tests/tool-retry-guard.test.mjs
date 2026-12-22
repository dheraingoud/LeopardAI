// Tests the anti-loop guard for invalid tool calls: the directive must name
// the broken fields after the first failure and forbid the repeat after the
// second. Without it a model that cannot fix its arguments re-issues the
// identical broken call until the step cap.

import {
  lastInvalidToolCall,
  repeatedToolCall,
  repeatedToolCallDirective,
  toolRetryDirective,
} from "../lib/tools/retry-guard.ts";
import { createAssert } from "./harness.mjs";

const invalidStep = (toolName, input, paths = []) => ({
  content: [
    {
      type: "tool-call",
      toolName,
      input,
      invalid: true,
      error: {
        name: "AI_InvalidToolInputError",
        cause: {
          cause: {
            issues: paths.map((path) => ({
              path: path.map((seg) => seg),
              message: "Invalid input",
            })),
          },
        },
      },
    },
  ],
});

const validStep = {
  content: [{ type: "tool-call", toolName: "webSearch", input: { query: "x" } }],
};

const successStep = (toolName, input) => ({
  content: [{ type: "tool-call", toolName, input }],
});

export async function run() {
  const t = createAssert();

  t.equal(toolRetryDirective([]), null, "no invalid call yields no directive");
  t.equal(toolRetryDirective([validStep]), null, "a valid call yields no directive");
  t.equal(toolRetryDirective(undefined), null, "missing steps yield no directive");

  {
    const call = lastInvalidToolCall([
      invalidStep("renderWidget", { _type: "gallery" }, [["images", 0, "alt"]]),
    ]);
    t.ok(call !== null, "an invalid call is detected");
    t.equal(call.toolName, "renderWidget", "the tool name is read");
    t.equal(call.paths.length, 1, "the broken field path is read");
    t.equal(call.paths[0], "images[0].alt", "the field path is readable");
    t.equal(call.repeats, 1, "a first failure is not a repeat");
  }

  {
    const directive = toolRetryDirective([
      invalidStep("renderWidget", { _type: "gallery" }, [["images", 0, "alt"]]),
    ]);
    t.ok(directive !== null, "the first failure produces a directive");
    t.ok(
      directive.includes("images[0].alt"),
      "the directive names the broken field",
    );
    t.ok(
      directive.includes("corrected arguments"),
      "the directive asks for corrected arguments",
    );
    t.ok(
      !directive.includes("Do NOT call"),
      "the first failure does not forbid the tool",
    );
  }

  {
    const directive = toolRetryDirective([
      invalidStep("renderWidget", { _type: "gallery" }, [["images", 0, "alt"]]),
      invalidStep("renderWidget", { _type: "gallery" }, [["images", 0, "alt"]]),
    ]);
    t.ok(directive !== null, "the repeat produces a directive");
    t.ok(
      directive.includes("Do NOT call renderWidget"),
      "the repeat forbids calling the tool again",
    );
    t.ok(
      directive.includes("plain text"),
      "the repeat tells the model to answer in text",
    );
  }

  {
    const directive = toolRetryDirective([
      invalidStep("renderWidget", { _type: "gallery" }),
      invalidStep("renderWidget", { _type: "table" }),
    ]);
    t.ok(
      directive !== null && !directive.includes("Do NOT call"),
      "a different broken call is not treated as a repeat",
    );
  }

  {
    const directive = toolRetryDirective([
      invalidStep("renderWidget", { _type: "gallery" }),
    ]);
    t.ok(
      directive !== null && !directive.includes("The invalid fields were"),
      "a failure without field paths omits the field list",
    );
  }

  t.equal(repeatedToolCallDirective([]), null, "no calls yield no repeat directive");
  t.equal(
    repeatedToolCallDirective(undefined),
    null,
    "missing steps yield no repeat directive",
  );
  t.equal(
    repeatedToolCallDirective([validStep]),
    null,
    "a single call is not a repeat",
  );

  {
    const call = repeatedToolCall([
      successStep("renderWidget", { _type: "gallery" }),
      successStep("renderWidget", { _type: "gallery" }),
    ]);
    t.ok(call !== null, "an identical repeated call is detected");
    t.equal(call.toolName, "renderWidget", "the repeated tool name is read");
    t.equal(call.repeats, 2, "the repeat count is read");
  }

  {
    const directive = repeatedToolCallDirective([
      successStep("renderWidget", { _type: "gallery" }),
      successStep("renderWidget", { _type: "gallery" }),
    ]);
    t.ok(directive !== null, "the repeat produces a directive");
    t.ok(
      directive.includes("Do NOT call renderWidget"),
      "the repeat forbids calling the tool again",
    );
    t.ok(
      directive.includes("plain text"),
      "the repeat tells the model to answer in text",
    );
  }

  {
    const directive = repeatedToolCallDirective([
      successStep("renderWidget", { _type: "gallery" }),
      successStep("renderWidget", { _type: "chart" }),
    ]);
    t.equal(
      directive,
      null,
      "two different calls are not treated as a repeat",
    );
  }

  {
    const directive = repeatedToolCallDirective([
      invalidStep("renderWidget", { _type: "gallery" }),
      invalidStep("renderWidget", { _type: "gallery" }),
    ]);
    t.equal(
      directive,
      null,
      "invalid calls are not counted as successful repeats",
    );
  }

  return { passed: t.passed, failed: t.failed };
}
