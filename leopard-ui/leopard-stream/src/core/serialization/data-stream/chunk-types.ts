import type {
  ReadonlyJSONObject,
  ReadonlyJSONValue,
} from "../../../utils/json/json-value";
import type { GorpStreamOperation } from "../../gorp/types";
import type { ToolModelContentPart } from "../../tool/tool-types";
import type { ToolCallApproval } from "../../utils/types";

export type DataStreamChunk = {
  [K in DataStreamStreamChunkType]: {
    type: K;
    value: DataStreamStreamChunkValue[K];
  };
}[DataStreamStreamChunkType];

type LanguageModelV1FinishReason =
  | "stop"
  | "length"
  | "content-filter"
  | "tool-calls"
  | "error"
  | "other"
  | "unknown";

type LanguageModelV1Usage = {
  inputTokens: number;
  outputTokens: number;
};

export const DataStreamStreamChunkType = {
  TextDelta: "0",
  Data: "2",
  Error: "3",
  Annotation: "8",
  ToolCall: "9",
  ToolCallResult: "a",
  StartToolCall: "b",
  ToolCallArgsTextDelta: "c",
  FinishMessage: "d",
  FinishStep: "e",
  StartStep: "f",
  ReasoningDelta: "g",
  Source: "h",
  RedactedReasoning: "i",
  ReasoningSignature: "j",
  File: "k",

  LeopardUpdateStateOperations: "leopard-state",
  LeopardTextDelta: "leopard-text-delta",
  LeopardReasoningDelta: "leopard-reasoning-delta",
  LeopardDataPart: "leopard-data",
  LeopardReasoningPartStart: "leopard-reasoning-part-start",
  LeopardToolCallApproval: "leopard-tool-call-approval",
} as const;
export type DataStreamStreamChunkType =
  (typeof DataStreamStreamChunkType)[keyof typeof DataStreamStreamChunkType];
type DataStreamStreamChunkValue = {
  [DataStreamStreamChunkType.TextDelta]: string;
  [DataStreamStreamChunkType.Data]: ReadonlyJSONValue[];
  [DataStreamStreamChunkType.Annotation]: ReadonlyJSONValue[];
  [DataStreamStreamChunkType.ToolCall]: {
    toolCallId: string;
    toolName: string;
    args: ReadonlyJSONObject;
  };
  [DataStreamStreamChunkType.StartToolCall]: {
    toolCallId: string;
    toolName: string;
    providerExecuted?: boolean;
    parentId?: string;
  };
  [DataStreamStreamChunkType.ToolCallArgsTextDelta]: {
    toolCallId: string;
    argsTextDelta: string;
    isFinal?: boolean;
  };
  [DataStreamStreamChunkType.ToolCallResult]: {
    toolCallId: string;
    result: ReadonlyJSONValue;

    artifact?: ReadonlyJSONValue | undefined;
    isError?: boolean;
    isPreliminary?: boolean;
    modelContent?: readonly ToolModelContentPart[];
    messages?: ReadonlyJSONValue;
  };
  [DataStreamStreamChunkType.Error]:
    | string
    | {
        error: string;
        code?: string;
        severity?: "critical" | "warning" | "info";
      };
  [DataStreamStreamChunkType.FinishStep]: {
    finishReason: LanguageModelV1FinishReason;
    usage: LanguageModelV1Usage;
    isContinued: boolean;
  };
  [DataStreamStreamChunkType.FinishMessage]: {
    finishReason: LanguageModelV1FinishReason;
    usage: LanguageModelV1Usage;
  };
  [DataStreamStreamChunkType.StartStep]: {
    messageId: string;
  };
  [DataStreamStreamChunkType.ReasoningDelta]: string;
  [DataStreamStreamChunkType.Source]:
    | {
        sourceType: "url";
        id: string;
        url: string;
        title?: string;
        parentId?: string;
      }
    | {
        sourceType: "document";
        id: string;
        title: string;
        mediaType: string;
        filename?: string;
        parentId?: string;
      };
  [DataStreamStreamChunkType.RedactedReasoning]: { data: string };
  [DataStreamStreamChunkType.ReasoningSignature]: { signature: string };
  [DataStreamStreamChunkType.File]: {
    data: string;
    mimeType: string;
    parentId?: string;
  };

  [DataStreamStreamChunkType.LeopardUpdateStateOperations]: GorpStreamOperation[];
  [DataStreamStreamChunkType.LeopardTextDelta]: {
    textDelta: string;
    parentId: string;
  };
  [DataStreamStreamChunkType.LeopardReasoningDelta]: {
    reasoningDelta: string;
    parentId: string;
  };
  [DataStreamStreamChunkType.LeopardReasoningPartStart]: {

    unstable_summary?: string;
    parentId?: string;
  };
  [DataStreamStreamChunkType.LeopardDataPart]: {
    name: string;
    data: ReadonlyJSONValue;
    parentId?: string;
  };
  [DataStreamStreamChunkType.LeopardToolCallApproval]: {
    toolCallId: string;
    approval: ToolCallApproval;
  };
};
