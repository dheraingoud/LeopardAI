// How the loadSkill row reads: the model loading one skill's instructions by name.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  loadSkill: {
    kind: "context",
    label: "Loaded a skill",
    active: "Loading a skill",
    target: (input) => (typeof input.name === "string" ? input.name : ""),
  },
};
