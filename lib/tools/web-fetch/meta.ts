// How the webFetch row reads: a lookup that shows the page it read and the HTTP status.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  webFetch: {
    kind: "lookup",
    label: "Read a page",
    active: "Reading a page",
    lowRisk: true,
    target: (input) => (typeof input.url === "string" ? input.url.replace(/^https?:\/\//, "") : ""),
    result: (output) =>
      typeof output.status === "number"
        ? `HTTP ${output.status} · ${output.bytes_read ?? 0} B${output.truncated ? " (truncated)" : ""}`
        : undefined,
  },
};
