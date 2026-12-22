// How the createDocument row reads.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  createDocument: { kind: "action", label: "Wrote a document", active: "Writing a document", lowRisk: true, target: (input) => String(input.title ?? "") },
};
