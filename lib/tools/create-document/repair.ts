// Fixes createDocument arguments: a title sent as a list, a kind outside text, file, code or sheet.

import { asRecord, asStringArray, differs } from "../coerce";

const ARTIFACT_KINDS = new Set(["text", "file", "code", "sheet"]);

export const repair = (
  input: unknown,
): Record<string, unknown> | null => {
  const rec = asRecord(input);
  if (!rec) return null;
  const next = { ...rec };
  if (typeof next.title !== "string" || next.title.trim() === "") {
    const t = asStringArray(next.title)[0];
    if (!t) return null;
    next.title = t;
  }
  if (typeof next.kind !== "string" || !ARTIFACT_KINDS.has(next.kind)) {
    const raw = String(next.kind ?? "").toLowerCase();
    next.kind = ARTIFACT_KINDS.has(raw)
      ? raw
      : raw.includes("sheet") || raw.includes("csv") || raw.includes("table")
        ? "sheet"
        : raw.includes("code") || raw.includes("script")
          ? "code"
          : raw.includes("text") || raw.includes("doc") || raw.includes("essay")
            ? "text"
            : "file";
  }
  return differs(rec, next) ? next : null;
};
