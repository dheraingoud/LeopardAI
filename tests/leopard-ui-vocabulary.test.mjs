// Tests that every component Leopard exposes to the model is fully wired: it
// has a zod definition in the forked vocabulary and a render component in the
// forked library. A name that resolves in only one of the two throws at module
// load in the app, so this guards the vocabulary list against drift.

import {
  leopardUiLibrary,
  leopardUiTreeSchema,
  LEOPARD_UI_COMPONENTS,
} from "../lib/ai/generative-ui-schema.ts";
import { defaultGenerativeUILibrary } from "../leopard-ui/generative-ui/src/vocabulary/index.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  const expected = [
    "Button",
    "Select",
    "Input",
    "Checkbox",
    "DatePicker",
    "Slider",
    "RadioGroup",
    "CheckboxGroup",
    "Carousel",
  ];
  for (const name of expected) {
    t.ok(
      LEOPARD_UI_COMPONENTS.includes(name),
      `the vocabulary exposes ${name}`,
    );
  }

  for (const name of LEOPARD_UI_COMPONENTS) {
    t.ok(
      Boolean(leopardUiLibrary[name]),
      `${name} has a definition`,
    );
    t.ok(
      Boolean(defaultGenerativeUILibrary[name]),
      `${name} has a render component`,
    );
  }

  const json = JSON.stringify(leopardUiTreeSchema());
  t.equal(json.includes("$ref"), false, "the expanded schema has no $ref");
  t.equal(json.includes("$defs"), false, "the expanded schema has no $defs");
  t.ok(
    Buffer.byteLength(json) < 6000,
    `the expanded schema stays under the token budget (${Buffer.byteLength(json)} bytes)`,
  );

  const schema = leopardUiTreeSchema();
  for (const name of expected) {
    t.ok(
      schema.properties._type.enum.includes(name),
      `the schema enum lists ${name}`,
    );
  }

  t.ok(
    Boolean(schema.properties.min),
    "the schema carries the min prop",
  );
  t.ok(
    Boolean(schema.properties.max),
    "the schema carries the max prop",
  );
  t.ok(
    Boolean(schema.properties.step),
    "the schema carries the slider step prop",
  );
  t.ok(
    Boolean(schema.properties.unit),
    "the schema carries the slider unit prop",
  );
  t.ok(
    Boolean(schema.properties.progress),
    "the schema carries the checkbox group progress prop",
  );

  return { passed: t.passed, failed: t.failed };
}
