// How the three memory rows read: saving, listing and forgetting facts.
import type { ToolMeta } from "../types";

const saved = (output: Record<string, unknown>) => (output.saved === true ? "Saved" : undefined);
const count = (output: Record<string, unknown>) =>
  typeof output.count === "number" ? `${output.count} saved fact${output.count === 1 ? "" : "s"}` : undefined;

export const meta: Record<string, ToolMeta> = {
  memory_remember: { kind: "action", label: "Saved to memory", active: "Saving to memory", lowRisk: true, result: saved },
  memory_list: { kind: "action", label: "Checked memory", active: "Checking memory", lowRisk: true, result: count },
  memory_forget: { kind: "action", label: "Removed from memory", active: "Removing from memory", lowRisk: true },
};
