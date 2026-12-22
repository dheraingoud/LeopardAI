// Small helpers shared by the user and assistant messages.

import { toast } from "sonner";
import { getActiveModels } from "@/lib/ai/models";
import type { RegenerateOption } from "../leopard/regenerate-menu";

export const MODEL_OPTIONS: RegenerateOption[] = getActiveModels()
  .filter((m) => m.kind === "text" && !m.unavailable)
  .map((m) => ({ id: m.id, label: m.name, detail: m.speedTier }));

export const AFTER_MODEL_SWITCH_MS = 50;

export async function copyText(text: string, done: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
    return true;
  } catch {
    toast.error("Couldn't copy");
    return false;
  }
}
