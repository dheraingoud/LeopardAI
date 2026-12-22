"use client";

import { useState, type ComponentProps } from "react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { cn } from "@/lib/utils";
import { floating, mono } from "./surfaces";

// Link + hover preview of its target. Used as the markdown `a` renderer.
export function CitationLink({
  href,
  children,
  ...props
}: ComponentProps<"a">) {
  const [open, setOpen] = useState(false);
  let domain = "";
  try {
    domain = href ? new URL(href).hostname.replace(/^www\./, "") : "";
  } catch {
    domain = "";
  }
  if (!domain) {
    return (
      <a href={href} target="_blank" rel="nofollow noopener noreferrer" {...props}>
        {children}
      </a>
    );
  }
  return (
    <HoverCard open={open} onOpenChange={setOpen}>
      <HoverCardTrigger
        delay={0}
        render={
          <a href={href} target="_blank" rel="nofollow noopener noreferrer" />
        }
        {...props}
      >
        {children}
      </HoverCardTrigger>
      <HoverCardContent side="top" sideOffset={6} className={cn(floating, "w-auto max-w-xs rounded-xl px-3 py-2 ring-0")}>
        <span className={cn(mono, "text-muted-foreground break-all")}>{domain}</span>
      </HoverCardContent>
    </HoverCard>
  );
}
