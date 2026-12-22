"use client";

import type { ComponentProps } from "react";
import { ShieldIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { mono, paper } from "./surfaces";

export function GuardrailNotice({
  title,
  explanation,
  policy,
  alternatives,
  onPick,
  className,
  ...props
}: Omit<
  ComponentProps<"div">,
  "children" | "title" | "explanation" | "policy" | "alternatives" | "onPick"
> & {
  title: string;
  explanation: string;
  policy: string;
  alternatives: readonly string[];
  onPick?: (alternative: string) => void;
}) {
  return (
    <Alert
      className={cn(
        paper,
        "bg-background",
        "max-w-sm gap-y-3 rounded-2xl p-4 has-[>svg]:gap-x-2.5",
        className,
      )}
      {...props}
    >
      <ShieldIcon className="size-3.5 text-warning" />
      <AlertTitle className="flex min-w-0 items-center gap-2.5 text-[13px]">
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <span className={cn(mono, "text-muted-foreground shrink-0 font-normal")}>{policy}</span>
      </AlertTitle>
      <AlertDescription className="text-muted-foreground col-span-2 col-start-1 text-xs leading-relaxed">
        {explanation}
        {alternatives.length > 0 && (
          <div className="mt-3 flex flex-col gap-1.5">
            <span className={cn(mono, "text-muted-foreground")}>try instead</span>
            {alternatives.map((alternative) => (
              <Button
                key={alternative}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onPick?.(alternative)}
                className="text-soft hover:text-foreground hover:bg-wash -mx-1.5 h-auto justify-start rounded-lg px-1.5 py-1 text-start text-[13px] font-normal whitespace-normal"
              >
                {alternative}
              </Button>
            ))}
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}
