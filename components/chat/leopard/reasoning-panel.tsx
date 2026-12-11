"use client";
// Reasoning panel on the shadcn Trace parts: live "Thinking" counter while streaming, "Thought for N" at rest.

import { memo, useEffect, useRef, useState } from "react";
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { cn } from "@/lib/utils";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { mono } from "./surfaces";

export interface LeopardReasoningPanelProps {
  content: string;
  streaming: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  elapsedMs?: number;
  effortBadge?: string;
  className?: string;
}

function restingLabel(elapsedMs?: number) {
  if (elapsedMs === undefined) return "Thought";
  const secs = Math.max(0.1, elapsedMs / 1000);
  if (secs >= 60) {
    const mins = Math.floor(secs / 60);
    const rest = Math.round(secs % 60);
    return `Thought for ${mins} min${mins === 1 ? "" : "s"} ${rest} sec${rest === 1 ? "" : "s"}`;
  }
  const label = secs < 10 ? secs.toFixed(1).replace(/\.0$/, "") : String(Math.round(secs));
  return `Thought for ${label} second${label === "1" ? "" : "s"}`;
}

function liveLabel(seconds: number) {
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}

export const ReasoningPanel = memo(function ReasoningPanel({
  content,
  streaming,
  open,
  onOpenChange,
  elapsedMs,
  effortBadge,
  className,
}: LeopardReasoningPanelProps) {
  const startRef = useRef<number | null>(null);
  const [liveSeconds, setLiveSeconds] = useState(0);
  useEffect(() => {
    if (!streaming) {
      startRef.current = null;
      return;
    }
    if (startRef.current === null) startRef.current = performance.now();
    const start = startRef.current;
    const tick = () =>
      setLiveSeconds(Math.max(0, Math.round((performance.now() - start) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [streaming]);

  const contentRef = useRef<HTMLDivElement>(null);
  const lockScroll = useScrollLock(contentRef, 220);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!streaming || !open) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [content, streaming, open]);
  const handleOpenChange = (next: boolean) => {
    lockScroll();
    onOpenChange(next);
  };

  return (
    <TraceCollapsible
      open={open}
      onOpenChange={handleOpenChange}
      className={cn("my-3 w-full max-w-sm", className)}
    >
      <TraceCollapsibleTrigger>
        <TraceLine status={streaming ? "running" : undefined} className="text-[13px]">
          <TraceTitle>{streaming ? "Thinking" : restingLabel(elapsedMs)}</TraceTitle>
          {streaming && (
            <TraceDescription className={mono}>{liveLabel(liveSeconds)}</TraceDescription>
          )}
          {!streaming && effortBadge && (
            <TraceDescription
              className={cn(mono, "rounded-md bg-foreground/[0.06] px-1.5 py-0.5 uppercase")}
            >
              {effortBadge}
            </TraceDescription>
          )}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent ref={contentRef} className="text-[13px]">
        <div ref={scrollRef} className="max-h-64 overflow-y-auto whitespace-pre-wrap">
          {content || (streaming ? "Thinking…" : "No reasoning captured.")}
        </div>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
});
