// Fixes a tool call whose arguments failed its schema, using the repair in that tool's folder.
// The SDK re-validates the result, so a repair returns null unless it can produce valid input.
import type { ToolCallRepairFunction } from "ai";
import { repair as webSearch } from "./web-search/repair";
import { repair as webFetch } from "./web-fetch/repair";
import { repair as askUser } from "./ask-user/repair";
import { repair as createDocument } from "./create-document/repair";
import { repair as renderWidget } from "./render-widget/repair";
import { repair as spawn_agents } from "./agents/repair";

type Repair = (input: unknown, raw: string) => Record<string, unknown> | null;

const REPAIRS: Record<string, Repair> = { webSearch, webFetch, askUser, createDocument, renderWidget, spawn_agents };

const parse = (input: unknown): unknown => {
  if (typeof input !== "string") return input ?? {};
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
};

export const repairToolCall: ToolCallRepairFunction<any> = async ({ toolCall }) => {
  const fix = REPAIRS[toolCall.toolName];
  if (!fix) return null;
  const raw = typeof toolCall.input === "string" ? toolCall.input : JSON.stringify(toolCall.input ?? "");
  const repaired = fix(parse(toolCall.input), raw);
  return repaired ? { ...toolCall, input: JSON.stringify(repaired) } : null;
};
