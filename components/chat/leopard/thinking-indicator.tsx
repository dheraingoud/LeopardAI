"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { mono } from "./surfaces";

export function ThinkingIndicator({
  label,
  elapsed,
  className,
  ...props
}: Omit<ComponentProps<"div">, "children" | "label" | "elapsed"> & {
  label: string;
  elapsed?: string;
}) {
  return (
    <div
      data-slot="thinking-indicator"
      // a11y (audit 2026-10-10): "Working" is a status, not a static label —
      // announce it to ATs without stealing focus.
      role="status"
      aria-live="polite"
      className={cn(
        "text-foreground/70 flex items-center gap-2.5 text-[15px] leading-[1.7]",
        className,
      )}

      {...props}
    >
      {/* Glimmer sweep IS the live signal (operator 2026-10-09: "Working"
          gets the conic amber sweep instead of the shimmer/dots). */}
      <span aria-hidden className="working-dot relative inline-flex size-2 shrink-0 rounded-full bg-amber-500" />
      <span
        key={label}
        data-text={label}
        className="text-glimmer fade-in animate-in relative inline-block min-w-0 truncate font-sans font-medium tracking-[-0.01em] duration-300"
      >
        {label}
      </span>
      {elapsed !== undefined && (
        <span className={cn(mono, "text-foreground/30 shrink-0 tabular-nums")}>
          {elapsed}
        </span>
      )}
    </div>
  );
}
