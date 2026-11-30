"use client";

import { CheckIcon, XIcon } from "lucide-react";
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { cn } from "@/lib/utils";
import { field, mono } from "./surfaces";
import { JSONTree } from "./json-tree";

export interface ToolCallProps {
  label: string;
  activeLabel: string;
  query: string;
  request: string;
  result: string;
  running: boolean;
  /** Settled duration, e.g. "1.8s" — mono chip beside the done check. */
  elapsed?: string;
  /** True = the tool round failed (red ✕ instead of emerald ✓). */
  failed?: boolean;
  /** Structured request payload — renders as an expandable JSON tree when
   *  present, falling back to the `request` string otherwise. */
  requestData?: unknown;
  /** Structured result payload — same treatment as requestData. */
  resultData?: unknown;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
}

export function ToolCall({
  label,
  activeLabel,
  query,
  request,
  result,
  running,
  elapsed,
  failed = false,
  requestData,
  resultData,
  open,
  onOpenChange,
  className,
}: ToolCallProps) {
  return (
    <TraceCollapsible
      data-slot="tool-call"
      open={open}
      onOpenChange={onOpenChange}
      className={cn("w-full max-w-sm", className)}
    >
      <TraceCollapsibleTrigger className="py-1 text-foreground/55 hover:text-foreground/90">
        <TraceLine status={running ? "running" : undefined} className="text-[13.5px] text-inherit">
          <TraceTitle className="shrink-0">{running ? activeLabel : label}</TraceTitle>
          {query ? (
            <span
              className={cn(
                mono,
                "bg-foreground/[0.06] text-foreground/70 max-w-[28ch] truncate rounded-md px-1.5 py-0.5",
              )}
            >
              {query}
            </span>
          ) : null}
          {elapsed !== undefined && !running && (
            <TraceDescription className={cn(mono, "text-foreground/30")}>{elapsed}</TraceDescription>
          )}
          {!running &&
            (failed ? (
              <XIcon aria-label="Failed" className="size-3.5 shrink-0 text-red-500" />
            ) : (
              <CheckIcon aria-label="Done" className="size-3.5 shrink-0 text-emerald-500" />
            ))}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <div className={cn(field, "overflow-hidden rounded-2xl text-xs")}>
          <div className="px-3.5 pt-2.5 pb-2">
            <p className={cn(mono, "text-foreground/35 mb-1")}>Request</p>
            {requestData !== undefined ? (
              <JSONTree value={requestData} compact />
            ) : (
              <p className="text-foreground/55 font-mono break-words">{request}</p>
            )}
          </div>
          <div className="bg-foreground/[0.06] mx-3.5 h-px" />
          <div className="px-3.5 pt-2 pb-2.5">
            <p className={cn(mono, "text-foreground/35 mb-1")}>Result</p>
            {resultData !== undefined ? (
              <JSONTree value={resultData} compact />
            ) : (
              <p className="text-foreground/90 break-words">{result}</p>
            )}
          </div>
        </div>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
