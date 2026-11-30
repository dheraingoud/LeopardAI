import type { ReadonlyJSONObject } from "./json-value";

export type JsonParserBackend = {
  readonly currentArgs: ReadonlyJSONObject;
  append(delta: string): JsonParserBackend | undefined;
};

export type JsonParserBackendContext = {
  readonly text: string;
  readonly fallback: ReadonlyJSONObject;

  readonly createSnapshot: (
    value: ReadonlyJSONObject,
    state: "partial" | "complete",
    partialPath: readonly (string | number)[],
  ) => ReadonlyJSONObject;
};

export type JsonParserBackendFactory = (
  context: JsonParserBackendContext,
) => JsonParserBackend | undefined;

const registryKey = Symbol.for("leopard-stream.json-parser-backends.v1");
type Registration = { factory: JsonParserBackendFactory };
const registryHost = globalThis as typeof globalThis & {
  [registryKey]?: Registration[];
};

export const registerJsonParserBackend = (
  factory: JsonParserBackendFactory,
): (() => void) => {
  const registrations = (registryHost[registryKey] ??= []);
  const registration = { factory };
  registrations.push(registration);
  return () => {
    const index = registrations.indexOf(registration);
    if (index !== -1) registrations.splice(index, 1);
  };
};

export const createJsonParserBackend = (context: JsonParserBackendContext) =>
  registryHost[registryKey]?.at(-1)?.factory(context);
