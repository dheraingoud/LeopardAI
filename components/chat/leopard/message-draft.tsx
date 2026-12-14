// Message draft widget: an email or message the model wrote for the user to copy; it never sends anything.
"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { cn } from "@/lib/utils";
import type { WidgetSpec } from "@/lib/ai/widget-schema";
import { ghostButton, mono, paper } from "./surfaces";

export function MessageDraft({ channel, to, subject, body }: Extract<WidgetSpec, { _type: "draft" }>) {
  const { isCopied, copy } = useCopyToClipboard();
  const text = subject ? `Subject: ${subject}\n\n${body}` : body;
  return (
    <div data-slot="message-draft" className={cn(paper, "my-2 overflow-hidden rounded-xl")}>
      <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-2 dark:border-white/[0.06]">
        <span className={cn(mono, "text-muted-foreground")}>{channel === "email" ? "Email draft" : "Message draft"}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Copy draft"
          onClick={() => copy(text)}
          className={cn(ghostButton, "size-7")}
        >
          {isCopied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
        </Button>
      </div>
      {to || subject ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-b border-black/[0.06] px-4 py-2 text-xs dark:border-white/[0.06]">
          {to ? (
            <>
              <dt className="text-muted-foreground">To</dt>
              <dd className="text-foreground min-w-0 truncate">{to}</dd>
            </>
          ) : null}
          {subject ? (
            <>
              <dt className="text-muted-foreground">Subject</dt>
              <dd className="text-foreground min-w-0 truncate">{subject}</dd>
            </>
          ) : null}
        </dl>
      ) : null}
      <p className="text-foreground px-4 py-3 text-sm leading-6 whitespace-pre-wrap">{body}</p>
    </div>
  );
}
