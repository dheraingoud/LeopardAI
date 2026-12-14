import localforage from "localforage";

const IMAGE_CACHE_PREFIX = "leopard-image";

export interface ImageCacheEntry {
  id: string;
  url: string;
  mimeType?: string;
  createdAt: number;
}

const imageStore = localforage.createInstance({
  name: "leopard",
  storeName: "images",
});

function buildStorageKey(messageId: string) {
  return `${IMAGE_CACHE_PREFIX}:${messageId}`;
}

function normalizeImageId(value: string) {
  return value.trim().toUpperCase();
}

function extractImagePlaceholders(content: string): Array<{ id: string }> {
  const regex = /!\[[^\]]*\]\(#img-([A-Z0-9-]+)\)\s*<!--\s*img:([A-Z0-9-]+)\s*-->/gi;
  const placeholders: Array<{ id: string }> = [];

  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const a = normalizeImageId(match[1]);
    const b = normalizeImageId(match[2]);
    placeholders.push({ id: a === b ? a : b });
  }

  return placeholders;
}

export async function hydrateMessageImages(
  messageId: string,
  content: string,
): Promise<string> {
  const placeholders = extractImagePlaceholders(content);
  if (placeholders.length === 0) return content;

  const key = buildStorageKey(messageId);
  const cached = (await imageStore.getItem<ImageCacheEntry[]>(key)) || [];
  if (cached.length === 0) return content;

  const map = new Map<string, ImageCacheEntry>();
  for (const item of cached) {
    map.set(normalizeImageId(item.id), item);
  }

  let hydrated = content;
  for (const placeholder of placeholders) {
    const entry = map.get(placeholder.id);
    if (!entry) continue;

    const safeId = placeholder.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(
      `!\\[[^\\]]*\\]\\(#img-${safeId}\\)\\s*<!--\\s*img:${safeId}\\s*-->`,
      "gi",
    );
    hydrated = hydrated.replace(pattern, `![Generated image](${entry.url})`);
  }

  // Unresolvable placeholders (cache miss — cleared storage, different
  // browser) must not render as raw #img-UUID markdown (audit 2026-10-09
  // misfire hunt). Swap for a plain note.
  hydrated = hydrated.replace(
    /!\[[^\]]*\]\(#img-[A-Za-z0-9-]+\)\s*(<!--\s*img:[A-Za-z0-9-]+\s*-->)?/g,
    "*[image unavailable — generated in an earlier session]*",
  );

  return hydrated;
}
