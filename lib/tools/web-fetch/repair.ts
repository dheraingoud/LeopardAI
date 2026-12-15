// Fixes webFetch arguments: a max_bytes above the cap is clamped instead of failing the call.

const MAX_BYTES = 120_000;

export const repair = (input: unknown): Record<string, unknown> | null => {
  if (!input || typeof input !== "object") return null;
  const rec = input as Record<string, unknown>;
  return typeof rec.max_bytes === "number" && rec.max_bytes > MAX_BYTES ? { ...rec, max_bytes: MAX_BYTES } : null;
};
