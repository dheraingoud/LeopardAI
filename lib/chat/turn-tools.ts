// The tool set for one chat turn, plus the approval and per-step guard rails.

import { stepCountIs, type ToolSet, type UIMessageStreamWriter } from "ai";

import { webFetch } from "@/lib/ai/tools/web-fetch";
import { webSearch } from "@/lib/ai/tools/web-search";
import { createDocument } from "@/lib/ai/tools/create-document";
import { renderWidget } from "@/lib/ai/tools/render-widget";
import { presentUI } from "@/lib/ai/tools/present-ui";
import { updateUI } from "@/lib/ai/tools/update-ui";
import { askUser } from "@/lib/ai/tools/ask-user";
import { memoryTools } from "@/lib/ai/tools/memory";
import { researchTools } from "@/lib/ai/tools/research";
import { agentsTools } from "@/lib/ai/tools/agents";
import { parseApprovalRules, resolveApproval } from "@/lib/ai/tool-policy";
import { repeatedToolCallDirective, toolRetryDirective } from "@/lib/ai/tool-retry-guard";

const LOOKUP_TOOLS = ["webFetch", "webSearch", "research_deep"];
const ALWAYS_ALLOWED = new Set(["renderWidget", "presentUI", "updateUI", "askUser"]);

const SYNTHESIS_NUDGE =
  "Your research budget for this turn is spent, so no further tool calls are " +
  "available or needed. Write your complete answer now from what you have " +
  "already gathered. Do not emit tool-call syntax (no <function=...>, no " +
  "function_calls blocks, no JSON tool arguments) as text — you cannot call " +
  "tools this step. If something remains unverified, say so plainly and " +
  "still give the best answer you can.";

export const stopAfterMaxSteps = stepCountIs(8);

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
    if (ALWAYS_ALLOWED.has(name)) return "not-applicable" as const;
    const result = resolveApproval(name, rules, policy === "deny" ? "deny" : policy === "allow" ? "allow" : "ask");
    const lowRisk =
      name.startsWith("memory_") ||
      name.startsWith("research_") ||
      name === "webFetch" ||
      name === "webSearch" ||
      name === "createDocument";
    let decision: "approved" | "denied" | "user-approval" =
      result.mode === "allow" ? "approved" : result.mode === "deny" ? "denied" : "user-approval";
    if (lowRisk && rules.length === 0 && result.mode !== "deny") decision = "approved";
    onDecision(name, decision, result.reason);
    return decision;
  };
}

export function guardStep({ steps, instructions }: { steps: unknown; instructions?: unknown }) {
  let lookups = 0;
  for (const step of (steps ?? []) as Array<{ staticToolCalls?: Array<{ toolName?: unknown }> }>) {
    for (const call of step?.staticToolCalls ?? []) {
      if (LOOKUP_TOOLS.includes(String(call?.toolName))) lookups += 1;
    }
  }
  const directives = [
    toolRetryDirective(steps as never),
    repeatedToolCallDirective(steps as never),
    lookups >= maxLookups() ? SYNTHESIS_NUDGE : null,
  ].filter(Boolean);
  return directives.length ? { instructions: [instructions, ...directives].filter(Boolean).join("\n\n") } : {};
}
