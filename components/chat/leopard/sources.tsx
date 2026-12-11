"use client";
// Sources chip on the shadcn Trace parts, mounted under assistant messages that used webSearch or webFetch.

import { ArrowUpRightIcon, GlobeIcon, LinkIcon } from "lucide-react";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { cn } from "@/lib/utils";
import { mono } from "./surfaces";

export interface SourceItem {
  domain: string;
  title: string;
  url?: string;
}

function SourceLine({ source }: { source: SourceItem }) {
  const line = (
    <TraceLine className="text-[13px]">
      <TraceIcon>
        <GlobeIcon />
      </TraceIcon>
      <TraceTitle>
        {source.title}
        {source.url && <span className="sr-only"> (opens in a new tab)</span>}
      </TraceTitle>
      <TraceDescription className={mono}>{source.domain}</TraceDescription>
      {source.url && (
        <TraceIcon>
          <ArrowUpRightIcon />
        </TraceIcon>
      )}
    </TraceLine>
  );
  if (!source.url) return <div>{line}</div>;
  return (
    <a href={source.url} target="_blank" rel="nofollow noopener noreferrer">
      {line}
    </a>
  );
}

export function Sources({
  sources,
  className,
}: {
  sources: readonly SourceItem[];
  className?: string;
}) {
  if (sources.length === 0) return null;
  return (
    <TraceCollapsible data-slot="sources" className={cn("w-full max-w-sm", className)}>
      <TraceCollapsibleTrigger>
        <TraceLine className="text-[13px]">
          <TraceIcon>
            <LinkIcon />
          </TraceIcon>
          <TraceTitle>{`Used ${sources.length} source${sources.length === 1 ? "" : "s"}`}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace>
          {sources.map((source) => (
            <SourceLine key={source.url ?? source.domain} source={source} />
          ))}
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
