/**
 * Attachment labeling: a text file part reaches the model as unmarked prose.
 */

export const MAX_ATTACHMENT_TEXT_CHARS = 120_000;

type UiFilePart = {
  type?: string;
  url?: string;
  filename?: string;
  mediaType?: string;
};

function decodeDataUrl(url: string): { bytes: Uint8Array; mediaType: string } | null {
  const match = /^data:([^;,]*)((?:;[^;,]*)*),(.*)$/s.exec(url);
  if (!match) return null;
  const mediaType = match[1] || "text/plain";
  try {
    if (/;base64/i.test(match[2])) {
      const binary = atob(match[3]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return { bytes, mediaType };
    }
    return { bytes: new TextEncoder().encode(decodeURIComponent(match[3])), mediaType };
  } catch {
    return null;
  }
}

function isTextual(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 4096);
  if (sample.length === 0) return true;
  let controls = 0;
  for (const byte of sample) {
    if (byte === 0) return false;
    if (byte < 9 || (byte > 13 && byte < 32)) controls += 1;
  }
  return controls / sample.length < 0.05;
}

function labelText(name: string, text: string): string {
  const clipped =
    text.length > MAX_ATTACHMENT_TEXT_CHARS
      ? `${text.slice(0, MAX_ATTACHMENT_TEXT_CHARS)}\n[truncated]`
      : text;
  return `[Attached file: ${name}]\n${clipped}`;
}

function labelNote(name: string, mediaType: string, reason: string): string {
  return `[Attached file: ${name}] (${mediaType || "unknown type"}) — ${reason}`;
}

export function hoistFilePartsToLastUser<T extends { role?: string; parts?: unknown }>(
  messages: T[],
): T[] {
  let lastUser = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i] as { role?: string; parts?: unknown };
    if (m?.role === "user" && Array.isArray(m.parts)) {
      lastUser = i;
      break;
    }
  }
  if (lastUser === -1) return messages;
  const seen = new Set<string>();
  const collected: unknown[] = [];
  const collect = (parts: unknown[]) =>
    parts.filter((p) => {
      const f = p as UiFilePart;
      if (f?.type !== "file") return true;
      const key =
        typeof f.url === "string" && f.url ? f.url : `${f.mediaType ?? ""}:${f.filename ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      collected.push(p);
      return false;
    });
  const out = messages.map((m, i) => {
    const mm = m as { role?: string; parts?: unknown };
    if (mm?.role !== "user" || !Array.isArray(mm.parts) || i === lastUser) return m;
    const kept = collect(mm.parts as unknown[]);
    if (kept.length === (mm.parts as unknown[]).length) return m;
    return {
      ...mm,
      parts:
        kept.length > 0 ? kept : [{ type: "text", text: "[attachment shown in the latest message]" }],
    } as T;
  });
  const lastKept = collect((messages[lastUser] as { parts?: unknown }).parts as unknown[]);
  if (collected.length === 0) return messages;
  out[lastUser] = {
    ...(messages[lastUser] as object),
    parts: [...collected, ...lastKept],
  } as T;
  return out;
}

export function labelFileAttachments<T extends { role?: string; parts?: unknown }>(
  messages: T[],
): T[] {
  return messages.map((message) => {
    if (message.role !== "user" || !Array.isArray(message.parts)) return message;
    let changed = false;
    const parts = (message.parts as UiFilePart[]).map((part) => {
      if (part?.type !== "file") return part;
      const mediaType = (part.mediaType ?? "").toLowerCase();
      if (/^(image|video|audio)\//.test(mediaType) || mediaType === "application/pdf") {
        return part;
      }
      const name = part.filename || "file";
      changed = true;
      if (typeof part.url !== "string" || !part.url.startsWith("data:")) {
        return {
          type: "text",
          text: labelNote(name, mediaType, "this file type cannot be read."),
        };
      }
      const decoded = decodeDataUrl(part.url);
      if (!decoded) {
        return {
          type: "text",
          text: labelNote(name, mediaType, "the file could not be decoded."),
        };
      }
      if (!isTextual(decoded.bytes)) {
        return {
          type: "text",
          text: labelNote(name, mediaType, "binary file, contents not shown."),
        };
      }
      return { type: "text", text: labelText(name, new TextDecoder().decode(decoded.bytes)) };
    });
    return changed ? ({ ...message, parts } as T) : message;
  });
}
