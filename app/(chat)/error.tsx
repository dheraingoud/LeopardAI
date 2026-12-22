"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/**
 * Last-resort route boundary for the chat surface (audit 2026-10-09: nothing
 * caught a render-level crash — one bad component blanked the app). Keeps the
 * chrome minimal and offers a recovery instead of a white page. Raw error
 * text is logged, never rendered.
 */
export default function ChatError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[chat-route]", error?.message, error?.digest);
    void fetch("/api/client-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: error?.message ?? "unknown" }),
    }).catch(() => {});
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-lg font-medium">Something broke while rendering this chat.</p>
      <p className="max-w-md text-sm text-soft">
        Your conversations are safe — this is a display error, not lost data.
        Try reloading the view.
      </p>
      <div className="flex gap-3">
        <Button
          type="button"
          onClick={reset}
          className="h-auto rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Try again
        </Button>
        <a
          href="/chat"
          className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-fill"
        >
          New chat
        </a>
      </div>
    </div>
  );
}
