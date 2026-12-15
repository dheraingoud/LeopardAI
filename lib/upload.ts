/**
 * uploadFile — inline the file as a data: URL. There is no server upload
 * endpoint (/api/files/upload never existed; probing it wasted ~13s per file
 * on a dev-server 500). Data URLs survive the trip to the model — a blob:
 * object URL would die server-side ("URL scheme must be http, https, or data").
 * Images are shrunk to INLINE_IMAGE_MAX_BYTES because NVIDIA's hosted API takes
 * inline base64 images only under 180 KB.
 */
export type UploadedFile = { url: string; name: string; mediaType: string };

export const MAX_ATTACHMENT_BYTES = 3_000_000;

export const INLINE_IMAGE_MAX_BYTES = 130_000;

const IMAGE_EDGES = [1600, 1280, 1024, 768, 512];
const IMAGE_QUALITIES = [0.82, 0.65];

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function shrinkImage(
  file: File,
): Promise<{ blob: Blob; name: string; mediaType: string } | null> {
  if (!file.type.startsWith("image/")) return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    const edge = Math.max(bitmap.width, bitmap.height);
    if (edge <= IMAGE_EDGES[0] && file.size <= INLINE_IMAGE_MAX_BYTES) return null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    let blob: Blob | null = null;
    for (const target of IMAGE_EDGES) {
      const scale = Math.min(1, target / edge);
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of IMAGE_QUALITIES) {
        blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size <= INLINE_IMAGE_MAX_BYTES) break;
      }
      if (blob && blob.size <= INLINE_IMAGE_MAX_BYTES) break;
    }
    if (!blob) return null;
    const base = file.name.replace(/\.[^.]+$/, "");
    return { blob, name: `${base || "image"}.jpg`, mediaType: "image/jpeg" };
  } finally {
    bitmap.close();
  }
}

export async function uploadFile(file: File): Promise<UploadedFile> {
  const shrunk = await shrinkImage(file);
  const blob = shrunk?.blob ?? file;
  if (blob.size > MAX_ATTACHMENT_BYTES) {
    const mb = (blob.size / 1_000_000).toFixed(1);
    throw new Error(`${file.name} is ${mb} MB — attachments are capped at 3 MB.`);
  }
  return {
    url: await fileToDataUrl(blob),
    name: shrunk?.name ?? file.name,
    mediaType: (shrunk?.mediaType ?? file.type) || "application/octet-stream",
  };
}
