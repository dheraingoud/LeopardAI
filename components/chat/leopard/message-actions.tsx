"use client";

import type { ComponentProps, ReactNode } from "react";
import {
  CheckIcon,
  CopyIcon,
  EllipsisIcon,
  RefreshCwIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ghostButton, iconSwap, iconSwapIn, iconSwapOut } from "./surfaces";

export type Reaction = "up" | "down" | null;

export interface MessageActionsProps extends Omit<
  ComponentProps<"div">,
  "children"
> {
  copied: boolean;
  reaction: Reaction;
  regenerating: boolean;
  onCopy: () => void;
  onReactionChange: (reaction: Reaction) => void;
  onRegenerate: () => void;
  /** When provided, replaces the default regen button (e.g. RegenerateMenu). */
  regenerateMenu?: ReactNode;
  /** When provided, replaces the default ellipsis button with a custom menu
   * (e.g. a DropdownMenu whose trigger is the ellipsis) — mirrors
   * regenerateMenu. */
  moreMenu?: ReactNode;
  /** Optional — the ellipsis button renders only when provided. */
  onMore?: () => void;
}

export function MessageActions({
  copied,
  reaction,
  regenerating,
  onCopy,
  onReactionChange,
  onRegenerate,
  regenerateMenu,
  moreMenu,
  onMore,
  className,
  ...props
}: MessageActionsProps) {
  const buttonClassName = cn(ghostButton, "size-7");

  return (
    <div
      data-slot="message-actions"
      className={cn("flex items-center gap-1", className)}

      {...props}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={copied ? "Copied response" : "Copy response"}
        onClick={onCopy}
        className={cn(
          buttonClassName,
          "grid place-items-center",
          copied && "text-emerald-500",
        )}
      >
        <CopyIcon
          className={cn(
            iconSwap,
            "size-3.5",
            copied ? iconSwapOut : iconSwapIn,
          )}
        />
        <CheckIcon
          className={cn(
            iconSwap,
            "size-3.5",
            copied ? iconSwapIn : iconSwapOut,
          )}
        />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Mark response helpful"
        aria-pressed={reaction === "up"}
        onClick={() => onReactionChange(reaction === "up" ? null : "up")}
        className={cn(
          buttonClassName,
          reaction === "up" &&
            "dark:bg-[#ffb400]/[0.12] light:bg-[#ffb400]/[0.16] dark:text-[#ffb400] light:text-[#d49600]",
        )}
      >
        <ThumbsUpIcon className="size-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Mark response unhelpful"
        aria-pressed={reaction === "down"}
        onClick={() => onReactionChange(reaction === "down" ? null : "down")}
        className={cn(
          buttonClassName,
          reaction === "down" &&
            "dark:bg-[#ffb400]/[0.12] light:bg-[#ffb400]/[0.16] dark:text-[#ffb400] light:text-[#d49600]",
        )}
      >
        <ThumbsDownIcon className="size-3.5" />
      </Button>
      {regenerateMenu ?? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Regenerate response"
          onClick={onRegenerate}
          className={buttonClassName}
        >
          <RefreshCwIcon
            className={cn(
              "size-3.5",
              regenerating && "animate-spin motion-reduce:animate-none",
            )}
          />
        </Button>
      )}
      {moreMenu ??
        (onMore && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="More response actions"
            onClick={onMore}
            className={buttonClassName}
          >
            <EllipsisIcon className="size-3.5" />
          </Button>
        ))}
    </div>
  );
}
