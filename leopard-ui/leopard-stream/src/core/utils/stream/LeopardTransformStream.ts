import type { LeopardStreamChunk } from "../../LeopardStreamChunk";
import {
  type LeopardStreamController,
  createLeopardStreamController,
} from "../../modules/leopard-stream";

type LeopardTransformerFlushCallback = (
  controller: LeopardStreamController,
) => void | PromiseLike<void>;

type LeopardTransformerStartCallback = (
  controller: LeopardStreamController,
) => void | PromiseLike<void>;

type LeopardTransformerTransformCallback<I> = (
  chunk: I,
  controller: LeopardStreamController,
) => void | PromiseLike<void>;

type LeopardTransformer<I> = {
  strict?: boolean | undefined;
  flush?: LeopardTransformerFlushCallback;
  start?: LeopardTransformerStartCallback;
  transform?: LeopardTransformerTransformCallback<I>;
};

export class LeopardTransformStream<I> extends TransformStream<
  I,
  LeopardStreamChunk
> {
  constructor(
    transformer: LeopardTransformer<I>,
    writableStrategy?: QueuingStrategy<I>,
    readableStrategy?: QueuingStrategy<LeopardStreamChunk>,
  ) {
    const [stream, runController] = createLeopardStreamController({
      strict: transformer.strict,
    });
    const abortController = new AbortController();

    let runPipeTask: Promise<void>;
    super(
      {
        start(controller) {
          runPipeTask = stream
            .pipeTo(
              new WritableStream({
                write(chunk) {
                  controller.enqueue(chunk);
                },
                abort(reason?: any) {
                  controller.error(reason);
                },
                close() {
                  controller.terminate();
                },
              }),
              { signal: abortController.signal },
            )
            .catch((error) => {
              controller.error(error);
            });

          try {
            return transformer.start?.(runController);
          } catch (error) {
            abortController.abort(error);
            throw error;
          }
        },
        transform(chunk) {
          return transformer.transform?.(chunk, runController);
        },
        async flush() {
          await transformer.flush?.(runController);
          runController.close();
          await runPipeTask;
        },
      },
      writableStrategy,
      readableStrategy,
    );

    const reader = super.readable.getReader();
    let cancelled = false;
    Object.defineProperty(this, "readable", {
      value: new ReadableStream<LeopardStreamChunk>(
        {
          start(controller) {
            void reader.closed.catch((error) => {
              abortController.abort(error);
              controller.error(error);
              reader.releaseLock();
            });
          },
          async pull(controller) {
            const result = await reader.read();
            if (cancelled) return;
            if (result.done) {
              controller.close();
              reader.releaseLock();
            } else {
              controller.enqueue(result.value);
            }
          },
          async cancel(reason) {
            cancelled = true;
            const cancellation = reader.cancel(reason);
            abortController.abort(reason);
            try {
              await cancellation;
            } finally {
              await runPipeTask;
              reader.releaseLock();
            }
          },
        },
        { highWaterMark: 0 },
      ),
      writable: false,
    });
  }
}
