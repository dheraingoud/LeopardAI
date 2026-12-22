// Which models are known to be down or fast right now, from recent health checks and failed turns.
// Rate limits and key problems say nothing about the model, so they are ignored.

export type HealthRow = { modelId: string; ok: boolean; latencyMs?: number; reason?: string; checkedAt: number };
export type ModelStatus = Map<string, { down: boolean; latencyMs?: number }>;

const FRESH_MS = 10 * 60_000;
const NOT_THE_MODEL = new Set(["auth", "rate_limited", "no_key", "network"]);

export function statusFromRows(rows: HealthRow[], now = Date.now()): ModelStatus {
  const status: ModelStatus = new Map();
  for (const row of rows) {
    if (now - row.checkedAt > FRESH_MS) continue;
    if (row.ok) status.set(row.modelId, { down: false, latencyMs: row.latencyMs });
    else if (!NOT_THE_MODEL.has(row.reason ?? "")) status.set(row.modelId, { down: true });
  }
  return status;
}
