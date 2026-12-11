"use client";

import type { ComponentProps } from "react";
import { AlertCircleIcon, RotateCwIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { field, mono, paper } from "./surfaces";

export function ToolError({
  name,
  target,
  message,
  attempt,
  maxAttempts,
  retrying,
  onRetry,
  onSkip,
  className,
  ...props
}: Omit<
  ComponentProps<"div">,
  | "children"
  | "name"
  | "target"
  | "message"
  | "attempt"
  | "maxAttempts"
  | "retrying"
  | "onRetry"
  | "onSkip"
> & {
  name: string;
  target: string;
  message: string;
  attempt: number;
  maxAttempts: number;
  retrying: boolean;
  onRetry?: () => void;
  onSkip?: () => void;
}) {
  return (
    <Alert
      className={cn(
        paper,
        "max-w-sm gap-y-3 rounded-2xl p-3.5 has-[>svg]:gap-x-2.5",
        className,
      )}
      {...props}
    >
      <AlertCircleIcon className="size-3.5 text-red-500" />
      <AlertTitle className="flex min-w-0 items-center gap-2.5 font-normal">
        <span className={cn(mono, "text-foreground/55 shrink-0")}>{name}</span>
        <span className="text-foreground/80 min-w-0 flex-1 truncate text-[13px]">{target}</span>
        <span className={cn(mono, "text-foreground/30 shrink-0 tabular-nums")}>{`${attempt}/${maxAttempts}`}</span>
      </AlertTitle>
      <AlertDescription
        className={cn(
          field,
          "col-span-2 col-start-1 rounded-xl px-3 py-2 font-mono text-[11px] leading-relaxed text-red-700 dark:text-red-300",
        )}
      >
        {message}
      </AlertDescription>
      <div className="col-span-2 flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onSkip}
          disabled={!onSkip}
          className="text-foreground/45 hover:bg-foreground/[0.06] dark:hover:bg-foreground/[0.06] hover:text-foreground/90 rounded-full text-xs disabled:opacity-30"
        >
          Skip
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRetry}
          disabled={retrying}
          className="text-foreground/70 hover:bg-foreground/[0.06] dark:hover:bg-foreground/[0.06] hover:text-foreground/95 gap-1.5 rounded-full text-xs disabled:opacity-100"
        >
          {retrying ? (
            <Spinner role="presentation" aria-hidden className="size-3 motion-reduce:animate-none" />
          ) : (
            <RotateCwIcon className="size-3" />
          )}
          {retrying ? "Retrying" : "Retry"}
        </Button>
      </div>
    </Alert>
  );
}
