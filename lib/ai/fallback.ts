/**
 * Φ-fallback · cross-model hard-failure fallback for chat generation.
 *
 * AI SDK v7 has NO native cross-model failover (verified against ai@7.0.66:
 * `customProvider({ fallbackProvider })` is interface inheritance, not error
 * dispatch; `maxRetries` re-runs the SAME model). Leopard's retry is
 * `streamWithFallback` in lib/chat/fallback-stream.ts — it builds a FRESH
 * streamText per attempt, switches model before any content, and continues a
 * reply cut off mid-text only when no tool ran (no duplicate side effects).
 *
 * This module supplies the two pieces the route needs to turn that retry into a
 * real cross-model failover:
 *   1. `buildFallbackModelChain(id, { max })` — an ORDERED allow-list of model
 *      ids to try (requested first, then the best next candidates). Pure + env-
 *      aware; unit-testable standalone.
 *   2. `isFallbackableErrorText(msg)` — classify an attempt's terminal error so
 *      we fall back ONLY on hard (5xx/network/timeout/empty) failures, never on
 *      4xx / auth / rate-limit (a misconfigured key would otherwise churn through
 *      every candidate for nothing).
 *
 * Bound: we build exactly `max` ids (the route passes maxAttempts), and only the
 * LAST attempt's model is the fallback — cost stays at most 2 requests for a
 * fully broken primary (NIM has no prompt caching, so a refused candidate wastes
 * exactly one reshot turn — why 4xx must NOT escalate).
 */

import {
  allowedModelIds,
  getDefaultChatModel,
  getModelById,
  isImageModel,
  isVideoModel,
} from "@/lib/ai/models";
import type { ModelStatus } from "@/lib/ai/model-status";

/**
 * Ordered model-id chain for a generation: `requestedId` first, then the best
 * `max - 1` fallback candidates. Candidates prefer same-provider siblings, then
 * the server default, then any other active text model — each distinct from all
 * already-chosen, image/video models excluded (they don't run through the
 * streamText path the route guards with its own branch). Never returns fewer
 * than 1 id; never exceeds `max`. With `needs` (the turn carries an image or video),
 * a fallback must accept every one of those modalities or it is left out. With `status`,
 * a model known to be down goes last, even the requested one, and healthy fallbacks
 * are ordered by speed class, then by the catalogue order.
 */
export function buildFallbackModelChain(
  requestedId: string,
  opts: { max: number; needs?: ("image" | "video")[]; status?: ModelStatus } = { max: 2 },
): string[] {
  const cap = Math.max(1, Math.floor(opts.max));
  const chain: string[] = [];
  const seen = new Set<string>();
  const down = (id: string) => opts.status?.get(id)?.down === true;
  const fits = (id: string) => {
    const m = getModelById(id);
    if (!m || isImageModel(id) || isVideoModel(id)) return false;
    return !opts.needs?.some((kind) => !(m.supportsVision && (m.visionModalities ?? ["image"]).includes(kind)));
  };

  const push = (id: string | undefined | null, evenIfDown = false): void => {
    if (!id || seen.has(id) || chain.length >= cap) return;
    const m = getModelById(id);
    if (!m || isImageModel(id) || isVideoModel(id)) return;
    if ((id !== requestedId && !fits(id)) || (down(id) && !evenIfDown)) return;
    seen.add(id);
    chain.push(id);
  };

  const speed = (id: string) => {
    const ms = opts.status?.get(id)?.latencyMs ?? Infinity;
    return ms < 5_000 ? 0 : ms < 20_000 ? 1 : 2;
  };
  const healthy = [...allowedModelIds]
    .filter((id) => opts.status?.get(id)?.down === false)
    .sort((a, b) => speed(a) - speed(b));

  push(requestedId);
  for (const id of healthy) push(id);

  if (chain.length >= cap) return chain;

  const requested = getModelById(requestedId);

  // 1. Same-provider siblings (a dead NIM instance affects its whole family,
  //    so prefewer the SAME provider — same key, same base — before diversifying).
  for (const id of allowedModelIds) {
    if (chain.length >= cap) break;
    if (seen.has(id)) continue;
    const m = getModelById(id);
    if (m && requested && m.provider === requested.provider) push(id);
  }

  // 2. The server default (operator-configured trusted model) if not already in.
  if (chain.length < cap) push(getDefaultChatModel()?.id);

  // 3. Any remaining active text model (diversify provider as a last resort).
  if (chain.length < cap) {
    for (const id of allowedModelIds) {
      if (chain.length >= cap) break;
      push(id);
    }
  }

  if (chain.length === 0) push(requestedId, true);
  return chain;
}

// Patterns that mark an attempt as a NON-recoverable-by-fallback configuration
// fault. All of these fail identically on ANY allow-listed model (same gateway
// key / same auth config), so escalating to the next model just burns a reshot
// turn + adds latency. Everything else (5xx, network drop, abort-by-timeout,
// empty output) may be instance-specific and IS worth a fallback try.
const NOT_FALLBACKABLE =
  /401|403|429|unauthorized|api\s?key|rate\s?limit|quota|payment|credit\s?card|invalid\s?request|not\s?allowed|model_not_allowed|multimodal|bad\s?request/i;

/** True when a terminal, content-free attempt SHOULD try the next model (a hard
 * / transient failure). False for auth/rate-limit/config errors that would recur
 * identically on every candidate. Safe on any unknown error shape. */
export function isFallbackableErrorText(input: unknown): boolean {
  const msg =
    typeof input === "string"
      ? input
      : input instanceof Error
        ? input.message
        : input && typeof input === "object" && "message" in input
          ? String((input as { message: unknown }).message)
          : String(input);
  return !NOT_FALLBACKABLE.test(msg);
}