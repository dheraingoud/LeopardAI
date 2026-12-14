"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { mono } from "./surfaces";

// Header status dot: amber pulse while offline, hidden while online. Driven
// purely by the browser's online/offline events.
export function ConnectionDot({ className }: { className?: string }) {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  if (online) return null;

  // QA m7: a 1.5px dot read as "no indicator at all" — render a labeled pill.
  return (
    <Badge
      variant="secondary"
      role="status"
      aria-label="Offline"
      title="Offline — reconnecting when the network returns"
      className={cn(
        "flex h-auto shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5",
        "dark:bg-[#ffb400]/[0.08] light:bg-[#d49600]/[0.10]",
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-[#ffb400] light:bg-[#d49600] animate-pulse motion-reduce:animate-none" />
      <span className={cn(mono, "text-[10px] uppercase tracking-[0.08em] dark:text-[#ffb400] light:text-[#a87700]")}>
        Offline
      </span>
    </Badge>
  );
}
