// The tool set for one chat turn, plus the approval and per-step guard rails.

import { stepCountIs, type ToolSet, type UIMessageStreamWriter } from "ai";

import { webFetch } from "@/lib/tools/web-fetch/tool";
import { webSearch } from "@/lib/tools/web-search/tool";
import { createDocument } from "@/lib/tools/create-document/tool";
import { renderWidget } from "@/lib/tools/render-widget/tool";
import { presentUI } from "@/lib/tools/present-ui/tool";
import { updateUI } from "@/lib/tools/update-ui/tool";
import { askUser } from "@/lib/tools/ask-user/tool";
import { memoryTools } from "@/lib/tools/memory/tool";
import { researchTools } from "@/lib/tools/research/tool";
import { agentsTools } from "@/lib/tools/agents/tool";
import { parseApprovalRules, resolveApproval } from "@/lib/ai/tool-policy";
import { lastInvalidToolCall, repeatedToolCallDirective, toolRetryDirective } from "@/lib/ai/tool-retry-guard";
import { isLookupTool, isLowRiskTool, skipsApproval } from "@/lib/tools/catalog";

const SYNTHESIS_NUDGE =
  "No more tool calls are available this turn. Write your complete answer now " +
  "from what you have already gathered. Do not emit tool-call syntax (no " +
  "<function=...>, no function_calls blocks, no JSON tool arguments) as text. " +
  "If something remains unverified, say so plainly and still give the best " +
  "answer you can.";

const MAX_STEPS = 8;

export const stopAfterMaxSteps = stepCountIs(MAX_STEPS);

function maxLookups(): number {
  const raw = Number(process.env.LEOPARD_MAX_LOOKUPS);
  return Number.isFinite(raw) && raw >= 1 && raw <= 12 ? Math.floor(raw) : 4;
}

export function turnTools({
  writer,
  userId,
  modelId,
  signal,
  webFetchEnabled,
  mcpTools,
}: {
  writer: UIMessageStreamWriter;
  userId: string;
  modelId: string;
  signal: AbortSignal;
  webFetchEnabled: boolean;
  mcpTools: ToolSet;
}): ToolSet {
  const ask = { ...askUser(), execute: undefined };
  return {
    ...(webFetchEnabled ? { webFetch: webFetch({ dataStream: writer } as never) } : {}),
    webSearch: webSearch(),
    askUser: ask,
    ...(process.env.LEOPARD_MEMORY === "1" ? memoryTools({ userId }) : {}),
    ...(process.env.LEOPARD_DEEP_RESEARCH === "1" ? researchTools({ userId, modelId }) : {}),
    ...(process.env.LEOPARD_MULTI_AGENTS === "1"
      ? agentsTools({ dataStream: writer as never, userId, abortSignal: signal })
      : {}),
    createDocument: createDocument({ dataStream: writer as never, modelId, userId }),
    renderWidget: renderWidget(),
    presentUI: presentUI(),
    updateUI: updateUI(),
    ...mcpTools,
  } as ToolSet;
}

export function approvalPolicy(
  onDecision: (toolName: string, decision: string, reason?: string) => void,
  spent: { names: string[]; callIds: Set<string> },
) {
  if (process.env.ENABLE_TOOL_APPROVAL !== "1") return undefined;
  const rules = parseApprovalRules(process.env.TOOL_APPROVAL_RULES);
  const policy = process.env.TOOL_APPROVAL_POLICY;
  if (policy === "allow" && rules.length === 0) return undefined;
  return async ({ toolCall }: { toolCall?: { toolName?: string; toolCallId?: string } }) => {
    const name = toolCall?.toolName ?? "";
    if (spent.names.includes(name) && !spent.callIds.has(toolCall?.toolCallId ?? "")) {
      return { type: "denied" as const, reason: "Already done earlier in this reply." };
    }
    if (skipsApproval(name)) return "not-applicable" as const;
    const result = resolveApproval(name, rules, policy === "deny" ? "deny" : policy === "allow" ? "allow" : "ask");
    const lowRisk = isLowRiskTool(name);
    let decision: "approved" | "denied" | "user-approval" =
      result.mode === "allow" ? "approved" : result.mode === "deny" ? "denied" : "user-approval";
    if (lowRisk && rules.length === 0 && result.mode !== "deny") decision = "approved";
    onDecision(name, decision, result.reason);
    return decision;
  };
}

export function guardStep({
  steps,
  stepNumber,
  initialInstructions,
}: {
  steps: unknown;
  stepNumber?: number;
  initialInstructions?: unknown;
  instructions?: unknown;
}) {
  let lookups = 0;
  for (const step of (steps ?? []) as Array<{ staticToolCalls?: Array<{ toolName?: unknown }> }>) {
    for (const call of step?.staticToolCalls ?? []) {
      if (isLookupTool(String(call?.toolName))) lookups += 1;
    }
  }
  const repeat = repeatedToolCallDirective(steps as never);
  const toolsOff =
    Boolean(repeat) ||
    lookups >= maxLookups() ||
    (stepNumber ?? 0) >= MAX_STEPS - 1 ||
    (lastInvalidToolCall(steps as never)?.repeats ?? 0) >= 2;
  const directives = [toolRetryDirective(steps as never), repeat, toolsOff ? SYNTHESIS_NUDGE : null];
  const instructions = [initialInstructions, ...directives].filter(Boolean).join("\n\n") || undefined;
  return { instructions, ...(toolsOff ? { toolChoice: "none" as const } : {}) };
}
