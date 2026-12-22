"use client";
// Approval card on the shadcn Item and Button: a focused alertdialog where Enter allows and Esc denies.

import type { ComponentProps } from "react";
import { ShieldAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { toolMeta } from "@/lib/tools/catalog";
import { cn } from "@/lib/utils";
import { isCompositionKey } from "@/lib/is-composition-key";
import { field, inkButton, paper } from "./surfaces";

function titleFor(toolName: string) {
  if (toolName === "webSearch") return "Search access";
  if (toolName === "webFetch") return "Web access request";
  if (toolName === "spawn_agents") return "Subagent run";
  return "Tool request";
}

export function ApprovalCard({
  toolName,
  preview,
  onAllow,
  onDeny,
  className,
  ...props
}: Omit<ComponentProps<"div">, "children"> & {
  toolName: string;
  preview?: string;
  onAllow?: () => void;
  onDeny?: () => void;
}) {
  return (
    <Item
      role="alertdialog"
      aria-label="Approval requested"
      tabIndex={-1}
      ref={(el: HTMLDivElement | null) => el?.focus()}
      onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onDeny?.();
        } else if (e.key === "Enter" && !isCompositionKey(e)) {
          const el = document.activeElement;
          const inField =
            el instanceof HTMLElement &&
            (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.isContentEditable);
          if (inField) return;
          if (el instanceof HTMLElement && el.tagName === "BUTTON") return;
          e.preventDefault();
          onAllow?.();
        }
      }}
      className={cn(
        paper,
        "gap-3.5 rounded-2xl p-4 focus-visible:ring-1 focus-visible:ring-[#ffb400]/40",
        className,
      )}
      {...props}
    >
      <ItemMedia className="size-9 rounded-xl bg-[#ffb400]/10 light:bg-[#d49600]/10">
        <ShieldAlertIcon className="size-4 dark:text-[#ffb400] light:text-[#d49600]" />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="text-[13.5px]">{titleFor(toolName)}</ItemTitle>
        <ItemDescription className="text-foreground/45 text-xs">
          <span className="font-medium dark:text-[#ffb400] light:text-[#8a6100]">{toolMeta(toolName).active}</span>
          {" "}needs your OK. The reply waits until you decide.
        </ItemDescription>
      </ItemContent>
      {preview ? (
        <div
          className={cn(
            field,
            "text-foreground/70 basis-full rounded-xl px-3.5 py-2.5 font-mono text-xs break-all whitespace-pre-wrap max-h-40 overflow-y-auto",
          )}
        >
          {preview}
        </div>
      ) : null}
      <ItemFooter className="justify-end">
        <Button
          variant="ghost"
          onClick={onDeny}
          className="h-8 rounded-full px-3.5 text-xs text-red-400 hover:bg-red-500/10 dark:hover:bg-red-500/10 hover:text-red-400 light:text-red-600"
        >
          Deny
        </Button>
        <Button onClick={onAllow} className={cn(inkButton, "h-8 rounded-full px-3.5 text-xs font-semibold")}>
          Allow
        </Button>
      </ItemFooter>
    </Item>
  );
}
