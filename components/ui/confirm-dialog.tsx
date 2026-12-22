"use client";

/**
 * ConfirmDialog — modal gate for destructive actions (delete chat, wipe all,
 * revoke key…). The action fires ONLY from the confirm button; backdrop click
 * and Esc both cancel. DESIGN.md: ink/amber palette, radius-md card, stacked
 * elevation, mono technical labels, sans body, weight ceiling 600.
 */
import { useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** Body copy — spell out exactly what is destroyed and that it is permanent. */
  description: string;
  /** Confirm button label, e.g. "Delete chat". */
  confirmLabel?: string;
  cancelLabel?: string;
  /** Called once, only when the user explicitly confirms. May be async. */
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const confirmRef = useRef<HTMLButtonElement>(null);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setBusy(false);
  }

  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <DialogContent
        // Initial focus lands on confirm so Enter works immediately, but nothing
        // fires without an explicit activation.
        initialFocus={confirmRef}
        className={cn(
          "w-full max-w-[400px] gap-0 rounded-xl p-5 elev-5 ring-0 sm:max-w-[400px] [&>[data-slot=dialog-close]]:top-3 [&>[data-slot=dialog-close]]:right-3",
          "border border-border bg-popover text-foreground",
        )}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10">
            <TriangleAlert className="h-4 w-4 text-danger" />
          </span>
          <div className="min-w-0">
            <DialogTitle className="text-[15px] font-semibold leading-5">{title}</DialogTitle>
            <DialogDescription className="mt-1 text-[13px] leading-5 text-soft">
              {description}
            </DialogDescription>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="ghost"
            onClick={onCancel}
            className={cn(
              "h-8 rounded-lg px-3.5 text-[12px] font-medium transition-colors",
              "bg-fill text-foreground hover:bg-fill-strong",
              "bg-fill text-foreground hover:bg-fill",
            )}
          >
            {cancelLabel}
          </Button>
          <Button
            ref={confirmRef}
            variant="destructive"
            onClick={run}
            disabled={busy}
            className={cn(
              "h-8 rounded-lg px-3.5 text-[12px] font-semibold transition-colors",
              "bg-destructive text-destructive-foreground hover:bg-destructive/90",
            )}
          >
            {busy ? "Working…" : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
