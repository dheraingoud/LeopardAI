"use client";

import { CheckIcon, ThumbsDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { field, inkButton, mono, paper } from "./surfaces";

export function FeedbackDialog({
  reasons,
  selected,
  note,
  sent,
  onToggleReason,
  onNoteChange,
  onSubmit,
  onCancel,
  className,
}: {
  reasons: readonly string[];
  selected: readonly string[];
  note: string;
  sent: boolean;
  onToggleReason?: (reason: string) => void;
  onNoteChange?: (note: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  className?: string;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel?.()}>
      <DialogContent
        data-slot="feedback-dialog"
        aria-label="Response feedback"
        showCloseButton={false}
        className={cn(
          paper,
          "flex w-full max-w-sm rounded-[20px] p-4 text-foreground ring-0",
          sent ? "items-center gap-2.5 text-[13.5px]" : "flex-col gap-3",
          className,
        )}
      >
      {/*
        Mounted whether or not the feedback has been sent, because a live region
        only announces a change that happens after it is already in the tree; a
        region created together with its text is the case AT is free to miss.
      */}
      <div
        role="status"
        className={
          sent
            ? "fade-in animate-in flex items-center gap-2.5 duration-300"
            : "sr-only"
        }
      >
        {sent && (
          <>
            <CheckIcon className="size-4 shrink-0 text-emerald-500" />
            Thanks. That helps us tune the model.
          </>
        )}
      </div>

      {sent ? null : (
        <>
          <div className="flex items-center gap-2.5">
            <span className="bg-foreground/[0.05] text-foreground/45 flex size-7 shrink-0 items-center justify-center rounded-lg">
              <ThumbsDownIcon className="size-3.5" />
            </span>
            <DialogTitle className="text-[13.5px] leading-normal font-medium">
              What went wrong?
            </DialogTitle>
            <span className={cn(mono, "text-foreground/30 ms-auto")}>
              optional
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {reasons.map((reason) => {
              const active = selected.includes(reason);
              return (
                <Button
                  key={reason}
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-pressed={active}
                  onClick={() => onToggleReason?.(reason)}
                  className={cn(
                    "h-auto rounded-full px-2.5 py-1 text-xs font-normal transition-[background-color,color,scale] duration-150 active:scale-[0.96]",
                    active
                      ? "bg-foreground text-background"
                      : cn(
                          field,
                          "text-foreground/55 hover:text-foreground/90",
                        ),
                  )}
                >
                  {reason}
                </Button>
              );
            })}
          </div>

          <Textarea
            value={note}
            onChange={(event) => onNoteChange?.(event.target.value)}
            rows={2}
            placeholder="Anything else?"
            aria-label="Anything else?"
            className={cn(
              field,
              "text-foreground/80 placeholder:text-foreground/30 focus-visible:ring-foreground/20 resize-none rounded-xl px-3 py-2 text-xs outline-none focus-visible:ring-1",
            )}
          />

          <div className="flex items-center justify-end gap-2">
            {onCancel && (
              <Button
                type="button"
                variant="ghost"
                onClick={onCancel}
                className="text-foreground/55 hover:bg-foreground/[0.06] dark:hover:bg-foreground/[0.06] hover:text-foreground/90 h-8 rounded-full px-3.5 text-xs font-medium transition-[background-color,color,scale] duration-150 active:scale-[0.96]"
              >
                Cancel
              </Button>
            )}
            <Button
              type="button"
              onClick={onSubmit}
              className={cn(
                inkButton,
                "flex h-8 items-center justify-center rounded-full px-3.5 text-xs font-medium",
              )}
            >
              Send feedback
            </Button>
          </div>
        </>
      )}
      </DialogContent>
    </Dialog>
  );
}
