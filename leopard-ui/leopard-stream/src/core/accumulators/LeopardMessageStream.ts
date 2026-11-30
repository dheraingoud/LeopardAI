import type { LeopardStream } from "../LeopardStream";
import type { LeopardMessage } from "../utils/types";
import { asAsyncIterableStream } from "../../utils/AsyncIterableStream";
import { LeopardMessageAccumulator } from "./leopard-message-accumulator";

export class LeopardMessageStream {
  public readonly readable: ReadableStream<LeopardMessage>;

  constructor(readable: ReadableStream<LeopardMessage>) {
    this.readable = readable;
  }

  static fromLeopardStream(stream: LeopardStream) {
    return new LeopardMessageStream(
      stream.pipeThrough(new LeopardMessageAccumulator()),
    );
  }

  async unstable_result(): Promise<LeopardMessage> {
    let last: LeopardMessage | undefined;
    for await (const chunk of this) {
      last = chunk;
    }

    if (!last) {
      return {
        role: "assistant",
        status: { type: "complete", reason: "unknown" },
        parts: [],
        content: [],
        metadata: {
          unstable_state: null,
          unstable_data: [],
          unstable_annotations: [],
          steps: [],
          custom: {},
        },
      };
    }
    return last;
  }

  [Symbol.asyncIterator]() {
    return asAsyncIterableStream(this.readable)[Symbol.asyncIterator]();
  }

  tee(): [LeopardMessageStream, LeopardMessageStream] {
    const [readable1, readable2] = this.readable.tee();
    return [
      new LeopardMessageStream(readable1),
      new LeopardMessageStream(readable2),
    ];
  }
}
