// Decides whether a tool call runs, waits for the user, or is refused, from TOOL_APPROVAL_RULES and each tool's risk.
// Rules are `pattern=allow|ask|deny` entries; any deny wins, then allow, then ask, then the global policy.
// MCP tools the user set to run without asking are approved unless an operator rule names them.
import { isLowRiskTool, skipsApproval } from "./catalog";

export type ApprovalMode = "allow" | "ask" | "deny";

export type ApprovalRule = { pattern: RegExp; mode: ApprovalMode };

export type ApprovalDecision = { mode: ApprovalMode; reason: string };

const MODES = new Set(["allow", "ask", "deny"]);

const VERB: Record<ApprovalMode, string> = { deny: "denied", allow: "allowed", ask: "ask" };

const literal = (text: string) => new RegExp("^" + text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$");

export function parseApprovalRules(envValue: string | undefined): ApprovalRule[] {
  const rules: ApprovalRule[] = [];
  for (const entry of (envValue ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const eq = entry.lastIndexOf("=");
    if (eq <= 0) continue;
    const pattern = entry.slice(0, eq).trim();
    const mode = entry.slice(eq + 1).trim();
    if (!pattern || !MODES.has(mode)) continue;
    let re: RegExp;
    try {
      re = new RegExp(pattern);
    } catch {
      re = literal(pattern);
    }
    rules.push({ pattern: re, mode: mode as ApprovalMode });
  }
  return rules;
}

export function resolveApproval(toolName: string, rules: ApprovalRule[], globalPolicy: ApprovalMode = "ask"): ApprovalDecision {
  for (const mode of ["deny", "allow", "ask"] as const) {
    const hit = rules.find((r) => r.mode === mode && r.pattern.test(toolName));
    if (hit) return { mode, reason: `${VERB[mode]} by rule '${hit.pattern.source}'` };
  }
  if (globalPolicy !== "ask") return { mode: globalPolicy, reason: `global policy '${globalPolicy}'` };
  if (toolName === "webSearch") return { mode: "allow", reason: "read-only webSearch default" };
  return { mode: "ask", reason: "default ask" };
}

export function approvalPolicy(
  onDecision: (toolName: string, decision: string, reason?: string) => void,
  spent: { names: string[]; callIds: Set<string> },
  autoApprove: string[] = [],
) {
  if (process.env.ENABLE_TOOL_APPROVAL === "0") return undefined;
  const rules = parseApprovalRules(process.env.TOOL_APPROVAL_RULES);
  const policy = process.env.TOOL_APPROVAL_POLICY;
  if (policy === "allow" && rules.length === 0) return undefined;
  const fallback: ApprovalMode = policy === "deny" ? "deny" : policy === "allow" ? "allow" : "ask";
  return async ({ toolCall }: { toolCall?: { toolName?: string; toolCallId?: string } }) => {
    const name = toolCall?.toolName ?? "";
    if (spent.names.includes(name) && !spent.callIds.has(toolCall?.toolCallId ?? "")) {
      return { type: "denied" as const, reason: "Already done earlier in this reply." };
    }
    if (skipsApproval(name)) return "not-applicable" as const;
    const result = resolveApproval(name, rules, fallback);
    let decision: "approved" | "denied" | "user-approval" =
      result.mode === "allow" ? "approved" : result.mode === "deny" ? "denied" : "user-approval";
    if (isLowRiskTool(name) && rules.length === 0 && result.mode !== "deny") decision = "approved";
    if (autoApprove.includes(name) && !rules.some((r) => r.pattern.test(name))) decision = "approved";
    onDecision(name, decision, result.reason);
    return decision;
  };
}
