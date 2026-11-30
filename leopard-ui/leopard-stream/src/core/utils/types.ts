import type {
  ReadonlyJSONObject,
  ReadonlyJSONValue,
} from "../../utils/json/json-value";
import type { ToolModelContentPart } from "../tool/tool-types";

export type PartProviderMetadata = {
  readonly [providerName: string]: ReadonlyJSONObject;
};

type TextStatus =
  | {
      type: "running";
    }
  | {
      type: "complete";
      reason: "stop" | "unknown";
    }
  | {
      type: "incomplete";
      reason: "cancelled" | "length" | "content-filter" | "other";
    };

export type TextPart = {
  type: "text";
  text: string;
  status: TextStatus;
  providerMetadata?: PartProviderMetadata;
  parentId?: string;
};

export type ReasoningPart = {
  type: "reasoning";
  text: string;
  status: TextStatus;

  unstable_summary?: string;
  timing?: MessagePartTiming;
  providerMetadata?: PartProviderMetadata;
  parentId?: string;
};

type ToolCallStatus =
  | {
      type: "running";
      isArgsComplete: boolean;
    }
  | {
      type: "requires-action";
      reason: "tool-call-result";
    }
  | {
      type: "complete";
      reason: "stop" | "unknown";
    }
  | {
      type: "incomplete";
      reason: "cancelled" | "length" | "content-filter" | "other";
    };

export type MessagePartTiming = {

  readonly startedAt: number;

  readonly completedAt?: number;
};

export type ToolCallTiming = MessagePartTiming;

export type ToolCallApproval = {
  readonly id: string;
  readonly approved?: boolean;
  readonly reason?: string;
  readonly prompt?: string;
  readonly isAutomatic?: boolean;
  readonly signature?: string;
  readonly requestReason?: string;
  readonly descriptor?: ReadonlyJSONValue;
  readonly inputSchemaInput?: ReadonlyJSONValue;
};

type ToolCallPartBase = {
  type: "tool-call";
  status: ToolCallStatus;
  toolCallId: string;
  toolName: string;
  argsText: string;
  args: ReadonlyJSONObject;
  approval?: ToolCallApproval;

  providerExecuted?: boolean;
  timing?: ToolCallTiming;
  artifact?: ReadonlyJSONValue;
  result?: ReadonlyJSONValue;
  modelContent?: readonly ToolModelContentPart[];
  isError?: boolean;
  parentId?: string;
};

type ToolCallPartWithoutResult = ToolCallPartBase & {
  state: "partial-call" | "call";
  result?: undefined;
  modelContent?: undefined;
  isPreliminary?: undefined;
};

type ToolCallPartWithPreliminaryResult = ToolCallPartBase & {
  state: "partial-call" | "call";
  result: ReadonlyJSONValue;
  isPreliminary: true;
  artifact?: ReadonlyJSONValue;
  modelContent?: readonly ToolModelContentPart[];
  isError?: boolean;
};

type ToolCallPartWithResult = ToolCallPartBase & {
  state: "result";
  result: ReadonlyJSONValue;
  isPreliminary?: undefined;
  artifact?: ReadonlyJSONValue;
  modelContent?: readonly ToolModelContentPart[];
  isError?: boolean;
};

export type ToolCallPart =
  | ToolCallPartWithoutResult
  | ToolCallPartWithPreliminaryResult
  | ToolCallPartWithResult;

export type SourcePart =
  | {
      type: "source";
      sourceType: "url";
      id: string;
      url: string;
      title?: string;
      parentId?: string;
    }
  | {
      type: "source";
      sourceType: "document";
      id: string;
      url?: undefined;
      title: string;
      mediaType: string;
      filename?: string;
      parentId?: string;
    };

export type FilePart = {
  type: "file";
  data: string;
  mimeType: string;
  parentId?: string;
};

export type DataPart = {
  type: "data";
  name: string;
  data: ReadonlyJSONValue;
  parentId?: string;
};

export type LeopardMessagePart =
  | TextPart
  | ReasoningPart
  | ToolCallPart
  | SourcePart
  | FilePart
  | DataPart;

type LeopardMessageStepUsage = {
  inputTokens: number;
  outputTokens: number;
};

type LeopardMessageStepMetadata =
  | {
      state: "started";
      messageId: string;
    }
  | {
      state: "finished";
      messageId: string;
      finishReason:
        | "stop"
        | "length"
        | "content-filter"
        | "tool-calls"
        | "error"
        | "other"
        | "unknown";
      usage?: LeopardMessageStepUsage;
      isContinued: boolean;
    };

export type LeopardMessageStatus =
  | {
      type: "running";
    }
  | {
      type: "requires-action";
      reason: "tool-calls";
    }
  | {
      type: "complete";
      reason: "stop" | "unknown";
    }
  | {
      type: "incomplete";
      reason:
        | "cancelled"
        | "tool-calls"
        | "length"
        | "content-filter"
        | "other"
        | "error";
      error?: ReadonlyJSONValue;
    };

export type LeopardMessageTiming = {

  streamStartTime: number;

  firstTokenTime?: number;

  totalStreamTime?: number;

  tokenCount?: number;

  tokensPerSecond?: number;

  totalChunks: number;

  toolCallCount: number;
};

export type LeopardMessage = {
  role: "assistant";
  status: LeopardMessageStatus;
  parts: LeopardMessagePart[];

  content: LeopardMessagePart[];

  metadata: {

    unstable_state: ReadonlyJSONValue;

    unstable_data: ReadonlyJSONValue[];

    unstable_annotations: ReadonlyJSONValue[];
    steps: LeopardMessageStepMetadata[];
    custom: Record<string, unknown>;
    timing?: LeopardMessageTiming;
  };
};
