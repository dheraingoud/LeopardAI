"use client";

import { AlertCircleIcon, RotateCwIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ghostButton, mono, paper } from "./surfaces";

export function ToolError({
  name,
  target,
  message,
  onRetry,
  onSkip,
}: {
  name: string;
  target: string;
  message: string;
  onRetry: () => void;
  onSkip: () => void;
}) {
  return (
    <div role="alert" className={cn(paper, "my-2 flex items-start gap-2.5 rounded-xl py-2.5 pr-2 pl-3.5")}>
      <AlertCircleIcon className="mt-1 size-3.5 shrink-0 text-danger" />
      <div className="min-w-0 flex-1 py-0.5">
        <p className="flex items-baseline gap-2">
          <span className="shrink-0 text-[13px] text-foreground">{name}</span>
          <span className={cn(mono, "truncate text-muted-foreground")}>{target}</span>
        </p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-danger wrap-anywhere">{message}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onRetry}
        className="shrink-0 gap-1.5 rounded-full text-xs text-soft hover:bg-fill hover:text-foreground"
      >
        <RotateCwIcon className="size-3" />
        Retry
      </Button>
      <button type="button" aria-label="Dismiss" onClick={onSkip} className={cn(ghostButton, "size-7 shrink-0")}>
        <XIcon className="size-3.5" />
      </button>
    </div>
  );
}
