"use client";

import type { ComponentProps } from "react";
import { ChevronDownIcon, ChevronUpIcon, SearchIcon } from "lucide-react";
import {
  InputGroup,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { field, floating, ghostButton, mono } from "./surfaces";

export interface SearchHit {
  id: string;
  before: string;
  match: string;
  after: string;
  position: number;
}

export function ConversationSearch({
  query,
  hits,
  activeIndex,
  onQueryChange,
  onStep,
  className,
  ...props
}: Omit<
  ComponentProps<"div">,
  "children" | "query" | "hits" | "activeIndex" | "onQueryChange" | "onStep"
> & {
  query: string;
  hits: readonly SearchHit[];
  activeIndex: number;
  onQueryChange?: (query: string) => void;
  onStep?: (delta: number) => void;
}) {
  const index =
    hits.length === 0
      ? -1
      : Math.min(Math.max(activeIndex, 0), hits.length - 1);
  const active = index === -1 ? undefined : hits[index];

  return (
    <div
      data-slot="conversation-search"
      className={cn("flex w-full max-w-sm gap-2", className)}

      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <InputGroup
          className={cn(
            floating,
            "h-auto gap-2 rounded-full border-0 py-1.5 pr-1.5 pl-3",
          )}
        >
          <SearchIcon className="text-muted-foreground size-3.5 shrink-0" />
          <InputGroupInput
            value={query}
            onChange={(event) => onQueryChange?.(event.target.value)}
            placeholder="Find in conversation"
            aria-label="Find in conversation"
            className="text-foreground placeholder:text-muted-foreground h-auto px-0 py-0 text-[13px] md:text-[13px]"
          />
          <InputGroupText
            className={cn(mono, "text-muted-foreground shrink-0 tabular-nums")}
          >
            {hits.length === 0 ? "0" : `${index + 1}/${hits.length}`}
          </InputGroupText>
          <InputGroupButton
            size="icon-xs"
            aria-label="Previous match"
            onClick={() => onStep?.(-1)}
            className={cn(ghostButton, "size-6 shrink-0")}
          >
            <ChevronUpIcon className="size-3.5" />
          </InputGroupButton>
          <InputGroupButton
            size="icon-xs"
            aria-label="Next match"
            onClick={() => onStep?.(1)}
            className={cn(ghostButton, "size-6 shrink-0")}
          >
            <ChevronDownIcon className="size-3.5" />
          </InputGroupButton>
        </InputGroup>

        {active && (
          <div
            className={cn(
              field,
              "fade-in animate-in rounded-xl px-3 py-2 text-xs leading-relaxed duration-200",
            )}
          >
            <span className="text-muted-foreground">{active.before}</span>
            <span className="text-foreground rounded bg-warning/40 px-0.5">
              {active.match}
            </span>
            <span className="text-muted-foreground">{active.after}</span>
          </div>
        )}
      </div>

      <div className="bg-wash relative w-1.5 shrink-0 rounded-full">
        {hits.map((hit, i) => (
          <span
            key={hit.id}
            aria-hidden
            className={cn(
              "absolute inset-x-0 h-1 rounded-full transition-colors duration-200",
              i === index ? "bg-warning" : "bg-warning/40",
            )}
            style={{ top: `${hit.position}%` }}
          />
        ))}
      </div>
    </div>
  );
}
