// The database refuses field names that start with $ or _, which interactive cards use.
import { createAssert } from "./harness.mjs";
import { packParts, unpackParts } from "../lib/chat/stored-parts.ts";

export function run() {
  const t = createAssert();
  const parts = [{ type: "tool-presentUI", input: { root: [{ value: { $field: "plan" }, _id: 1, "~x": 2, gone: undefined }] } }, { type: "text", text: "$5" }];
  const packed = packParts(parts);
  t.ok(!/"[$_]/.test(JSON.stringify(packed).replace('"$5"', "")), "no stored name starts with $ or _");
  t.equal(JSON.stringify(unpackParts(packed)), JSON.stringify(parts), "reading gives back what was written");
  t.equal(JSON.stringify(unpackParts(parts)), JSON.stringify([{ type: "tool-presentUI", input: { root: [{ value: { $field: "plan" }, _id: 1, x: 2 }] } }, { type: "text", text: "$5" }]), "older rows still read");
  return t;
}
