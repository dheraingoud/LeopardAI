// How the presentUI row reads: a UI tool whose view is its own visual.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  presentUI: { kind: "ui", label: "Built a view", active: "Building a view" },
};
