// Names a chat from its first user message: the title model first, then the utility model, then the message's first words.

import { generateText, type UIMessage } from "ai";

import { getTitleModelConfig, getUtilityModel, nimReasoningProviderOptions } from "@/lib/ai/models";
import { getTitleModel, getUtilityLanguageModel } from "@/lib/ai/providers";
import { withUpstreamSlot } from "@/lib/ai/upstream-slot";
import { titlePrompt } from "@/lib/ai/prompts";
import { cleanGeneratedTitle, fallbackTitleFrom, needsTitle } from "@/lib/ai/chat-title";
import { readChatTitle } from "@/lib/chat/db";

const TITLE_TIMEOUT_MS = 4_000;

function getTextFromUIMessage(message: UIMessage): string {
  return ((message.parts ?? []) as Array<{ type: string; text?: string }>)
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text as string)
    .join("\n")
    .trim();
}

function isFirstExchange(messages: UIMessage[]): boolean {
  const hasAssistant = messages.some((m) => m.role === "assistant");
  const hasUser = messages.some((m) => m.role === "user");
  return hasUser && !hasAssistant;
}

async function generateTitleFromUserMessage(message: UIMessage): Promise<string> {
  const input = getTextFromUIMessage(message)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
  const models = [
    { name: "title", model: getTitleModel, options: () => nimReasoningProviderOptions(getTitleModelConfig(), "off") },
    { name: "utility", model: getUtilityLanguageModel, options: () => nimReasoningProviderOptions(getUtilityModel(), "off") },
  ];
  for (const { name, model, options } of models) {
    try {
      const { text } = await withUpstreamSlot(() => generateText({
        model: model(),
        instructions: titlePrompt,
        prompt: `Message:\n"""\n${input}\n"""\n\nTitle:`,
        providerOptions: options(),
        abortSignal: AbortSignal.timeout(TITLE_TIMEOUT_MS),
      }));
      return cleanGeneratedTitle(text, input);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      console.warn(`[title] ${name} model failed${status ? ` (${status})` : ""}:`, String(error).slice(0, 300));
    }
  }
  console.warn("[title] using the message's first words");
  return fallbackTitleFrom(input);
}

async function titleForTurn(input: {
  chatId: string;
  userId: string;
  messages: UIMessage[];
}): Promise<string | null> {
  const firstUser = input.messages.find((m) => m.role === "user");
  if (!firstUser) return null;
  if (!isFirstExchange(input.messages)) {
    const persisted = await readChatTitle({
      chatId: input.chatId,
      userId: input.userId,
    });
    if (persisted === null) return null;
    if (!needsTitle(persisted)) return null;
  }
  return generateTitleFromUserMessage(firstUser);
}

function titleOrNull(title: Promise<string | null>, signal: AbortSignal): Promise<string | null> {
  if (signal.aborted) return Promise.resolve(null);
  return Promise.race([
    title,
    new Promise<null>((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true })),
  ]);
}

export { getTextFromUIMessage, titleForTurn, titleOrNull };
