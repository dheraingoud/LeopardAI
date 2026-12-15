// Shared coercions the tool repairs use to turn what a model sent into what a schema accepts.

export const parseMaybeJson = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  const trimmed = v.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return v;
  try {
    return JSON.parse(trimmed);
  } catch {
    return v;
  }
};

export const asRecord = (v: unknown): Record<string, unknown> | null => {
  const parsed = parseMaybeJson(v);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  return parsed as Record<string, unknown>;
};

export const asStringArray = (v: unknown): string[] => {
  const parsed = parseMaybeJson(v);
  if (Array.isArray(parsed)) {
    return parsed
      .map((entry) => {
        if (typeof entry === "string") return entry;
        if (typeof entry === "number" || typeof entry === "boolean") return String(entry);
        if (entry && typeof entry === "object") {
          const label = (entry as { label?: unknown }).label;
          if (typeof label === "string") return label;
          const value = (entry as { value?: unknown }).value;
          if (typeof value === "string" || typeof value === "number") return String(value);
        }
        return "";
      })
      .filter((s) => s.length > 0);
  }
  if (typeof parsed === "string" && parsed.trim()) return [parsed.trim()];
  return [];
};

export const differs = (before: unknown, after: unknown): boolean =>
  JSON.stringify(before) !== JSON.stringify(after);

export const asNumber = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

export const asText = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v : null;

export const asUrl = (v: unknown): string | null => {
  const s = asText(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? s : null;
  } catch {
    return null;
  }
};

export const asRecordList = (v: unknown): Array<Record<string, unknown>> => {
  const parsed = parseMaybeJson(v);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (e): e is Record<string, unknown> =>
      !!e && typeof e === "object" && !Array.isArray(e),
  );
};
