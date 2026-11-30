import type { ReadonlyJSONValue } from "../utils/json/json-value";
import type { PartProviderMetadata, ToolCallApproval } from "./utils/types";
import type { LeopardTransportStateOperation } from "./gorp/types";
import type { ToolModelContentPart } from "./tool/tool-types";

export type PartInit =
  | {
      readonly type: "text";
      readonly providerMetadata?: PartProviderMetadata;
      readonly parentId?: string;
    }
  | {
      readonly type: "reasoning";

      readonly unstable_summary?: string;
      readonly providerMetadata?: PartProviderMetadata;
      readonly parentId?: string;
    }
  | {
      readonly type: "tool-call";
      readonly toolCallId: string;
      readonly toolName: string;

      readonly providerExecuted?: boolean;
      readonly parentId?: string;
    }
  | {
      readonly type: "source";
      readonly sourceType: "url";
      readonly id: string;
      readonly url: string;
      readonly title?: string;
      readonly parentId?: string;
    }
  | {
      readonly type: "source";
      readonly sourceType: "document";
      readonly id: string;
      readonly url?: undefined;
      readonly title: string;
      readonly mediaType: string;
      readonly filename?: string;
      readonly parentId?: string;
    }
  | {
      readonly type: "file";
      readonly data: string;
      readonly mimeType: string;
      readonly parentId?: string;
    }
  | {
      readonly type: "data";
      readonly name: string;
      readonly data: ReadonlyJSONValue;
      readonly parentId?: string;
    };

export type LeopardStreamChunk = { readonly path: readonly number[] } & (
  | {

      readonly type: "part-start";
      readonly part: PartInit;
    }
  | {

      readonly type: "part-finish";
      readonly providerMetadata?: PartProviderMetadata;
    }
  | {

      readonly type: "tool-call-args-text-finish";
    }
  | {

      readonly type: "tool-call-approval";
      readonly approval: ToolCallApproval;
    }
  | {

      readonly type: "text-delta";
      readonly textDelta: string;
      readonly providerMetadata?: PartProviderMetadata;
    }
  | {

      readonly type: "annotations";
      readonly annotations: ReadonlyJSONValue[];
    }
  | {

      readonly type: "data";
      readonly data: ReadonlyJSONValue[];
    }
  | {

      readonly type: "step-start";
      readonly messageId: string;
    }
  | {

      readonly type: "step-finish";
      readonly finishReason:
        | "stop"
        | "length"
        | "content-filter"
        | "tool-calls"
        | "error"
        | "other"
        | "unknown";
      readonly usage: {
        readonly inputTokens: number;
        readonly outputTokens: number;
      };
      readonly isContinued: boolean;
    }
  | {

      readonly type: "step-reset";
    }
  | {

      readonly type: "message-finish";
      readonly finishReason:
        | "stop"
        | "length"
        | "content-filter"
        | "tool-calls"
        | "error"
        | "other"
        | "unknown";
      readonly usage: {
        readonly inputTokens: number;
        readonly outputTokens: number;
      };
    }
  | {

      readonly type: "result";
      readonly artifact?: ReadonlyJSONValue;
      readonly result: ReadonlyJSONValue;
      readonly isError: boolean;
      readonly isPreliminary?: boolean;
      readonly modelContent?: readonly ToolModelContentPart[];
      readonly messages?: ReadonlyJSONValue;
    }
  | {

      readonly type: "error";
      readonly error: string;
      readonly code?: string;
      readonly severity?: "critical" | "warning" | "info";
    }
  | {

      readonly type: "update-state";
      readonly operations: LeopardTransportStateOperation[];
    }
);
