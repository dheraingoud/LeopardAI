/**
 * uploadFile — inline the file as a data: URL. There is no server upload
 * endpoint (/api/files/upload never existed; probing it wasted ~13s per file
 * on a dev-server 500). Data URLs survive the trip to the model — a blob:
 * object URL would die server-side ("URL scheme must be http, https, or data").
 */
export type UploadedFile = { url: string; name: string; mediaType: string };

export const MAX_ATTACHMENT_BYTES = 3_000_000;

const MAX_IMAGE_EDGE = 1600;
const IMAGE_JPEG_QUALITY = 0.82;
const IMAGE_REENCODE_ABOVE_BYTES = 600_000;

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
    if (edge <= MAX_IMAGE_EDGE && file.size <= IMAGE_REENCODE_ABOVE_BYTES) return null;
    const scale = Math.min(1, MAX_IMAGE_EDGE / edge);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", IMAGE_JPEG_QUALITY),
    );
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
