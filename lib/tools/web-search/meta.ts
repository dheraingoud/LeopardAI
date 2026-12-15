// How the webSearch row reads: a lookup that shows its query and its top result.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  webSearch: {
    kind: "lookup",
    label: "Searched the web",
    active: "Searching the web",
    lowRisk: true,
    target: (input) => (typeof input.query === "string" ? input.query : ""),
    result: (output) => {
      if (!Array.isArray(output.results)) return undefined;
      const res = output.results as Array<{ title?: string; url?: string }>;
      if (!res.length) return "No results";
      const top = res[0].title || res[0].url || "";
      return res.length > 1 ? `${top} (+${res.length - 1} more)` : top;
    },
  },
};
