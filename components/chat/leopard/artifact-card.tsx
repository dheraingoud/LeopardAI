"use client";
// Artifact card on the shadcn Item: a compact document row that opens the side panel.

import type { ComponentProps } from "react";
import { ArrowUpRightIcon, FileTextIcon } from "lucide-react";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { cn } from "@/lib/utils";
import { mono, paper } from "./surfaces";

export function ArtifactCard({
  title,
  meta,
  generating = false,
  words = 0,
  className,
  ...props
}: Omit<
  ComponentProps<"div">,
  "children" | "title" | "meta" | "generating" | "words"
> & {
  title: string;
  meta: string;
  generating?: boolean;
  words?: number;
}) {
  return (
    <Item
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          (e.currentTarget as HTMLDivElement).click();
        }
      }}
      className={cn(
        paper,
        "group w-full max-w-xs cursor-pointer flex-nowrap gap-3 rounded-[20px] p-3.5 transition-transform duration-150 hover:-translate-y-px active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-[#ffb400]/60",
        className,
      )}
      {...props}
    >
      <ItemMedia className="bg-foreground/[0.05] text-foreground/45 size-9 rounded-xl">
        <FileTextIcon
          className={cn("size-4", generating && "animate-pulse motion-reduce:animate-none")}
        />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="block w-full truncate text-[13.5px]">{title}</ItemTitle>
        {generating ? (
          <ItemDescription className={cn(mono, "text-foreground/40 flex items-center gap-1")}>
            <span className="shimmer motion-reduce:shimmer-none leading-none">Writing</span>
            {words > 0 && <span className="tabular-nums">{`· ${words} words`}</span>}
          </ItemDescription>
        ) : (
          <ItemDescription
            className={cn(
              mono,
              "fade-in blur-in-[2px] animate-in text-foreground/40 duration-300 motion-reduce:animate-none",
            )}
          >
            {meta}
          </ItemDescription>
        )}
      </ItemContent>
      <ItemActions>
        <ArrowUpRightIcon className="text-foreground/35 size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
      </ItemActions>
    </Item>
  );
}
