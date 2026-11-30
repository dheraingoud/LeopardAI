import { LeopardStream } from "../LeopardStream";
import type { LeopardStreamChunk, PartInit } from "../LeopardStreamChunk";
import {
  createMergeStream,
  type MergeStreamFinishOrder,
  type MergeStreamWriteCounter,
} from "../utils/stream/merge";
import { TextStreamControllerImpl, type TextStreamController } from "./text";
import {
  ToolCallStreamControllerImpl,
  type ToolCallStreamController,
} from "./tool-call";
import { PathAppendEncoder } from "../utils/stream/path-utils";
import type {
  DataPart,
  FilePart,
  PartProviderMetadata,
  SourcePart,
} from "../utils/types";
import { generateId } from "../utils/generateId";
import type {
  ReadonlyJSONObject,
  ReadonlyJSONValue,
} from "../../utils/json/json-value";
import type { ToolResponseLike } from "../tool/ToolResponse";
import { promiseWithResolvers } from "../../utils/promiseWithResolvers";
import { createControllerStreamPair } from "../utils/stream/createControllerStream";

type ToolCallPartInit = {
  toolCallId?: string;
  toolName: string;

  providerExecuted?: boolean;
  argsText?: string;
  args?: ReadonlyJSONObject;
  response?: ToolResponseLike<ReadonlyJSONValue>;
};

type ReasoningPartInit = {

  unstable_summary?: string;
  providerMetadata?: PartProviderMetadata;
};

type TextPartInit = {
  providerMetadata?: PartProviderMetadata;
};

export type LeopardStreamController = {

  appendText(textDelta: string): void;

  appendReasoning(reasoningDelta: string, options?: ReasoningPartInit): void;

  appendSource(options: SourcePart): void;

  appendFile(options: FilePart): void;

  appendData(options: DataPart): void;

  addTextPart(options?: TextPartInit): TextStreamController;

  addReasoningPart(options?: ReasoningPartInit): TextStreamController;

  addToolCallPart(options: string): ToolCallStreamController;

  addToolCallPart(options: ToolCallPartInit): ToolCallStreamController;

  enqueue(chunk: LeopardStreamChunk): void;

  merge(stream: LeopardStream): void;

  close(): void;

  withParentId(parentId: string): LeopardStreamController;
};

type LeopardStreamOptions = {
  strict?: boolean | undefined;
};

const createCountedPartStream = <TController>(
  makeController: (
    controller: ReadableStreamDefaultController<LeopardStreamChunk>,
  ) => TController,
) => {
  const written: { count: number; onWrite: (() => void) | undefined } = {
    count: 0,
    onWrite: undefined,
  };
  const [stream, controller] = createControllerStreamPair<
    LeopardStreamChunk,
    TController
  >((c) =>
    makeController({
      get desiredSize() {
        return c.desiredSize;
      },
      enqueue(chunk) {
        c.enqueue(chunk);
        written.count++;
        written.onWrite?.();
      },
      close() {
        c.close();
      },
      error(reason) {
        c.error(reason);
      },
    }),
  );
  return [stream, controller, written as MergeStreamWriteCounter] as const;
};

type LeopardStreamControllerState = {
  strict: boolean;
  merger: ReturnType<typeof createMergeStream>;
  append?:
    | {
        controller: TextStreamControllerImpl;
        kind: "text" | "reasoning";
        parentId: string | undefined;
      }
    | undefined;
  openInputs: Set<() => void>;
  lastToolCallFinish: Promise<void>;
  closeSubscriber?: () => void;
};

class LeopardStreamControllerImpl implements LeopardStreamController {
  private readonly _state: LeopardStreamControllerState;
  private _parentId?: string;

  constructor(
    state?: LeopardStreamControllerState,
    options: LeopardStreamOptions = {},
  ) {
    this._state = state || {
      strict: options.strict ?? true,
      merger: createMergeStream(),
      openInputs: new Set(),
      lastToolCallFinish: Promise.resolve(),
    };
  }

