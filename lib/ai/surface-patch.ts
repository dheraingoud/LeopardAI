// Live updates for generative UI: applies an updateUI call's JSON-pointer ops to an earlier surface, all or nothing.

export type SurfaceOp =
  | { op: "replace" | "add"; path: string; value: unknown }
  | { op: "remove"; path: string };

type Container = Record<string, unknown> | unknown[];

const BLOCKED = new Set(["__proto__", "prototype", "constructor"]);

function parsePointer(path: string): string[] | null {
  if (path === "") return [];
  if (!path.startsWith("/")) return null;
  const segments = path
    .slice(1)
    .split("/")
    .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
  return segments.some((s) => BLOCKED.has(s)) ? null : segments;
}

function isContainer(value: unknown): value is Container {
  return typeof value === "object" && value !== null;
}

function applyOne(doc: unknown, op: SurfaceOp): unknown {
  const segments = parsePointer(op.path);
  if (!segments || segments.length === 0) throw new Error("bad path");
  const root = structuredClone(doc);
  let parent: unknown = root;
  for (const segment of segments.slice(0, -1)) {
    if (!isContainer(parent) || !Object.hasOwn(parent, segment)) throw new Error("missing");
    parent = (parent as Record<string, unknown>)[segment];
  }
  if (!isContainer(parent)) throw new Error("missing");
  const key = segments[segments.length - 1];
  if (Array.isArray(parent)) {
    const index = key === "-" ? parent.length : Number(key);
    if (!Number.isInteger(index) || index < 0) throw new Error("bad index");
    if (op.op === "add") {
      if (index > parent.length) throw new Error("missing");
      parent.splice(index, 0, op.value);
    } else {
      if (index >= parent.length) throw new Error("missing");
      if (op.op === "remove") parent.splice(index, 1);
      else parent[index] = op.value;
    }
    return root;
  }
  if (op.op !== "add" && !Object.hasOwn(parent, key)) throw new Error("missing");
  if (op.op === "remove") delete parent[key];
  else parent[key] = op.value;
  return root;
}

export function applySurfaceOps(doc: unknown, ops: readonly SurfaceOp[]): unknown {
  try {
    return ops.reduce<unknown>((current, op) => applyOne(current, op), doc);
  } catch {
    return doc;
  }
}

type PatchPart = { type?: string; state?: string; input?: { id?: unknown; ops?: unknown } };

export function collectSurfacePatches(
  messages: readonly { parts?: readonly unknown[] }[],
  surfaceId: string,
): SurfaceOp[][] {
  const batches: SurfaceOp[][] = [];
  for (const message of messages) {
    for (const raw of message.parts ?? []) {
      const part = raw as PatchPart;
      if (part.type !== "tool-updateUI" || part.state !== "output-available") continue;
      if (part.input?.id !== surfaceId || !Array.isArray(part.input.ops)) continue;
      batches.push(part.input.ops as SurfaceOp[]);
    }
  }
  return batches;
}

export function liveSpec(spec: unknown, messages: readonly { parts?: readonly unknown[] }[]): unknown {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) return spec;
  const id = (spec as Record<string, unknown>).id;
  if (typeof id !== "string") return spec;
  const { id: _id, ...rest } = spec as Record<string, unknown>;
  return collectSurfacePatches(messages, id).reduce<unknown>((current, ops) => applySurfaceOps(current, ops), rest);
}
