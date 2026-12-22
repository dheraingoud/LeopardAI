// Tests the real lib/ai/generative-ui-tree.ts and generative-ui-schema.ts:
// the node extractor accepts every shape the provider delivers, and the tool
// schema stays free of $ref/$defs so providers that do not resolve them still
// see the node's shape.

import { generativeUiNode } from "../lib/ai/generative-ui-tree.ts";
import {
  leopardUiTreeSchema,
  LEOPARD_UI_COMPONENTS,
} from "../lib/ai/generative-ui-schema.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  const node = { _type: "Card", title: "Launch" };
  t.ok(
    JSON.stringify(generativeUiNode(node)) === JSON.stringify(node),
    "reads the root node from tool args",
  );
  t.ok(
    JSON.stringify(generativeUiNode(JSON.stringify(node))) ===
      JSON.stringify(node),
    "parses a JSON string of args",
  );

  const nested = { _type: "Row", children: [{ _type: "Text", value: "hi" }] };
  t.ok(
    JSON.stringify(generativeUiNode({ tree: nested })) ===
      JSON.stringify(nested),
    "reads the legacy tree wrapper",
  );
  t.ok(
    JSON.stringify(generativeUiNode({ tree: JSON.stringify(nested) })) ===
      JSON.stringify(nested),
    "parses a stringified tree wrapper",
  );

  const partial = '{"tree":"{\\"_type\\":\\"Card\\",\\"title\\":\\"La';
  t.equal(
    generativeUiNode(partial)?._type,
    "Card",
    "repairs a partially streamed tree",
  );

  t.equal(generativeUiNode(undefined), undefined, "no node for undefined");
  t.equal(generativeUiNode(null), undefined, "no node for null");
  t.equal(generativeUiNode("not json"), undefined, "no node for junk");
  t.equal(generativeUiNode({}), undefined, "no node for an empty object");
  t.equal(
    generativeUiNode({ tree: null }),
    undefined,
    "no node for a null tree",
  );

  const json = JSON.stringify(leopardUiTreeSchema());
  t.equal(json.includes("$ref"), false, "schema has no $ref");
  t.equal(json.includes("$defs"), false, "schema has no $defs");

  const schema = leopardUiTreeSchema();
  t.equal(schema.type, "object", "schema root is an object");
  t.equal(
    JSON.stringify(schema.required),
    JSON.stringify(["_type"]),
    "schema root requires _type",
  );
  t.equal(
    JSON.stringify(schema.properties._type.enum) ===
      JSON.stringify([...LEOPARD_UI_COMPONENTS]),
    true,
    "schema _type enum is the Leopard vocabulary",
  );

  const children = schema.properties.children;
  t.equal(children.anyOf.length, 3, "children accepts three shapes");
  t.equal(children.anyOf[0].type, "string", "children accepts text");
  t.equal(
    JSON.stringify(children.anyOf[1].required),
    JSON.stringify(["_type"]),
    "children accepts a node",
  );
  t.equal(
    JSON.stringify(children.anyOf[2].items.anyOf[1].required),
    JSON.stringify(["_type"]),
    "children accepts a list of nodes",
  );
  t.equal(
    children.anyOf[2].items.anyOf[0].type,
    "string",
    "a list of children may mix text and nodes",
  );

  t.ok(
    "description" in schema.properties,
    "the description prop survives the description strip",
  );
  t.ok(
    !json.includes('"description": {"'),
    "schema keywords named description are stripped",
  );

  const bytes = Buffer.byteLength(json);
  t.ok(bytes < 6000, `schema stays under the token budget (${bytes} bytes)`);

  const wrapped = generativeUiNode({ _type: "Card", children: { item: { _type: "RadioGroup", options: { item: [{ value: "a" }, { value: "b" }] } } } });
  t.equal(Array.isArray(wrapped.children), true, "a lone wrapped child becomes a list");
  t.equal(wrapped.children[0].options.length, 2, "wrapped options become a list");
  t.equal(generativeUiNode({ _type: "Card", data: { item: "x", price: 1 } }).data.price, 1, "ordinary objects are untouched");

  return { passed: t.passed, failed: t.failed };
}
