// Helpers for the tool parts inside a chat message: which ones render, which
// failed, which still wait on the user, and which tools a turn already used.

export type ToolPartLike = {
  type?: string;
  state?: string;
  output?: unknown;
  errorText?: string;
  toolCallId?: string;
  approval?: { id?: string; approved?: boolean; reason?: string };
};

export type PendingApprovalGate = {
  approvalId: string;
  toolName: string;
  input?: unknown;
  toolCallId?: string;
};

export const HUNG_APPROVAL_ERROR =
  "This action did not complete (the turn was interrupted).";

export function toolFailureText({ output, errorText }: ToolPartLike): string {
  const failure = output && typeof output === "object" ? (output as Record<string, unknown>) : {};
  if (failure.error === "http_error" && failure.status) return `The page answered with status ${failure.status}.`;
  const reason = [errorText, failure.detail, failure.reason, failure.error, output].find(
    (value): value is string => typeof value === "string" && value.trim() !== "",
  );
  if (!reason) return "This step did not finish.";
  const line = reason.trim().split("\n")[0].slice(0, 240);
  return /^[a-z]+(_[a-z]+)+$/.test(line)
    ? `${line[0].toUpperCase()}${line.slice(1).replaceAll("_", " ")}.`
    : line;
}

const FAILED_STATES: ReadonlySet<string> = new Set([
  "output-error",
  "output-denied",
  "interrupted",
]);

const APPROVAL_PART_TYPES = new Set(["tool-approval-request", "tool-approval-response"]);

export const isToolPart = (part: unknown): boolean => {
  const t = (part as ToolPartLike | null)?.type;
  return typeof t === "string" && (t === "dynamic-tool" || t.startsWith("tool-"));
};

const hasToolOutput = (part: unknown): boolean =>
  isToolPart(part) && !FAILED_STATES.has((part as ToolPartLike).state ?? "");

export const rendersAskUserChip = (segmentState?: string): boolean =>
  segmentState !== "error" && segmentState !== "denied";

export const selectRenderableToolParts = <T>(
  parts: readonly T[],
  type: string,
): T[] =>
  parts.filter((p) => (p as { type?: string }).type === type && hasToolOutput(p));

export function documentCardStatus(state: string | undefined, live: boolean) {
  if (state === "output-available") return "ready";
  if (state === "approval-requested" || state === "approval-responded") return "hidden";
  if (state === "output-denied") return "declined";
  return live ? "writing" : "interrupted";
}

export function spentTools(parts: readonly unknown[]) {
  const made = (parts as ToolPartLike[]).some(
    (p) =>
      p.type === "tool-createDocument" &&
      (p.state === "output-available" || (p.state === "approval-responded" && p.approval?.approved === true)),
  );
  return made ? ["createDocument"] : [];
}

export function declinedTools(parts: readonly unknown[]): string[] {
  const declined = (parts as ToolPartLike[]).filter(
    (p) => isToolPart(p) && (p.state === "output-denied" || p.approval?.approved === false),
  );
  return [...new Set(declined.map((p) => (p as { toolName?: string }).toolName ?? p.type!.slice("tool-".length)))];
}

const isGatePartType = (t: string): boolean =>
  t === "tool" || t === "dynamic-tool" || (t.startsWith("tool-") && !APPROVAL_PART_TYPES.has(t));

const approvalGateFromPart = (part: unknown): PendingApprovalGate | null => {
  const p = part as ToolPartLike & { toolName?: string; input?: unknown };
  const t = typeof p?.type === "string" ? p.type : "";
  if (!isGatePartType(t)) return null;
  const isQuestion = t === "tool-askUser" && p.state === "input-available";
  if (!isQuestion && p.state !== "approval-requested") return null;
  const approvalId = isQuestion ? p.toolCallId : p.approval?.id;
  if (!approvalId) return null;
  const toolName =
    p.toolName ??
    (t.startsWith("tool-") && t !== "tool" ? t.slice(5) : undefined) ??
    "tool";
  return { approvalId, toolName, input: p.input, toolCallId: p.toolCallId };
};

export const approvalGatesFromParts = (parts: unknown): PendingApprovalGate[] =>
  Array.isArray(parts)
    ? parts.map(approvalGateFromPart).filter((g): g is PendingApprovalGate => g !== null)
    : [];
