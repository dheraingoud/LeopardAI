// A second provider for turns NVIDIA cannot answer. It runs only with LEOPARD_OPENROUTER_KEY set
// and is hosted off NVIDIA, so one outage cannot take out both.

import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { buildFallbackModelChain, isFallbackableErrorText } from "@/lib/ai/fallback";
import { BACKUP_MODEL } from "@/lib/ai/models";

export { BACKUP_MODEL };

const backupKey = () => process.env.LEOPARD_OPENROUTER_KEY?.trim();

export function backupModel(fetcher?: typeof fetch) {
  return createOpenAICompatible({
    name: "openrouter",
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: backupKey(),
    includeUsage: true,
    fetch: fetcher,
  }).chatModel(BACKUP_MODEL.id);
}

export function attemptChain(
  modelId: string,
  opts: Omit<Parameters<typeof buildFallbackModelChain>[1] & object, "max">,
): string[] {
  if (!backupKey()) return buildFallbackModelChain(modelId, { ...opts, max: 3 });
  return [...buildFallbackModelChain(modelId, { ...opts, max: 2 }), BACKUP_MODEL.id];
}

export function shouldTryNext(errorText: string, chain: string[]): boolean {
  if (/timeout|timed out|too long|aborted/i.test(errorText) || isFallbackableErrorText(errorText)) return true;
  return chain.includes(BACKUP_MODEL.id) && /401|403|429|unauthorized|api\s?key|rate\s?limit|quota/i.test(errorText);
}
