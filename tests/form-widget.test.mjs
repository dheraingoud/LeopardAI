// Tests the real lib/ai/widget-schema.ts normalizer: the client renders raw
// tool args, so a form's `fields` can arrive as a JSON string, with missing
// names, unknown types, or malformed entries.

import { normalizeFormFields } from "../lib/ai/widget-schema.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  const fields = normalizeFormFields([
    { name: "email", label: "Email", type: "email" },
    { name: "role", label: "Role", type: "select", options: ["Dev", "Ops"] },
  ]);
  t.equal(fields.length, 2, "keeps well-formed fields");
  t.equal(fields[0].type, "email", "keeps the field type");
  t.equal(fields[1].options.length, 2, "keeps select options");

  const stringified = normalizeFormFields(
    JSON.stringify([{ name: "a", label: "A", type: "text" }]),
  );
  t.equal(stringified.length, 1, "parses a stringified fields array");
  t.equal(stringified[0].name, "a", "reads the name from a stringified field");

  t.equal(normalizeFormFields(undefined).length, 0, "no fields for undefined");
  t.equal(normalizeFormFields(null).length, 0, "no fields for null");
  t.equal(normalizeFormFields("not json").length, 0, "no fields for junk");
  t.equal(normalizeFormFields(42).length, 0, "no fields for a number");

  const repaired = normalizeFormFields([
    { name: "ok", label: "Ok", type: "text" },
    { label: "no name", type: "text" },
    { name: "weird", label: "Weird", type: "color-picker" },
    "junk",
    null,
  ]);
  t.equal(repaired.length, 2, "drops entries without a usable name");
  t.equal(repaired[1].type, "text", "falls back to text for an unknown type");

  const labelled = normalizeFormFields([{ name: "only_name", type: "text" }]);
  t.equal(labelled[0].label, "only_name", "falls back to the name as label");

  return { passed: t.passed, failed: t.failed };
}
