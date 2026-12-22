// Tests documentCardStatus in lib/chat/tool-parts.ts.

import { declinedTools, documentCardStatus, spentTools } from "../lib/tools/parts.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();
  t.equal(documentCardStatus("output-available", false), "ready", "finished document");
  t.equal(documentCardStatus("approval-requested", false), "hidden", "waiting for approval is not an interruption");
  t.equal(documentCardStatus("approval-responded", false), "hidden", "just decided is not an interruption");
  t.equal(documentCardStatus("output-denied", false), "declined", "denied by the user");
  t.equal(documentCardStatus("input-streaming", true), "writing", "live turn is writing");
  t.equal(documentCardStatus("input-available", false), "interrupted", "settled without output");
  const made = { type: "tool-createDocument", state: "output-available" };
  t.equal(spentTools([made]).join(), "createDocument", "a created document is not created again in the same turn");
  t.equal(spentTools([{ ...made, state: "output-denied" }]).length, 0, "a denied call is not spent");
  t.equal(spentTools([{ type: "tool-webFetch", state: "output-available" }]).length, 0, "lookups stay available");
  const approved = { type: "tool-createDocument", state: "approval-responded", approval: { approved: true } };
  t.equal(spentTools([approved]).join(), "createDocument", "an approved call about to run counts as spent");
  t.equal(spentTools([{ ...approved, approval: { approved: false } }]).length, 0, "a refused call does not");
  const refused = { type: "tool-webFetch", state: "approval-responded", approval: { approved: false } };
  t.equal(declinedTools([refused, { type: "tool-webFetch", state: "output-denied" }]).join(), "webFetch", "a declined tool is not asked for again in the same reply");
  t.equal(declinedTools([approved, { type: "text", state: "done" }]).length, 0, "nothing declined, nothing withheld");
  return t;
}
