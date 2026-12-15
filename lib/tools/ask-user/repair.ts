// Fixes askUser arguments: questions sent as a list, options sent as objects or text.

import { asRecord, asStringArray, differs, asText, asRecordList } from "../coerce";

export const repair = (
  input: unknown,
): Record<string, unknown> | null => {
  const rec = asRecord(input);
  if (!rec) return null;
  const next = { ...rec };
  const asked = asRecordList(next.questions).map(askStep).filter((s) => s !== null);
  if (asked.length > 0 && next.question === undefined) {
    next.question = asked[0].question;
    next.options = asked[0].options;
    next.followUps = asked.slice(1);
    delete next.questions;
  }
  if (typeof next.question !== "string" || next.question.trim() === "") {
    const q = asStringArray(next.question)[0];
    if (!q) return null;
    next.question = q;
  }
  const options = asStringArray(next.options);
  if (options.length < 2) return null;
  next.options = options.slice(0, 4);
  if (next.followUps !== undefined) {
    const followUps = asRecordList(next.followUps).map(askStep).filter((s) => s !== null).slice(0, 3);
    if (followUps.length > 0) next.followUps = followUps;
    else delete next.followUps;
  }
  return differs(rec, next) ? next : null;
};

const askStep = (step: Record<string, unknown>): { question: string; options: string[] } | null => {
  const question = asText(step.question);
  const options = asStringArray(step.options).slice(0, 4);
  return question && options.length >= 2 ? { question, options } : null;
};
