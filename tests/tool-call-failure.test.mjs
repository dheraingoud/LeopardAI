// End-to-end proof of the tool-failure chain against the REAL AI SDK.
//
// A tool call whose arguments fail the schema must not become a failed turn
// and must not loop. The SDK re-validates a repaired call, so the repair has
// to produce input the tool's own schema accepts — otherwise the SDK marks
// the call invalid, feeds the error back, and the model repeats it until the
// step cap (eight identical failure cards, no answer).

import { streamText } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { renderWidget } from "../lib/tools/render-widget/tool.ts";
import { repairToolCall } from "../lib/tools/repair.ts";
import { createAssert } from "./harness.mjs";

const toolCallModel = (input, prompts = null) =>
  new MockLanguageModelV3({
    doStream: async ({ prompt }) => {
      if (prompts) prompts.push(prompt);
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            controller.enqueue({
              type: "tool-call",
              toolCallId: "call_1",
              toolName: "renderWidget",
              input,
            });
            controller.enqueue({
              type: "finish",
              finishReason: { unified: "tool-calls", raw: "tool_calls" },
              usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
            });
            controller.close();
          },
        }),
      };
    },
  });

const runTool = async (input, prompts = null) => {
  const result = streamText({
    model: toolCallModel(input, prompts),
    tools: { renderWidget: renderWidget() },
    prompt: "hi",
    repairToolCall,
    stopWhen: ({ steps }) => steps.length >= 3,
  });
  const chunks = [];
  for await (const chunk of result.toUIMessageStream({
    onError: (e) => `ERR:${String(e)}`,
  })) {
    chunks.push(chunk);
  }
  return chunks;
};

export async function run() {
  const t = createAssert();

  {
    const chunks = await runTool(
      JSON.stringify({ _type: "gallery", images: [{ src: "https://example.com/a.png" }] }),
    );
    const types = chunks.map((c) => c.type);
    t.ok(
      !types.includes("tool-input-error"),
      "a repairable gallery call never becomes an input error",
    );
    t.ok(
      types.includes("tool-input-available"),
      "the repaired call reaches the tool",
    );
    t.ok(
      types.includes("tool-output-available"),
      "the repaired call produces an output",
    );
    t.ok(
      !types.includes("error"),
      "a failed tool call never becomes a stream-level error",
    );
    const input = chunks.find((c) => c.type === "tool-input-available")?.input;
    t.equal(
      input?.images?.[0]?.alt,
      "https://example.com/a.png",
      "the repair filled the missing alt",
    );
  }

  {
    const chunks = await runTool(
      JSON.stringify({
        _type: "chart",
        chartType: "bar",
        title: "Revenue",
        data: [{ label: "Jan", value: "oops" }],
      }),
    );
    const types = chunks.map((c) => c.type);
    t.ok(
      !types.includes("tool-input-error"),
      "a repairable chart call never becomes an input error",
    );
    t.ok(
      !types.includes("error"),
      "a repaired chart call never becomes a stream-level error",
    );
  }

  {
    const chunks = await runTool(
      JSON.stringify({ _type: "gallery", images: [{ src: "not-a-url", alt: "x" }] }),
    );
    const types = chunks.map((c) => c.type);
    t.ok(
      !types.includes("tool-input-error"),
      "an image with no usable url is still repaired away",
    );
    t.ok(
      !types.includes("error"),
      "an unrepairable image never becomes a stream-level error",
    );
  }

  {
    const prompts = [];
    await runTool(
      JSON.stringify({
        _type: "gallery",
        images: [{ src: "https://example.com/a.png", alt: "A" }],
      }),
      prompts,
    );
    const second = prompts[1];
    const toolMessage = second?.find((m) => m.role === "tool");
    const result = toolMessage?.content?.find((c) => c.type === "tool-result");
    t.ok(result !== undefined, "the model receives the tool result");
    const value = result?.output?.value;
    t.equal(
      typeof value,
      "string",
      "the tool result is text the model can read",
    );
    t.ok(
      String(value).includes("Rendered gallery widget"),
      "the tool result names the widget that was rendered",
    );
    t.ok(
      String(value).includes("visible in the chat"),
      "the tool result says the widget is on screen",
    );
    t.ok(
      String(value).includes("Do not call renderWidget again"),
      "the tool result tells the model not to re-render",
    );
    t.ok(
      !String(value).includes("example.com/a.png"),
      "the tool result does not echo the widget spec back",
    );
  }

  {
    const chunks = await runTool(
      JSON.stringify({
        _type: "table",
        title: "Q3",
        columns: ["Region", "Revenue"],
        rows: [["North", 1200]],
      }),
    );
    const output = chunks.find((c) => c.type === "tool-output-available")?.output;
    t.ok(
      String(output).includes("Rendered table widget"),
      "a table result names the widget",
    );
    t.ok(
      String(output).includes("1 row"),
      "a table result counts the rows",
    );
  }

  return { passed: t.passed, failed: t.failed };
}
