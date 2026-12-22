"use client";

import { AlertTriangleIcon, XIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { paper } from "./surfaces";

export function ModelFallbackNotice({
  from,
  to,
  onDismiss,
  className,
}: {
  from: string;
  to: string;
  onDismiss: () => void;
  className?: string;
}) {
  return (
    <Alert
      className={cn(
        paper,
        "mb-3 rounded-[18px] px-3.5 py-2.5 pr-11 has-data-[slot=alert-action]:pr-11",
        className,
      )}
    >
      <AlertTriangleIcon className="size-3.5 text-amber-600 dark:text-amber-400" />
      <AlertTitle className="text-[13px] leading-snug">
        {`${from} isn't responding, so ${to} is answering instead.`}
      </AlertTitle>
      <AlertDescription className="text-foreground/55 text-[11.5px] leading-snug">
        Your pick stays selected and is tried again once it recovers.
      </AlertDescription>
      <AlertAction className="top-2 right-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Dismiss model fallback notice"
          onClick={onDismiss}
          className="text-foreground/35 hover:text-foreground/70"
        >
          <XIcon />
        </Button>
      </AlertAction>
    </Alert>
  );
}
