"use client";

import { RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { floating, ghostButton, mono } from "./surfaces";

const item =
  "items-baseline gap-2 rounded-xl px-2.5 py-1.5 focus:dark:bg-white/[0.05] focus:light:bg-black/[0.04]";

export interface RegenerateOption {
  id: string;
  label: string;
  detail: string;
}

// The assistant Regenerate affordance as a dropdown: "Retry" re-runs the same
// model; below the hairline, "Retry with…" lists every registry text model.
// Picking the current id === Retry.
export function RegenerateMenu({
  options,
  open,
  currentId,
  onOpenChange,
  onRetry,
  onPick,
  className,
}: {
  options: readonly RegenerateOption[];
  open: boolean;
  currentId: string;
  onOpenChange?: (open: boolean) => void;
  onRetry?: () => void;
  onPick?: (id: string) => void;
  className?: string;
}) {
  return (
    <DropdownMenu open={open} onOpenChange={(next) => onOpenChange?.(next)}>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Regenerate response"
            title="Regenerate"
            className={cn(
              ghostButton,
              "size-7",
              open && "dark:bg-white/[0.06] light:bg-black/[0.05] dark:text-white light:text-black",
              className,
            )}
          />
        }
      >
        <RefreshCwIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        aria-label="Regenerate options"
        className={cn(floating, "w-60 gap-0.5 rounded-2xl p-1.5")}
      >
        <DropdownMenuItem
          onClick={() => {
            onOpenChange?.(false);
            onRetry?.();
          }}
          className={item}
        >
          <span className="min-w-0 flex-1 truncate text-[13px] dark:text-[#e5e5e5] light:text-[#262626]">
            Retry
          </span>
          <span className={cn(mono, "shrink-0 dark:text-[#ffb400] light:text-[#d49600]")}>
            same model
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="mx-2 my-1 dark:bg-white/[0.07] light:bg-black/[0.07]" />
        {options.map((option) => (
          <DropdownMenuItem key={option.id} onClick={() => onPick?.(option.id)} className={item}>
            <span className="min-w-0 flex-1 truncate text-[13px] dark:text-[#cfcfcf] light:text-[#404040]">
              {option.label}
            </span>
            <span
              className={cn(
                mono,
                "shrink-0",
                option.id === currentId
                  ? "dark:text-[#ffb400] light:text-[#d49600]"
                  : "dark:text-[#505050] light:text-[#8a8a8a]",
              )}
            >
              {option.id === currentId ? "current" : option.detail}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
