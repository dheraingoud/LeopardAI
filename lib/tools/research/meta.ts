// How the research_deep row reads: a lookup that hands off to the research panel.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  research_deep: {
    kind: "lookup",
    label: "Started deep research",
    active: "Starting deep research",
    lowRisk: true,
    target: (input) => (typeof input.query === "string" ? input.query : ""),
    result: (output) => (typeof output.jobId === "string" ? "Running in the research panel" : undefined),
  },
};
