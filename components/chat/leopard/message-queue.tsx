// Leopard fork of the elements kit message-queue: hold messages typed while a
// run is streaming, flush them when it finishes.
"use client";

import type { ComponentProps } from "react";
import { useCallback, useRef, useState } from "react";
import { ForwardIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { field, ghostButton, mono, paper } from "./surfaces";

export interface QueuedMessage {
  id: string;
  text: string;
}

// enqueue appends (returns the id); drain empties and returns what was held,
// in FIFO order, ready to send.
export function useMessageQueue() {
  const nextId = useRef(0);
  const listRef = useRef<QueuedMessage[]>([]);
  const [queued, setQueued] = useState<readonly QueuedMessage[]>([]);

  const enqueue = useCallback((text: string) => {
    const message: QueuedMessage = { id: `mq-${++nextId.current}`, text };
    listRef.current = [...listRef.current, message];
    setQueued(listRef.current);
    return message.id;
  }, []);

  const drain = useCallback(() => {
    const drained = listRef.current;
    listRef.current = [];
    setQueued([]);
    return drained;
  }, []);

  // Remove one held message (audit 2026-10-08: queued chips had no cancel —
  // on a failed turn the queue was a dead-end the user couldn't edit).
  const remove = useCallback((id: string) => {
    listRef.current = listRef.current.filter((m) => m.id !== id);
    setQueued(listRef.current);
  }, []);

  return { queued, enqueue, drain, remove };
}

export function MessageQueue({
  running,
  queued,
  onCancel,
  onSteer,
  className,
  ...props
}: Omit<
  ComponentProps<"div">,
  "children" | "running" | "queued" | "onCancel" | "onSteer"
> & {
  running: string;
  queued: readonly QueuedMessage[];
  onCancel?: (id: string) => void;
  /** Steer: stop the current run and
   *  send this held message immediately. */
  onSteer?: (id: string) => void;
}) {
  return (
    <div
      data-slot="message-queue"
      className={cn("flex w-full max-w-sm flex-col gap-2", className)}
      {...props}
    >
      <div className={cn(paper, "flex items-center gap-2.5 rounded-2xl p-3")}>
        <span className="relative flex size-2 shrink-0">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#ffb400]/60 motion-reduce:hidden" />
          <span className="relative inline-flex size-2 rounded-full dark:bg-[#ffb400] light:bg-[#d49600]" />
        </span>
        <span className="text-foreground/90 min-w-0 flex-1 truncate text-[13.5px]">
          {running}
        </span>
        <span className={cn(mono, "text-foreground/35 shrink-0")}>running</span>
      </div>

      {queued.length > 0 && (
        <div className="flex items-baseline justify-between px-1">
          <span className={cn(mono, "text-foreground/35")}>
            {queued.length} queued
          </span>
          <span className={cn(mono, "text-foreground/35")}>
            sends when this finishes
          </span>
        </div>
      )}

      <ul className="flex flex-col gap-1.5">
        {queued.map((message, index) => (
          <li
            key={message.id}
            className={cn(
              field,
              "fade-in slide-in-from-bottom-1 animate-in fill-mode-both flex items-center gap-2.5 rounded-2xl py-2 pr-2 pl-3 duration-300",
            )}
          >
            <span
              className={cn(mono, "text-foreground/30 w-3 shrink-0 tabular-nums")}
            >
              {index + 1}
            </span>
            <span className="text-foreground/60 min-w-0 flex-1 truncate text-[13.5px]">
              {message.text}
            </span>
            {onSteer && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Stop the current reply and send "${message.text}" now`}
                title="Run now"
                onClick={() => onSteer(message.id)}
                className={cn(
                  ghostButton,
                  "size-6 shrink-0",
                  "dark:text-[#ffb400]/80 light:text-[#d49600]/90 hover:dark:text-[#ffb400] hover:light:text-[#d49600]",
                )}
              >
                <ForwardIcon className="size-3.5" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove "${message.text}" from the queue`}
              onClick={() => onCancel?.(message.id)}
              className={cn(ghostButton, "size-6 shrink-0")}
            >
              <XIcon className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
