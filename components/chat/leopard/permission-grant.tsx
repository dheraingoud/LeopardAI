"use client";

import type { ComponentProps } from "react";
import { CheckIcon, XIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { field, mono } from "./surfaces";

// Post-decision flash: a compact granted/denied chip shown in the composer
// zone right after the user answers an approval. Fades in; the parent
// unmounts it (or it disappears with the dock) once the run resumes.
export function PermissionGrant({
  toolName,
  granted,
  className,
  ...props
}: Omit<ComponentProps<"div">, "children"> & {
  toolName: string;
  granted: boolean;
}) {
  return (
    <div
      data-slot="permission-grant"
      className={cn(
        "fade-in animate-in flex w-full items-center justify-center duration-300",
        className,
      )}
      {...props}
    >
      <Badge
        variant="secondary"
        className={cn(
          field,
          mono,
          "h-auto gap-2 rounded-full px-3 py-1.5 font-normal [&>svg]:size-3.5!",
          granted
            ? "dark:text-[#ffb400] light:text-[#d49600]"
            : "text-red-400 light:text-red-600",
        )}
      >
        {granted ? <CheckIcon /> : <XIcon />}
        {granted ? `granted · ${toolName}` : `denied · ${toolName}`}
      </Badge>
    </div>
  );
}
