// Generative-UI action dispatch: a fired `_action` payload becomes the next user turn, so the surface the model painted drives the conversation it belongs to.

import type { Action } from "@/leopard-ui/generative-ui/ir";

export type GenerativeUIActionSender = (action: Action) => void;

const words = (key: string): string => {
  const spaced = key.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

const readable = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return value.map(readable).filter(Boolean).join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

const answerLines = (values: Record<string, unknown>): string[] =>
  Object.entries(values)
    .map(([key, value]) => [words(key), readable(value)])
    .filter(([, text]) => text !== "")
    .map(([label, text]) => `${label}: ${text}`);

export function actionToUserTurn({ type, $input: input, ...details }: Action): string {
  const isForm = typeof input === "object" && input !== null && !Array.isArray(input);
  const single = isForm ? "" : readable(input);
  return [
    single ? `${words(type)}: ${single}` : words(type),
    ...answerLines(details),
    ...(isForm ? answerLines(input as Record<string, unknown>) : []),
  ].join("\n");
}

export function createLeopardDispatch(
  send: GenerativeUIActionSender,
): (action: Action) => void {
  return (action) => {
    if (typeof action?.type !== "string" || action.type.length === 0) {
      console.warn(
        "[leopard] generative-UI action has no `type` — the payload was dropped.",
      );
      return;
    }
    send(action);
  };
}
