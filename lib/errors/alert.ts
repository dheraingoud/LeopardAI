// Turns a failure into a short, secret-free line and posts it to a Discord or Slack webhook.

export function describeError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text
    .replace(/nvapi-[\w-]+/g, "<key>")
    .replace(/Bearer\s+\S+/gi, "Bearer <token>")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "<token>")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>")
    .slice(0, 300);
}

export function errorKey(where: string, message: string): string {
  const shape = message.replace(/\b[0-9a-f]{8,}[0-9a-f-]*\b/gi, "#").replace(/\d+/g, "#");
  return `${where}: ${shape}`.slice(0, 200);
}

export function alertText(where: string, message: string): string {
  return `Leopard error in ${where}: ${message}`;
}

export async function sendAlert(
  url: string | undefined,
  where: string,
  message: string,
  post: (url: string, init: RequestInit) => Promise<unknown> = fetch,
): Promise<void> {
  if (!url) return;
  const text = alertText(where, message);
  await post(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: text, text, allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => {});
}
