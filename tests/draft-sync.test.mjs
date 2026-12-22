// Tests the real lib/draft-sync.ts: the composer buffer and the Convex draft row are two copies of one value.
// The row is a lagging mirror, so a server echo must never overwrite newer local text.

import {
  applyServerDraft,
  editDraft,
  initialDraftState,
  markDraftWritten,
} from "../lib/draft-sync.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  {
    const hydrated = applyServerDraft(initialDraftState(), "stored text");
    t.equal(hydrated.value, "stored text", "the stored draft hydrates the buffer");
    t.equal(hydrated.hydrated, true, "hydration marks the buffer hydrated");
  }

  {
    const hydrated = applyServerDraft(initialDraftState(), undefined);
    t.equal(hydrated.value, "", "a chat with no stored draft hydrates empty");
  }

  {
    const edited = editDraft(initialDraftState(), "secret");
    const echoed = applyServerDraft(edited, "older server text");
    t.equal(
      echoed.value,
      "secret",
      "a pre-hydration edit survives hydration",
    );
    t.equal(echoed.pending, "secret", "the pre-hydration edit stays pending");
  }

  {
    const hydrated = applyServerDraft(initialDraftState(), "stored text");
    const edited = editDraft(hydrated, "secret plan");
    const echoed = applyServerDraft(edited, "secret plan");
    t.equal(
      echoed.value,
      "secret plan",
      "a server echo of the current text does not change the buffer",
    );
  }

  {
    const hydrated = applyServerDraft(initialDraftState(), "secret plan");
    const edited = editDraft(hydrated, "");
    const echoed = applyServerDraft(edited, "secret plan");
    t.equal(
      echoed.value,
      "",
      "a stale server echo does not resurrect deleted text",
    );
    t.equal(
      echoed.pending,
      "",
      "the deletion is what stays pending",
    );
  }

  {
    const hydrated = applyServerDraft(initialDraftState(), "stored text");
    const edited = editDraft(hydrated, "secret");
    const written = markDraftWritten(edited, "secret");
    t.equal(written.pending, null, "a written edit stops being pending");
  }

  {
    const hydrated = applyServerDraft(initialDraftState(), "stored text");
    const edited = editDraft(hydrated, "secret");
    const written = markDraftWritten(edited, "older");
    t.equal(
      written.pending,
      "secret",
      "an edit made while the write was in flight stays pending",
    );
  }

  return { passed: t.passed, failed: t.failed };
}
