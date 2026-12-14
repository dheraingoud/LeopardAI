// Applies a client's tool decisions to the server's stored parts. Only decisions cross the boundary.

import { isClientTool } from "@/lib/ai/tool-registry";

type Part = {
  type: string;
  toolCallId?: string;
  state?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  approval?: { id: string; approved?: boolean; reason?: string };
};

export function mergeClientDecisions<T>(stored: T[], incoming: unknown[]): { parts: T[]; changed: boolean } {
  const byCall = new Map<string, Part>();
  for (const part of incoming as Part[]) if (part?.toolCallId) byCall.set(part.toolCallId, part);
  let changed = false;
  const parts = (stored as Part[]).map((part) => {
    const next = part.toolCallId ? byCall.get(part.toolCallId) : undefined;
    if (!next) return part;
    if (
      part.state === "approval-requested" &&
      next.state === "approval-responded" &&
      next.approval?.id === part.approval?.id &&
      typeof next.approval?.approved === "boolean"
    ) {
      changed = true;
      return {
        ...part,
        state: "approval-responded",
        approval: { ...part.approval, approved: next.approval.approved, reason: next.approval.reason },
      };
    }
    if (part.state === "input-available" && isClientTool(part.type) && next.state === "output-available") {
      changed = true;
      return { ...part, state: "output-available", output: next.output };
    }
    return part;
  });
  return { parts: parts as T[], changed };
}

export function supersedePending<T>(parts: T[]): T[] {
  return (parts as Part[]).map((part) => {
    if (part.state === "approval-requested" && part.approval) {
      return { ...part, state: "output-denied", approval: { ...part.approval, approved: false } };
    }
    if (part.state === "approval-responded" && part.output === undefined && part.errorText === undefined) {
      if (part.approval?.approved === false) return { ...part, state: "output-denied" };
      return { ...part, state: "output-error", errorText: "Not completed.", approval: undefined };
    }
    if (part.state === "input-available" || part.state === "input-streaming") {
      return { ...part, state: "output-error", errorText: "Not completed." };
    }
    return part;
  }) as T[];
}
