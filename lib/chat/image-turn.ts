// Image-model turns: generate through /api/generate/image and answer with the picture.

import { createUIMessageStream, createUIMessageStreamResponse, generateId, type UIMessage } from "ai";

import { resolveImageDimensions, type ImageAspectRatio } from "@/lib/ai/models";
import { internalHeaders } from "@/lib/api/guard";
import { DEV_USER_ID } from "@/lib/dev-user";
import { getTextFromUIMessage } from "./title";

function lastUserMessage(messages: UIMessage[]): UIMessage | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") return messages[i];
  }
  return null;
}

export async function streamImageGeneration({
  request,
  messages,
  modelId,
  userId,
  assistantId,
  onText,
}: {
  request: Request;
  messages: UIMessage[];
  modelId: string;
  userId: string | null;
  assistantId: string;
  onText: (text: string) => Promise<void>;
}): Promise<Response> {
  const lastUser = lastUserMessage(messages);
  const prompt = lastUser ? getTextFromUIMessage(lastUser) : "";
  if (!prompt) {
    return Response.json(
      { error: "empty_prompt", message: "Describe the image you want — a prompt is required." },
      { status: 400 },
    );
  }

  let editImage: string | undefined;
  if (lastUser && Array.isArray((lastUser as { parts?: unknown[] }).parts)) {
    const filePart = (lastUser as { parts: Array<{ type?: string; mediaType?: string; url?: string }> }).parts.find(
      (p) => p?.type === "file" && (p?.mediaType ?? "").startsWith("image/"),
    );
    editImage = filePart?.url || undefined;
  }

  const { width, height } = resolveImageDimensions("1:1" as ImageAspectRatio);
  const quotaUserId = userId ?? DEV_USER_ID;

  const imageResponse = await fetch(new URL("/api/generate/image", request.url), {
    method: "POST",
    headers: internalHeaders(),
    body: JSON.stringify({
      prompt,
      model: modelId,
      userId: quotaUserId,
      width,
      height,
      ...(editImage ? { editImage } : {}),
    }),
  });

  const payload = (await imageResponse.json().catch(() => ({}))) as {
    url?: string;
    usage?: { used?: number; limit?: number };
    error?: string;
  };

  if (!imageResponse.ok || !payload.url) {
    return Response.json(
      { error: payload.error || "image_generation_failed" },
      { status: imageResponse.status || 500 },
    );
  }

  const remaining =
    typeof payload.usage?.limit === "number" && typeof payload.usage?.used === "number"
      ? Math.max(0, payload.usage.limit - payload.usage.used)
      : null;
  const quotaLine = remaining === null ? "" : `\n\n_Remaining generations today: ${remaining}_`;
  const body = `Generated image:\n\n![Generated image](${payload.url})${quotaLine}`;

  await onText(body);

  const stream = createUIMessageStream({
    execute: async ({ writer: dataStream }) => {
      const partId = generateId();
      dataStream.write({ type: "text-start", id: partId });
      dataStream.write({ type: "text-delta", id: partId, delta: body });
      dataStream.write({ type: "text-end", id: partId });
    },
    generateId: () => assistantId,
  });

  return createUIMessageStreamResponse({ stream });
}
