"use client";

import { AlertTriangleIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Textarea } from "@/components/ui/textarea";
import { field, inkButton, mono, paper } from "./surfaces";

// Inline editor that REPLACES a user bubble while editing (message.tsx mounts
// it only in edit mode). Textarea + Cancel/Save; `discardedReplies` warns how
// many later replies the resend discards. Cmd/Ctrl+Enter saves, Esc cancels.
export function EditMessage({
  value,
  originalValue,
  discardedReplies,
  onValueChange,
  onSave,
  onCancel,
  className,
  models,
  currentModelId,
  onModelChange,
}: {
  value: string;
  /** Original text — enables the "unsaved changes" indicator when the draft
   *  diverges (undefined = treat as always-clean, no indicator). */
  originalValue?: string;
  discardedReplies: number;
  onValueChange?: (value: string) => void;
  onSave?: () => void;
  onCancel?: () => void;
  className?: string;
  /** Slim model picker (operator 2026-09-02): resend on a different model. */
  models?: Array<{ id: string; label: string }>;
  currentModelId?: string;
  onModelChange?: (id: string) => void;
}) {
  return (
    <div
      data-slot="edit-message"
      className={cn(
        paper,
        "flex w-full flex-col gap-3 rounded-[20px] p-3.5",
        className,
      )}
    >
      <Textarea
        autoFocus
        value={value}
        onChange={(event) => onValueChange?.(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            onSave?.();
          } else if (event.key === "Escape") {
            onCancel?.();
          }
        }}
        rows={Math.min(10, Math.max(2, value.split("\n").length))}
        aria-label="Edit your message"
        className={cn(
          field,
          "resize-none rounded-xl px-3 py-2.5 text-[13.5px] leading-relaxed outline-none dark:text-[#e5e5e5] light:text-[#262626] focus-visible:ring-1 focus-visible:ring-[#ffb400]/40",
        )}
      />

      {discardedReplies > 0 && (
        <div className="flex items-center gap-2 dark:text-[#ffb400] light:text-[#d49600]">
          <AlertTriangleIcon className="size-3.5 shrink-0" />
          <span className={cn(mono, "tabular-nums")}>
            resending discards {discardedReplies}{" "}
            {discardedReplies === 1 ? "reply" : "replies"}
          </span>
        </div>
      )}

      {/* Keyboard legend (audit 2026-10-10): the shortcuts existed but were
          invisible — no discoverability without reading source. "unsaved
          changes" fires only after the draft actually diverges. */}
      <div className="flex items-center justify-between gap-2 px-1 -mt-1">
        <span className={cn(mono, "text-foreground/35 flex items-center gap-1.5 text-[10px]")}>
          <Kbd>⌘/Ctrl↵</Kbd> save
          <Kbd>Esc</Kbd> cancel
        </span>
        {originalValue !== undefined && value !== originalValue && (
          <span className={cn(mono, "dark:text-[#ffb400]/80 light:text-[#d49600]/90 text-[10px]")}>
            unsaved changes
          </span>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        {models && models.length > 1 && (
          <select
            aria-label="Model for the resent message"
            value={currentModelId}
            onChange={(event) => onModelChange?.(event.target.value)}
            className={cn(
              mono,
              "mr-auto h-8 cursor-pointer rounded-full border border-foreground/[0.08] bg-transparent px-2.5 text-[11px] dark:text-[#a3a3a3] light:text-[#525252] outline-none transition-colors hover:border-foreground/20 focus-visible:border-[#ffb400]/50 [&>option]:bg-background",
            )}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="h-8 rounded-full px-3.5 text-xs font-medium dark:text-[#a3a3a3] light:text-[#525252] transition-[background-color,color,scale] duration-150 hover:dark:bg-white/[0.06] hover:light:bg-black/[0.04] hover:dark:text-white hover:light:text-black active:scale-[0.96]"
        >
          Cancel
        </Button>
        <Button
          type="button"
          onClick={onSave}
          className={cn(
            inkButton,
            "flex h-8 items-center rounded-full px-3.5 text-xs font-medium",
          )}
        >
          Put in composer
        </Button>
      </div>
    </div>
  );
}
