"use client";

import { CheckIcon, XIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { cn } from "@/lib/utils";
import { mono, paper } from "./surfaces";

export type ToolRunItemState = "running" | "done" | "failed";

export interface ToolRunItem {
  id: string;
  name: string;
  target: string;
  state: ToolRunItemState;
  durationMs?: number;
}

function StateIcon({ state }: { state: ToolRunItemState }) {
  return (
    <TraceIcon>
      {state === "running" ? (
        <Spinner className="text-muted-foreground" />
      ) : state === "failed" ? (
        <XIcon className="text-danger" />
      ) : (
        <CheckIcon className="text-success" />
      )}
    </TraceIcon>
  );
}

export function ToolRunGroup({
  label,
  tools,
  open,
  onOpenChange,
  className,
}: {
  label: string;
  tools: readonly ToolRunItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
}) {
  const running = tools.filter((tool) => tool.state === "running").length;
  const failed = tools.filter((tool) => tool.state === "failed").length;

  return (
    <TraceCollapsible
      data-slot="tool-run-group"
      open={open}
      onOpenChange={onOpenChange}
      className={cn(paper, "overflow-hidden rounded-xl", className)}
    >
      <TraceCollapsibleTrigger className="w-full gap-2.5 px-3.5 py-2.5 hover:bg-wash">
        <TraceLine status={running > 0 ? "running" : undefined} className="w-full text-[13px] text-inherit">
          <StateIcon state={running > 0 ? "running" : failed > 0 ? "failed" : "done"} />
          <TraceTitle className="flex-1 text-foreground">{label}</TraceTitle>
          <TraceDescription className={cn(mono, "text-muted-foreground")}>
            {running > 0
              ? `${tools.length - running}/${tools.length}`
              : failed > 0
                ? `${failed} failed`
                : `${tools.length} done`}
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="my-0 ml-0 flex flex-col border-l-0 border-t border-hairline px-0">
        {tools.map((tool) => (
          <TraceLine key={tool.id} className="w-full px-3.5 py-2">
            <StateIcon state={tool.state} />
            <span className={cn(mono, "text-muted-foreground shrink-0")}>{tool.name}</span>
            <TraceTitle className="flex-1 text-[13px] text-soft">{tool.target}</TraceTitle>
            {tool.durationMs !== undefined && (
              <TraceDescription className={cn(mono, "text-muted-foreground")}>{tool.durationMs}ms</TraceDescription>
            )}
          </TraceLine>
        ))}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
