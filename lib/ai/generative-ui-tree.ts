/**
 * Extracts the generative-UI node from a presentUI tool call's arguments.
 */

import { fixJson } from "@/lib/fix-json";

function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    try {
      return JSON.parse(fixJson(value)[0]);
    } catch {
      return undefined;
    }
  }
}

function unwrapItemMaps(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(unwrapItemMaps);
  if (!value || typeof value !== "object") return value;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 1 && entries[0][0] === "item" && typeof entries[0][1] === "object") {
    return [entries[0][1]].flat().map(unwrapItemMaps);
  }
  return Object.fromEntries(entries.map(([key, inner]) => [key, unwrapItemMaps(inner)]));
}

export function generativeUiNode(input: unknown): unknown {
  const args = parseMaybeJson(input);
  if (!args || typeof args !== "object") return undefined;
  const record = args as Record<string, unknown>;
  if ("_type" in record) return unwrapItemMaps(record);
  if ("tree" in record) {
    const tree = parseMaybeJson(record["tree"]);
    if (tree && typeof tree === "object") return unwrapItemMaps(tree);
  }
  return undefined;
}
