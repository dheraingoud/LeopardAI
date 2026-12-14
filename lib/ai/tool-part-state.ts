// Tool-part terminal-state helpers.
//
// A tool part must always reach a terminal state (output-available /
// output-error / output-denied). A part left in `approval-responded` with no
// output is poison: the SDK's convertToModelMessages keeps approval-responded
// but emits NO tool-result for it (only output-* states produce one), so the
// next turn carries a tool-call without a result → MissingToolResultsError →
// the chat bricks. Closing such parts is the fix.
//
// A settled part must also drop its `approval`. The SDK re-executes an
// approved tool call when it finds a tool-approval-response WITHOUT a
// matching tool-result, so a settled part that keeps its approval can be run
// twice. Stripping it leaves the tool-call + tool-result pair the model needs
// and removes the SDK's re-execution trigger.

export type ToolPartLike = {
  type?: string;
  state?: string;
  output?: unknown;
  errorText?: string;
  toolCallId?: string;
  approval?: { id?: string; approved?: boolean; reason?: string };
};

export const HUNG_APPROVAL_ERROR =
  "This action did not complete (the turn was interrupted).";

export const isToolPart = (p: unknown): boolean => {
  const t = (p as { type?: string } | null)?.type;
  return typeof t === "string" && (t.startsWith("tool-") || t === "dynamic-tool");
};
