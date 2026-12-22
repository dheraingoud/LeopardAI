// Every tool's meta in one browser-safe list, built from each tool folder's meta.ts.
// The turn, approvals, client decisions and the tool rows all read tools from here.
import type { ToolMeta } from "./types";
import { meta as webSearch } from "./web-search/meta";
import { meta as webFetch } from "./web-fetch/meta";
import { meta as askUser } from "./ask-user/meta";
import { meta as createDocument } from "./create-document/meta";
import { meta as renderWidget } from "./render-widget/meta";
import { meta as presentUI } from "./present-ui/meta";
import { meta as updateUI } from "./update-ui/meta";
import { meta as memory } from "./memory/meta";
import { meta as research } from "./research/meta";
import { meta as agents } from "./agents/meta";
import { meta as loadSkill } from "./load-skill/meta";

const CATALOG: Record<string, ToolMeta> = {
  ...webSearch,
  ...webFetch,
  ...askUser,
  ...createDocument,
  ...renderWidget,
  ...presentUI,
  ...updateUI,
  ...memory,
  ...research,
  ...agents,
  ...loadSkill,
};

const words = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();

const fields = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, unknown>;

export const toolExists = (name: string) => name in CATALOG || name.startsWith("mcp__");
export const toolNames = () => Object.keys(CATALOG);

export function toolMeta(name: string): ToolMeta {
  const known = CATALOG[name];
  if (known) return known;
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  const what = mcp ? `${mcp[1]}: ${words(mcp[2])}` : words(name) || "a tool";
  return { kind: "action", label: `Used ${what}`, active: `Using ${what}` };
}

export const isLookupTool = (name: string) => toolMeta(name).kind === "lookup";
export const skipsApproval = (name: string) => ["ui", "client", "context"].includes(toolMeta(name).kind);
export const isClientTool = (name: string) => toolMeta(name.replace(/^tool-/, "")).kind === "client";
export const isLowRiskTool = (name: string) => toolMeta(name).lowRisk === true;

export function toolTarget(name: string, input: unknown): string {
  if (!input || typeof input !== "object") return "";
  return toolMeta(name).target?.(fields(input)) ?? "";
}

export function toolResult(name: string, output: unknown): { line: string; ok: boolean } {
  const o = fields(output);
  if (typeof o.error === "string") return { line: o.error, ok: false };
  return { line: toolMeta(name).result?.(o) ?? "Done", ok: true };
}
