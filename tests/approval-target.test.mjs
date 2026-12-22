// Tests the real lib/approval-target.ts: only a still-pending gate counts as pending.

import { isPendingApprovalPart } from "../lib/approval-target.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();
  t.equal(isPendingApprovalPart({ type: "tool-webFetch", state: "approval-requested" }), true, "pending gate matches");
  t.equal(isPendingApprovalPart({ state: "approval-responded" }), false, "responded part does not match");
  t.equal(isPendingApprovalPart(null), false, "null part does not match");
  t.equal(isPendingApprovalPart("approval-requested"), false, "a bare string is not a part");
  return t;
}
