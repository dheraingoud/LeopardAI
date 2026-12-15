// How the askUser row reads: a client tool the browser answers, never gated.
import type { ToolMeta } from "../types";

export const meta: Record<string, ToolMeta> = {
  askUser: { kind: "client", label: "Asked you", active: "Asking you" },
};
