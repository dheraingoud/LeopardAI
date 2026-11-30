import type {
  LeopardStreamChunk,
  PartInit,
} from "../../LeopardStreamChunk";

export type LeopardMetaStreamChunk =
  | (LeopardStreamChunk & {
      type: "text-delta" | "part-finish";
      meta: PartInit;
    })
  | (LeopardStreamChunk & {
      type: "result" | "tool-call-args-text-finish" | "tool-call-approval";
      meta: PartInit & { type: "tool-call" };
    })
  | (LeopardStreamChunk & {
      type: Exclude<
        LeopardStreamChunk["type"],
        | "text-delta"
        | "result"
        | "tool-call-args-text-finish"
        | "tool-call-approval"
        | "part-finish"
      >;
    });
export class LeopardMetaTransformStream extends TransformStream<
  LeopardStreamChunk,
  LeopardMetaStreamChunk
> {
  constructor() {
    const parts: (PartInit | undefined)[] = [];
    let stepStart = 0;

    super({
      transform(chunk, controller) {
        if (chunk.type === "step-reset") parts.fill(undefined, stepStart);
        if (chunk.type === "step-start" || chunk.type === "step-reset")
          stepStart = parts.length;
        if (chunk.type === "part-start") {
          if (chunk.path.length !== 0) {
            controller.error(new Error("Nested parts are not supported"));
            return;
          }
          parts.push(chunk.part);
          controller.enqueue(chunk);
          return;
        }

        if (
          chunk.type === "text-delta" ||
          chunk.type === "result" ||
          chunk.type === "part-finish" ||
          chunk.type === "tool-call-args-text-finish" ||
          chunk.type === "tool-call-approval"
        ) {
          if (chunk.path.length !== 1) {
            controller.error(
              new Error(`${chunk.type} chunks must have a path of length 1`),
            );
            return;
          }
          const idx = chunk.path[0]!;
          if (idx < 0 || idx >= parts.length) {
            controller.error(new Error(`Invalid path index: ${idx}`));
            return;
          }
          const part = parts[idx];
          if (!part) return;

          controller.enqueue({
            ...chunk,
            meta: part as any, 
          });
          return;
        }

        controller.enqueue(chunk);
      },
    });
  }
}
