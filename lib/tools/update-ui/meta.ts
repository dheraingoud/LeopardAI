// How the updateUI row reads: a UI tool that changes an earlier widget in place.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  updateUI: { kind: "ui", label: "Updated a widget", active: "Updating a widget" },
};
