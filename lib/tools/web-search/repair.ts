// Fixes webSearch arguments: a query as a list, both domain filters at once, domain lists sent as text.

import { asRecord, asStringArray, differs } from "../coerce";

export const repair = (
  input: unknown,
): Record<string, unknown> | null => {
  const rec = asRecord(input);
  if (!rec) return null;
  const next = { ...rec };
  if (next.allowed_domains !== undefined && next.blocked_domains !== undefined) {
    delete next.blocked_domains;
  }
  if (next.allowed_domains !== undefined) {
    const list = asStringArray(next.allowed_domains);
    if (list.length === 0) delete next.allowed_domains;
    else next.allowed_domains = list;
  }
  if (next.blocked_domains !== undefined) {
    const list = asStringArray(next.blocked_domains);
    if (list.length === 0) delete next.blocked_domains;
    else next.blocked_domains = list;
  }
  if (typeof next.query !== "string" || next.query.trim() === "") {
    const q = asStringArray(next.query)[0];
    if (!q) return null;
    next.query = q;
  }
  return differs(rec, next) ? next : null;
};
