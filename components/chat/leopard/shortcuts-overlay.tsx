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
import { mono, paper } from "./surfaces";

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
          paper,
          "flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-sm flex-col gap-0 overflow-hidden rounded-2xl p-0 ring-0 sm:max-w-sm",
          "dark:shadow-[0_24px_80px_rgba(0,0,0,0.6)] light:shadow-[0_24px_80px_rgba(0,0,0,0.25)]",
        )}
      >
        <div className="flex h-12 items-center justify-between border-b px-4 dark:border-white/[0.07] light:border-black/[0.07]">
          <DialogTitle className="text-[13px] font-medium dark:text-[#e5e5e5] light:text-[#262626]">
            Keyboard shortcuts
          </DialogTitle>
          <DialogClose
            aria-label="Close shortcuts"
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="dark:text-[#737373] light:text-[#8a8a8a] dark:hover:text-white light:hover:text-black focus-visible:ring-1 focus-visible:ring-[#ffb400]/40"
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
              <span className="text-[12.5px] dark:text-[#a3a3a3] light:text-[#525252]">
                {r.action}
              </span>
              <Kbd
                className={cn(
                  mono,
                  "h-auto rounded-md border px-1.5 py-0.5 text-[10.5px] dark:border-white/[0.1] light:border-black/[0.1] dark:bg-white/[0.04] light:bg-black/[0.04] dark:text-[#d4d4d4] light:text-[#404040]",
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
