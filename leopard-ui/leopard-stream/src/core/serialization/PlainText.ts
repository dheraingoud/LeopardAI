import type { LeopardStreamEncoder } from "../LeopardStream";
import type { LeopardStreamChunk } from "../LeopardStreamChunk";
import {
  LeopardMetaTransformStream,
  type LeopardMetaStreamChunk,
} from "../utils/stream/LeopardMetaTransformStream";
import { LeopardTransformStream } from "../utils/stream/LeopardTransformStream";
import { PipeableTransformStream } from "../utils/stream/PipeableTransformStream";

export class PlainTextEncoder
  extends PipeableTransformStream<LeopardStreamChunk, Uint8Array<ArrayBuffer>>
  implements LeopardStreamEncoder
{
  headers = new Headers({
    "Content-Type": "text/plain; charset=utf-8",
  });

  constructor() {
    super((readable) => {
      const transform = new TransformStream<LeopardMetaStreamChunk, string>({
        transform(chunk, controller) {
          if (chunk.type === "text-delta" && chunk.meta.type === "text") {
            controller.enqueue(chunk.textDelta);
          }
        },
      });

      return readable
        .pipeThrough(new LeopardMetaTransformStream())
        .pipeThrough(transform)
        .pipeThrough(new TextEncoderStream());
    });
  }
}

export class PlainTextDecoder extends PipeableTransformStream<
  Uint8Array<ArrayBuffer>,
  LeopardStreamChunk
> {
  constructor() {
    super((readable) => {
      const transform = new LeopardTransformStream<string>({
        transform(chunk, controller) {
          controller.appendText(chunk);
        },
      });

      return readable
        .pipeThrough(new TextDecoderStream())
        .pipeThrough(transform);
    });
  }
}
