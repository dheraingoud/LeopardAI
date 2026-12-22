// A tool-call part must not keep a modelContent payload that a later result
// chunk no longer carries, or the model sees stale content from an earlier
// preliminary result.

import {
  LeopardMessageAccumulator,
} from "../leopard-ui/leopard-stream/src/core/accumulators/leopard-message-accumulator.ts";
import { createAssert } from "./harness.mjs";

async function collectStream(chunks) {
  const accumulator = new LeopardMessageAccumulator();
  const messages = [];

  const source = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });

  await source.pipeThrough(accumulator).pipeTo(
    new WritableStream({
      write(message) {
        messages.push(message);
      },
    }),
  );

  return messages;
}

const hasModelContent = (part) =>
  part !== undefined && Object.hasOwn(part, "modelContent");

export async function run() {
  const t = createAssert();

  {
    const messages = await collectStream([
      {
        type: "part-start",
        path: [],
        part: { type: "tool-call", toolCallId: "tc-1", toolName: "search" },
      },
      { type: "text-delta", path: [0], textDelta: "{}" },
      { type: "tool-call-args-text-finish", path: [0] },
      {
        type: "result",
        path: [0],
        result: "interim",
        isError: false,
        isPreliminary: true,
        modelContent: [{ type: "text", text: "Search in progress" }],
      },
      { type: "part-finish", path: [0] },
      { type: "result", path: [0], result: "done", isError: false },
      { type: "part-finish", path: [0] },
    ]);

    const preliminary = messages.find(
      (message) =>
        message.parts[0]?.type === "tool-call" &&
        message.parts[0].isPreliminary,
    );
    t.equal(
      preliminary?.parts[0]?.result,
      "interim",
      "the preliminary result is kept while it runs",
    );
    t.ok(
      preliminary?.parts[0]?.modelContent?.[0]?.text === "Search in progress",
      "the preliminary result carries its model content",
    );
    t.equal(
      messages.at(-1)?.parts[0]?.state,
      "result",
      "the final result lands on the tool-call part",
    );
    t.ok(
      !hasModelContent(messages.at(-1)?.parts[0]),
      "the final result clears a stale model content",
    );
    t.ok(
      !Object.hasOwn(messages.at(-1)?.parts[0] ?? {}, "isPreliminary"),
      "the final result clears the preliminary flag",
    );
  }

  {
    const messages = await collectStream([
      {
        type: "part-start",
        path: [],
        part: { type: "tool-call", toolCallId: "tc-1", toolName: "search" },
      },
      { type: "tool-call-args-text-finish", path: [0] },
      {
        type: "result",
        path: [0],
        result: "searching",
        isError: false,
        isPreliminary: true,
        modelContent: [{ type: "text", text: "Search in progress" }],
      },
      {
        type: "result",
        path: [0],
        result: "one match so far",
        isError: false,
        isPreliminary: true,
      },
    ]);

    const part = messages.at(-1)?.parts[0];
    t.equal(
      part?.result,
      "one match so far",
      "the later preliminary result replaces the earlier one",
    );
    t.ok(
      !hasModelContent(part),
      "a later preliminary result without model content clears the stale one",
    );
    t.ok(
      part?.status?.type === "running",
      "the tool-call part stays running while the result is preliminary",
    );
  }

  return { passed: t.passed, failed: t.failed };
}
