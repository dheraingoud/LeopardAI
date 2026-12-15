// How the renderWidget row reads: a UI tool whose widget is its own visual.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  renderWidget: { kind: "ui", label: "Made a widget", active: "Making a widget" },
};
