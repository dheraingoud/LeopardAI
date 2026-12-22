// Writes one document's content with a model, passing each piece of text to onText.
// A model error is thrown, so the caller never mistakes a failure for an empty document.

import { smoothStream, streamText } from "ai";
import { getLanguageModel } from "@/lib/ai/providers";

const MAX_DOCUMENT_TOKENS = 16_384;

export function documentPrompt({
  title,
  brief,
  request,
  current,
}: {
  title: string;
  brief?: string;
  request?: string;
  current?: string;
}): string {
  const sections = [
    ["File", title],
    ["What it must contain or change", brief],
    ["The user's message (write only the file it asks for, not a chat reply)", request],
    ["Current content of the file. Return the whole file with the change applied", current],
  ];
  return sections
    .filter(([, text]) => text?.trim())
    .map(([label, text]) => `${label}:\n${text!.trim()}`)
    .join("\n\n");
}

export async function writeDocument({
  modelId,
  system,
  prompt,
  signal,
  onText,
}: {
  modelId: string;
  system: string;
  prompt: string;
  signal: AbortSignal;
  onText: (text: string) => void;
}): Promise<void> {
  const { fullStream } = streamText({
    model: getLanguageModel(modelId),
    instructions: system,
    experimental_transform: smoothStream({ chunking: "word" }),
    prompt,
    maxOutputTokens: MAX_DOCUMENT_TOKENS,
    abortSignal: signal,
    onError: () => {},
  });
  for await (const part of fullStream) {
    if (part.type === "error") throw part.error;
    if (part.type === "text-delta") onText(part.text);
  }
}
