// A reply: its thoughts, text, tool calls and surfaces in the order they happened, then sources and actions.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useActiveChat } from "@/hooks/use-active-chat";
import { effortLabel } from "@/lib/ai/effort-tiers";
import {
  buildSegments,
  collectSources,
  getMessageText,
  groupToolRuns,
  isRefusal,
  type Segment,
  type ToolSegment as ToolPiece,
} from "@/lib/chat/message-segments";
import { hydrateMessageImages } from "@/lib/image-cache";
import { toolMeta, toolTarget } from "@/lib/tools/catalog";
import type { ChatMessage } from "@/lib/types";
import { compactWhitespace } from "@/lib/utils";
import { GuardrailNotice } from "../leopard/guardrail-notice";
import { QuoteReply } from "../leopard/quote-reply";
import { ReasoningPanel } from "../leopard/reasoning-panel";
import { Sources } from "../leopard/sources";
import { StreamingText } from "../leopard/streaming-text";
import { ThinkingIndicator } from "../leopard/thinking-indicator";
import { ToolRunGroup } from "../leopard/tool-run-group";
import { AssistantActions } from "./assistant-actions";
import { Surface } from "./surface";
import { ToolSegment } from "./tool-segment";

function useLiveTime(live: boolean): number | undefined {
  const [elapsed, setElapsed] = useState<number>();
  useEffect(() => {
    if (!live) return;
    const start = performance.now();
    return () => setElapsed(performance.now() - start);
  }, [live]);
  return live ? undefined : elapsed;
}

const hasStoredImage = (text: string) => text.includes("#img-");

function useStoredImages(messageId: string, texts: string[]) {
  const [loaded, setLoaded] = useState<Record<string, string>>({});
  const waiting = texts.filter(hasStoredImage).join("\u0000");
  useEffect(() => {
    if (!waiting) return;
    let active = true;
    void Promise.all(
      waiting.split("\u0000").map(async (text) => [text, await hydrateMessageImages(messageId, text)]),
    ).then((pairs) => {
      if (active) setLoaded(Object.fromEntries(pairs));
    });
    return () => {
      active = false;
    };
  }, [messageId, waiting]);
  return (text: string) => loaded[text] ?? text;
}

function ToolRun({ tools }: { tools: ToolPiece[] }) {
  const [open, setOpen] = useState(false);
  const rows = tools.map((t, i) => ({
    id: t.toolCallId ?? String(i),
    name: toolMeta(t.toolName).label,
    target: toolTarget(t.toolName, t.input),
    state: "done" as const,
  }));
  return (
    <ToolRunGroup
      label={[...new Set(rows.map((r) => r.name))].join(", ")}
      tools={rows}
      className="my-2 max-w-none"
      open={open}
      onOpenChange={setOpen}
    />
  );
}

function Thought({
  content,
  live,
  savedMs,
}: {
  content: string;
  live: boolean;
  savedMs?: number;
}) {
  const { currentReasoning } = useActiveChat();
  const [open, setOpen] = useState<boolean>();
  const elapsedMs = useLiveTime(live);
  const showsEffort = live && currentReasoning && currentReasoning !== "off" && currentReasoning !== "none";
  return (
    <ReasoningPanel
      className="max-w-none"
      content={compactWhitespace(content)}
      streaming={live}
      open={open ?? live}
      onOpenChange={setOpen}
      elapsedMs={savedMs ?? elapsedMs}
      effortBadge={showsEffort ? effortLabel(currentReasoning) : undefined}
    />
  );
}

const quoteInComposer = (selection: string) =>
  window.dispatchEvent(
    new CustomEvent("composer:set-text", {
      detail: { text: `> ${selection.replace(/\n+/g, "\n> ")}\n\n` },
    }),
  );

export function AssistantMessage({
  message,
  isStreaming,
  hideAgents,
  hideReasoning,
}: {
  message: ChatMessage;
  isStreaming: boolean;
  hideAgents: boolean;
  hideReasoning: boolean;
}) {
  const chat = useActiveChat();
  const root = useRef<HTMLDivElement>(null);
  const [branch, setBranch] = useState<number | null>(null);
  const segments = useMemo(
    () => buildSegments(message.parts, { hideReasoning }),
    [message.parts, hideReasoning],
  );
  const { leaders, members } = useMemo(() => groupToolRuns(segments, isStreaming), [segments, isStreaming]);
  const sources = useMemo(() => collectSources(segments), [segments]);
  const text = getMessageText(message);
  const withImages = useStoredImages(message.id, [
    text,
    ...segments.flatMap((s) => (s.kind === "text" ? [s.content] : [])),
  ]);

  const siblings = chat.getSiblings(message.id);
  const branchText = branch === null ? undefined : siblings[branch];
  const tail = segments.at(-1);
  const isWaiting =
    isStreaming && (!tail || tail.kind === "surface" || (tail.kind === "tool" && tail.state === "complete"));
  const hasContent = Boolean(text) || segments.some((s) => s.kind === "tool" || s.kind === "surface");

  const drawSegment = (s: Segment, i: number) => {
    const isTail = i === segments.length - 1;
    const run = leaders.get(i);
    if (members.has(i)) return null;
    if (run) return <ToolRun key={i} tools={run} />;
    if (s.kind === "surface") {
      return <Surface key={i} part={message.parts[s.part]} live={isStreaming} messages={chat.messages} />;
    }
    if (s.kind === "reasoning") {
      return (
        <Thought
          key={i}
          content={s.content}
          live={isStreaming && isTail}
          savedMs={s.durationMs}
        />
      );
    }
    if (s.kind === "tool") {
      return (
        <ToolSegment
          key={i}
          segment={s}
          isStreaming={isStreaming}
          hideAgents={hideAgents}
          onRetry={() => chat.regenerateMessage(message.id)}
        />
      );
    }
    return <StreamingText key={i} content={withImages(s.content)} streaming={isStreaming && isTail} />;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      tabIndex={0}
      role="article"
      aria-label="Assistant"
      className="group py-4 outline-none focus-visible:ring-1 focus-visible:ring-ring/25 rounded-lg"
    >
      <div ref={root}>
        {branchText !== undefined ? (
          <StreamingText content={branchText} streaming={false} />
        ) : (
          <>
            {!isStreaming && isRefusal(text) && (
              <GuardrailNotice
                className="mb-2 max-w-none"
                title="The assistant declined this request"
                explanation="The response below is a refusal. Rephrase the request or narrow its scope and try again."
                policy="guardrail"
                alternatives={[]}
              />
            )}
            {segments.map(drawSegment)}
          </>
        )}
        {isWaiting && <ThinkingIndicator className="max-w-none my-2" label="Working" />}
        {sources.length > 0 && !isStreaming && <Sources sources={sources} className="mt-2" />}
        {!isStreaming && hasContent && (
          <AssistantActions
            message={message}
            text={withImages(text)}
            siblings={siblings}
            branch={branch}
            onBranchChange={setBranch}
          />
        )}
      </div>
      <QuoteReply containerRef={root} onQuote={quoteInComposer} />
    </motion.div>
  );
}