  get __internal_isClosed() {
    return (
      this._state.merger.isSealed() ||
      this._state.merger.isCancelled() ||
      this._state.merger.isErrored()
    );
  }

  get __internal_isCancelled() {
    return this._state.merger.isCancelled();
  }

  __internal_getReadable() {
    return this._state.merger.readable;
  }

  __internal_endOpenInputs() {
    this._state.append = undefined;
    for (const end of this._state.openInputs) end();
    this._state.openInputs.clear();
  }

  __internal_subscribeToClose(callback: () => void) {
    this._state.closeSubscriber = callback;
  }

  private _addTransformedStream(
    stream: LeopardStream,
    transformer: ReadableWritablePair<
      LeopardStreamChunk,
      LeopardStreamChunk
    >,
    options?: {
      orderedFinish?: MergeStreamFinishOrder | undefined;
      written?: MergeStreamWriteCounter;
      pathTransform?: "merge" | undefined;
    },
  ) {
    if (stream.locked) {
      throw new TypeError(
        "Cannot merge a stream that is already locked to a reader.",
      );
    }

    const pipeTask = stream
      .pipeTo(transformer.writable)
      .catch(async (error) => {
        await transformer.writable.abort(error).catch(() => undefined);
        throw error;
      });
    this._state.merger.addStream(transformer.readable, pipeTask, options);
    return pipeTask;
  }

  private _trackOpenInput(pipeTask: Promise<void>, end: () => void) {
    const { openInputs } = this._state;
    openInputs.add(end);
    const forget = () => openInputs.delete(end);
    pipeTask.then(forget, forget);
  }

  private _addPart(
    part: PartInit,
    stream: LeopardStream,
    written: MergeStreamWriteCounter,
    end?: () => void,
    orderedFinish?: MergeStreamFinishOrder,
  ) {
    if (this._state.append) {
      this._state.append.controller.close();
      this._state.append = undefined;
    }

    const partIndex = this._state.merger.enqueuePartStart({
      type: "part-start",
      part,
      path: [],
    });
    const pipeTask = this._addTransformedStream(
      stream,
      new PathAppendEncoder(partIndex),
      { orderedFinish, written },
    );
    if (end) this._trackOpenInput(pipeTask, end);
  }

  merge(stream: LeopardStream) {
    this._addTransformedStream(
      stream,
      new TransformStream<LeopardStreamChunk, LeopardStreamChunk>(),
      { pathTransform: "merge" },
    );
  }

  appendText(textDelta: string) {
    if (
      this._state.append?.kind !== "text" ||
      this._state.append.parentId !== this._parentId
    ) {
      this._state.append = {
        kind: "text",
        parentId: this._parentId,
        controller: this.addTextPart(),
      };
    }
    this._state.append.controller.append(textDelta);
  }

  appendReasoning(textDelta: string, options?: ReasoningPartInit) {
    if (
      options !== undefined ||
      this._state.append?.kind !== "reasoning" ||
      this._state.append.parentId !== this._parentId
    ) {
      this._state.append = {
        kind: "reasoning",
        parentId: this._parentId,
        controller: this.addReasoningPart(options),
      };
    }
    if (options !== undefined && textDelta.length === 0) return;
    this._state.append.controller.append(textDelta);
  }

  addTextPart(options?: TextPartInit) {
    const [stream, controller, written] = createCountedPartStream(
      (c) => new TextStreamControllerImpl(c, { strict: this._state.strict }),
    );
    this._addPart(
      this._withParentIdOption({ type: "text", ...options }),
      stream,
      written,
      () => controller.__internal_close(),
    );
    return controller;
  }

  addReasoningPart(options?: ReasoningPartInit) {
    const [stream, controller, written] = createCountedPartStream(
      (c) => new TextStreamControllerImpl(c, { strict: this._state.strict }),
    );
    this._addPart(
      this._withParentIdOption({ type: "reasoning", ...options }),
      stream,
      written,
      () => controller.__internal_close(),
    );
    return controller;
  }

