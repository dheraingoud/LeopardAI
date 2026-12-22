// Receives a crash from the chat page's error screen. Signed-in callers only, enforced by proxy.ts.

import { reportError } from "@/lib/errors/report";

export async function POST(request: Request) {
  const { message } = (await request.json().catch(() => ({}))) as { message?: unknown };
  if (typeof message !== "string" || !message.trim()) return new Response(null, { status: 400 });
  await reportError("browser", message);
  return new Response(null, { status: 204 });
}
