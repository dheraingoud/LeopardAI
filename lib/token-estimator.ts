const CHARS_PER_TOKEN = 4;
const CHARS_PER_TOKEN_CJK = 2.5;
const CHARS_PER_TOKEN_JSON = 3;
const SYSTEM_PROMPT_RESERVE = 1000;
const RESPONSE_RESERVE = 3000;
const SAFETY_MARGIN = 0.05;
const MESSAGE_OVERHEAD = 4;
const IMAGE_TOKENS_VISION = 85;

const CJK_RANGES = /[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\uAC00-\uD7AF]/g;

export interface TokenMessage {
  role: string;
  content: string;
  imageUrls?: string[];
}

export function estimateTokens(text: string): number {
  if (!text) return 0;

  const cjkMatches = text.match(CJK_RANGES);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const nonCjkCount = text.length - cjkCount;

  const tokens = (nonCjkCount / CHARS_PER_TOKEN) + (cjkCount / CHARS_PER_TOKEN_CJK);
  return Math.ceil(tokens);
}

export function estimateJsonTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / CHARS_PER_TOKEN_JSON);
}

export function estimateMessageTokens(msg: TokenMessage): number {
  const textTokens = estimateTokens(msg.content);
  const imageTokens = msg.imageUrls
    ? msg.imageUrls.length * IMAGE_TOKENS_VISION
    : 0;
  return textTokens + imageTokens + MESSAGE_OVERHEAD;
}

export function estimateConversationTokens(messages: TokenMessage[]): number {
  return messages.reduce((sum, msg) => sum + estimateMessageTokens(msg), 0);
}

export function getContextBudget(contextWindow: number): number {
  const budget = contextWindow - SYSTEM_PROMPT_RESERVE - RESPONSE_RESERVE;
  return Math.floor(budget * (1 - SAFETY_MARGIN));
}

export function getHistoryBudget(
  contextWindow: number,
  fixedOverheadTokens: number,
  responseReserveTokens: number = RESPONSE_RESERVE,
): number {
  const budget =
    contextWindow - fixedOverheadTokens - responseReserveTokens;
  return Math.max(0, Math.floor(budget * (1 - SAFETY_MARGIN)));
}
