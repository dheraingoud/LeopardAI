import { toJSONSchema } from "leopard-stream";
import type { JSONSchema7, JSONSchema7Definition } from "json-schema";
import { isReservedKey, MODEL_KEYS } from "./constants";
import type { GenerativeUILibrary } from "./types";
import { mapSubschemas, scopeSchema } from "./scopeSchema";
import { isDefaultGenerativeUIComponent } from "./defaultGenerativeUIComponents";

export function buildPresentParameters(
  library: GenerativeUILibrary,
): JSONSchema7 {
  const names = Object.keys(library);

  const props = new Map<string, JSONSchema7Definition[]>();
  const propSchemas = new Map<string, Set<string>>();
  const propOwners = new Map<string, string[]>();
  const componentSchemas: Record<string, JSONSchema7> = {};
  for (const [index, name] of names.entries()) {
    const definition = `component${index}`;
    const { schema: propsSchema, referenced } = scopeSchema(
      toJSONSchema(library[name]!.properties),
      `#/$defs/${definition}`,
    );
    if (propsSchema.type !== "object") {
      throw new Error(
        `[leopard-ui/generative-ui] Component "${name}": ` +
          "`properties` must be an object schema (e.g. `z.object({ ... })`).",
      );
    }
    let merged = false;
    for (const [key, schema] of Object.entries(propsSchema.properties ?? {})) {
      if (isReservedKey(key) || key === "children") continue;
      if (key === "__proto__") continue;
      const fingerprint = canonicalSerialize(schema);
      const seenSchemas = propSchemas.get(key) ?? new Set<string>();
      if (!seenSchemas.has(fingerprint)) {
        seenSchemas.add(fingerprint);
        propSchemas.set(key, seenSchemas);
        props.set(key, [...(props.get(key) ?? []), schema]);
        merged = true;
      }
      propOwners.set(key, [...(propOwners.get(key) ?? []), name]);
    }
    if (referenced && merged) {
      const { $schema: _, $id: _id, ...embedded } = propsSchema;
      componentSchemas[definition] = embedded;
    }
  }

  if (process.env["NODE_ENV"] !== "production") {
    for (const [key, owners] of propOwners) {
      if (
        owners.length < 2 ||
        owners.every((name) =>
          isDefaultGenerativeUIComponent(name, library[name]!.properties),
        )
      ) {
        continue;
      }
      console.warn(
        `[leopard-ui/generative-ui] Prop "${key}" is declared by ` +
          `${formatComponentList(owners)}; combining their schemas in the ` +
          "model hint.",
      );
    }
  }

  const typeDescription =
    names.length > 0
      ? `The component to render. ${names
          .map((name) => `"${name}": ${library[name]!.description}`)
          .join("; ")}`
      : "The component to render.";

  const node: JSONSchema7 = {
    type: "object",
    properties: {
      [MODEL_KEYS.type]: {
        type: "string",
        enum: names,
        description: typeDescription,
      },
      [MODEL_KEYS.key]: {
        description:
          "Stable identity for this UI node. Use it for list items that may reorder.",
        anyOf: [{ type: "string" }, { type: "number" }],
      },
      ...Object.fromEntries(
        [...props].map(([key, schemas]) => [
          key,
          schemas.length === 1 ? schemas[0]! : { anyOf: schemas },
        ]),
      ),
      children: { $ref: "#/$defs/children" },
    },
    required: [MODEL_KEYS.type],
  };

  const children: JSONSchema7 = {
    description: "Nested generative UI rendered inside this component.",
    anyOf: [
      { type: "string" },
      { $ref: "#/$defs/node" },
      {
        type: "array",
        items: { anyOf: [{ type: "string" }, { $ref: "#/$defs/node" }] },
      },
    ],
  };

  const parameters: JSONSchema7 = {
    ...node,
    $defs: { node, children, ...componentSchemas },
  };

  if (process.env["NODE_ENV"] !== "production") {
    for (const name of collectPropertyNames(parameters)) {
      if (PORTABLE_PROPERTY_NAME.test(name)) continue;
      console.warn(
        `[leopard-ui/generative-ui] Prop "${name}" does not match ` +
          `${PORTABLE_PROPERTY_NAME.source}, so Anthropic models reject the ` +
          "whole `present` schema.",
      );
    }
  }

  return parameters;
}

const PORTABLE_PROPERTY_NAME = /^[a-zA-Z0-9_.-]{1,64}$/;

function collectPropertyNames(
  schema: JSONSchema7Definition,
  names = new Set<string>(),
): Set<string> {
  if (typeof schema === "boolean") return names;
  for (const name of Object.keys(schema.properties ?? {})) names.add(name);
  mapSubschemas(schema, (subschema) => {
    collectPropertyNames(subschema, names);
    return subschema;
  });
  return names;
}

function canonicalSerialize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalSerialize).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${canonicalSerialize((value as Record<string, unknown>)[key])}`,
      )
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? String(value);
}

function formatComponentList(names: string[]) {
  if (names.length <= 2) return names.map((name) => `"${name}"`).join(" and ");

  return `${names
    .slice(0, -1)
    .map((name) => `"${name}"`)
    .join(", ")}, and "${names[names.length - 1]}"`;
}