  addToolCallPart(
    options: string | ToolCallPartInit,
  ): ToolCallStreamController {
    const opt = typeof options === "string" ? { toolName: options } : options;
    const toolName = opt.toolName;
    const toolCallId = opt.toolCallId ?? generateId();

    const delivered = promiseWithResolvers<void>();
    let previous = Promise.resolve();
    const [stream, controller, written] = createCountedPartStream(
      (c) =>
        new ToolCallStreamControllerImpl(c, {
          strict: this._state.strict,
          onClose: () => {
            previous = this._state.lastToolCallFinish;
            this._state.lastToolCallFinish = delivered.promise;
          },
        }),
    );
    this._addPart(
      {
        type: "tool-call",
        toolName,
        toolCallId,
        ...(opt.providerExecuted && { providerExecuted: true }),
        ...(this._parentId && { parentId: this._parentId }),
      },
      stream,
      written,
      () => controller.__internal_truncate(),
      { previous: () => previous, delivered },
    );

    if (opt.argsText !== undefined) {
      controller.argsText.append(opt.argsText);
      controller.argsText.close();
    }
    if (opt.args !== undefined) {
      controller.argsText.append(JSON.stringify(opt.args));
      controller.argsText.close();
    }
    if (opt.response !== undefined) {
      controller.setResponse(opt.response);
    }

    return controller;
  }

  private _finishedPartStream(): LeopardStream {
    return new ReadableStream({
      start(controller) {
        controller.enqueue({ type: "part-finish", path: [] });
        controller.close();
      },
    });
  }

  private _withParentIdOption<T>(options: T): T {
    if (!this._parentId) return options;
    return { ...options, parentId: this._parentId };
  }

  appendSource(options: SourcePart) {
    this._addPart(
      this._withParentIdOption(options),
      this._finishedPartStream(),
      { count: 1, onWrite: undefined },
    );
  }

  appendFile(options: FilePart) {
    this._addPart(
      this._withParentIdOption(options),
      this._finishedPartStream(),
      { count: 1, onWrite: undefined },
    );
  }

  appendData(options: DataPart) {
    this._addPart(
      this._withParentIdOption(options),
      this._finishedPartStream(),
      { count: 1, onWrite: undefined },
    );
  }

  enqueue(chunk: LeopardStreamChunk) {
    if (chunk.type === "step-reset") {
      this._state.append?.controller.__internal_truncate();
      this._state.append = undefined;
    } else if (chunk.type === "step-start") {
      this._state.append?.controller.close();
      this._state.append = undefined;
    }
    this._state.merger.enqueue(chunk);
  }

  withParentId(parentId: string): LeopardStreamController {
    const controller = new LeopardStreamControllerImpl(this._state);
    controller._parentId = parentId;
    return controller;
  }

  close() {
    this._state.append?.controller?.close();
    this._state.merger.seal();

    this._state.closeSubscriber?.();
  }
}

export function createLeopardStream(
  callback: (controller: LeopardStreamController) => PromiseLike<void> | void,
  options: LeopardStreamOptions = {},
): LeopardStream {
  const controller = new LeopardStreamControllerImpl(undefined, options);

  const runTask = async () => {
    try {
      await callback(controller);
    } catch (e) {
      if (!controller.__internal_isClosed) {
        controller.enqueue({
          type: "error",
          path: [],
          error: String(e),
        });
        controller.__internal_endOpenInputs();
      } else if (!controller.__internal_isCancelled) {
        console.error(e);
      }
    } finally {
      if (!controller.__internal_isClosed) {
        controller.close();
      }
    }
  };
  runTask();

  return controller.__internal_getReadable();
}

export function createLeopardStreamController(
  options: LeopardStreamOptions = {},
) {
  const { resolve, promise } = promiseWithResolvers<void>();
  let controller!: LeopardStreamController;
  const stream = createLeopardStream((c) => {
    controller = c;

    (controller as LeopardStreamControllerImpl).__internal_subscribeToClose(
      resolve,
    );

    return promise;
  }, options);
  return [stream, controller] as const;
}
