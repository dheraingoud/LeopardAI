// Keeps a tool loop on track: rebuilds each step's instructions and turns tools off so every turn ends in an answer.
import { stepCountIs } from "ai";
import { isLookupTool } from "./catalog";
import { lastInvalidToolCall, repeatedToolCallDirective, toolRetryDirective } from "./retry-guard";

export const SYNTHESIS_NUDGE =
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
