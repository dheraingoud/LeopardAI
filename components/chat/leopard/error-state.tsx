"use client";
// Error card on the shadcn Alert with a Retry button, and a Spinner status line while retrying.

import type { ComponentProps } from "react";
import { CircleAlertIcon, RefreshCwIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export interface ErrorStateProps extends Omit<
  ComponentProps<"div">,
  "children" | "role"
> {
  title: string;
  detail: string;
  retrying: boolean;
  onRetry: () => void;
}

export function ErrorState({
  title,
  detail,
  retrying,
  onRetry,
  className,
  ...props
}: ErrorStateProps) {
  if (retrying) {
    return (
      <div
        data-slot="error-state"
        key="retrying"
        role="status"
        className={cn(
          "fade-in animate-in flex w-full max-w-sm items-center gap-2.5 text-sm text-muted-foreground duration-300 motion-reduce:animate-none",
          className,
        )}
        {...props}
      >
        <Spinner role="presentation" aria-hidden className="size-3.5 motion-reduce:animate-none" />
        <span className="shimmer motion-reduce:shimmer-none">Retrying</span>
      </div>
    );
  }

  return (
    <Alert
      variant="destructive"
      key="error"
      className={cn(
        "fade-in animate-in w-full max-w-sm rounded-2xl px-4 py-3 duration-300 motion-reduce:animate-none",
        "dark:bg-black dark:border-red-500/25 light:bg-white light:border-red-500/20",
        className,
      )}
      {...props}
    >
      <CircleAlertIcon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="text-[13px] leading-snug">{detail}</AlertDescription>
      <AlertAction className="top-2.5 right-3">
        <Button variant="ghost" size="sm" onClick={onRetry} className="rounded-full text-destructive hover:text-destructive">
          <RefreshCwIcon data-icon="inline-start" />
          Retry
        </Button>
      </AlertAction>
    </Alert>
  );
}
