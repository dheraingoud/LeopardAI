"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { floating, mono } from "./surfaces";

// Keyboard shortcuts reference — "?" (or Cmd/Ctrl+.) opens it. Rows mirror the
// live bindings: chat-shell (find/copy), command-palette-host (palette),
// composer (submit/stop/dictate), message edit (save/cancel).
const ROWS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: "⌘/Ctrl K", action: "Command palette" },
  { keys: "⌘/Ctrl F", action: "Find in conversation" },
  { keys: "⌘/Ctrl ⇧ C", action: "Copy last response" },
  { keys: "⌘/Ctrl ↵", action: "Send message" },
  { keys: "↑ / ↓", action: "Recall sent messages (at composer edge)" },
  { keys: "Esc", action: "Stop generating / close" },
  { keys: "⌘ .", action: "This panel" },
];

export function ShortcutsOverlay() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key === ".") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      // "?" when not typing in a field (Shift+/ on US layouts; some layouts
      // produce "?" without shift — accept either).
      if (e.key === "?" && !meta) {
        const el = document.activeElement;
        const typing =
          el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          (el instanceof HTMLElement && el.isContentEditable);
        if (!typing) {
          e.preventDefault();
          setOpen((v) => !v);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        aria-label="Keyboard shortcuts"
        showCloseButton={false}
        className={cn(
          floating,
          "flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-sm flex-col gap-0 overflow-hidden rounded-2xl p-0 ring-0 sm:max-w-sm",
          "shadow-panel",
        )}
      >
        <div className="flex h-12 items-center justify-between border-b px-4 border-hairline">
          <DialogTitle className="text-[13px] font-medium text-foreground">
            Keyboard shortcuts
          </DialogTitle>
          <DialogClose
            aria-label="Close shortcuts"
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring/40"
              />
            }
          >
            <X className="h-3.5 w-3.5" />
          </DialogClose>
        </div>
        <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto p-2.5">
          {ROWS.map((r) => (
            <div
              key={r.keys}
              className="flex items-center justify-between rounded-lg px-2.5 py-2"
            >
              <span className="text-[13px] text-soft">
                {r.action}
              </span>
              <Kbd
                className={cn(
                  mono,
                  "h-auto rounded-md border px-1.5 py-0.5 text-[11px] border-border bg-wash text-foreground",
                )}
              >
                {r.keys}
              </Kbd>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
