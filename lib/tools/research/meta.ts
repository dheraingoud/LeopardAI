// How the research_deep row reads: live progress while it searches, then that the report is ready.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  research_deep: {
    kind: "lookup",
    label: "Researched",
    active: "Researching",
    lowRisk: true,
    target: (input) => (typeof input.query === "string" ? input.query : ""),
    result: (output) => {
      if (output.status === "done") return "Report ready";
      const steps = Array.isArray(output.steps) ? (output.steps as string[]) : [];
      const step = typeof output.step === "number" ? output.step : 0;
      if (steps.length === 0) return "Planning";
      if (step >= steps.length) return "Writing the report";
      return `Searching ${step + 1} of ${steps.length}: ${steps[step]}`;
    },
  },
};
