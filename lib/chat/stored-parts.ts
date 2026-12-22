// Convex refuses field names that start with $ or _, so message parts are saved with those names prefixed.

function renameKeys(value: unknown, rename: (key: string) => string): unknown {
  if (Array.isArray(value)) return value.map((item) => renameKeys(item, rename));
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [rename(key), renameKeys(item, rename)]));
}

export const packParts = <T>(parts: T): T =>
  renameKeys(parts, (key) => (/^[$_~]/.test(key) ? `~${key}` : key)) as T;

export const unpackParts = <T>(parts: T): T => renameKeys(parts, (key) => key.replace(/^~/, "")) as T;
