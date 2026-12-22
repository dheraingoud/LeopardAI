// One tool call in the transcript: its live row, its result, a question and its answer, or why it stopped.
// Calls that wait for approval show in the dock above the composer, and calls that never ran show nothing.
"use client";

import { useState } from "react";
import type { ToolSegment as Segment } from "@/lib/chat/message-segments";
import { toolMeta, toolResult, toolTarget } from "@/lib/tools/catalog";
import { HUNG_APPROVAL_ERROR, rendersAskUserChip, toolFailureText } from "@/lib/tools/parts";
import { AgentRunCard } from "../leopard/agent-run-card";
import { ToolCall } from "../leopard/tool-call";
import { ToolError } from "../leopard/tool-error";
import { StoppedChip } from "./stopped-chip";

function requestText(input: unknown, fallback: string): string {
  if (input == null) return fallback;
  try {
    const text = JSON.stringify(input);
    return text.length > 400 ? `${text.slice(0, 400)}…` : text;
  } catch {
    return fallback;
  }
}

function ToolRow({ segment, running }: { segment: Segment; running: boolean }) {
  const [open, setOpen] = useState(false);
  const { toolName, input, output, state } = segment;
  const { label, active } = toolMeta(toolName);
  const target = toolTarget(toolName, input);
  const result = output && typeof output === "object" ? toolResult(toolName, output) : null;
  const line = result?.line ?? "";
  const ok = state === "complete" && (result?.ok ?? true);
  return (
    <ToolCall
      className="max-w-none"
      label={running ? `${line || active}…` : ok ? label : `${active} failed`}
      activeLabel={`${line || active}…`}
      query={target}
      request={requestText(input, target)}
      result={line || (ok ? "Done" : "Failed")}
      requestData={input}
      resultData={output}
      running={running}
      failed={!running && !ok}
      open={open}
      onOpenChange={setOpen}
    />
  );
}

function Answered({ input, output }: Pick<Segment, "input" | "output">) {
  const question = (input as { question?: string } | undefined)?.question;
  const answer = (output as { answer?: string } | undefined)?.answer;
  return (
    <div className="my-2 flex flex-col gap-1 rounded-xl border border-hairline bg-wash px-3.5 py-2.5">
      {answer?.includes("\n") ? (
        answer.split("\n").map((line, i) => (
          <span key={i} className="text-[13px] text-foreground">
            {line}
          </span>
        ))
      ) : (
        <>
          {question && <span className="text-[13px] text-soft">{question}</span>}
          <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
            <span className="text-brand">→</span>
            {answer ?? "…"}
          </span>
        </>
      )}
    </div>
  );
}

export function ToolSegment({
  segment,
  isStreaming,
  hideAgents,
  onRetry,
}: {
  segment: Segment;
  isStreaming: boolean;
  hideAgents: boolean;
  onRetry: () => void;
}) {
  const [skipped, setSkipped] = useState(false);
  const { toolName, state, input, output, orch, gated } = segment;
  const { active } = toolMeta(toolName);

  if (state === "ask" || state === "skipped") return null;
  if (toolName === "askUser" && rendersAskUserChip(state)) return <Answered input={input} output={output} />;
  if (orch && hideAgents) return null;
  if (orch) {
    const run =
      isStreaming || state === "complete"
        ? orch
        : {
            done: true,
            agents: orch.agents.map((a) =>
              a.status === "done" || a.status === "error"
                ? a
                : { ...a, status: "error" as const, note: "interrupted" },
            ),
          };
    return <AgentRunCard run={run} className="my-2" />;
  }
  if (state === "denied") return <StoppedChip reason="declined" name={active} />;
  if (state === "error") {
    if (output === HUNG_APPROVAL_ERROR || skipped) return null;
    return (
      <ToolError
        name={active}
        target={toolTarget(toolName, input)}
        message={toolFailureText({ output })}
        onRetry={onRetry}
        onSkip={() => setSkipped(true)}
      />
    );
  }
  const running = isStreaming && state !== "complete";
  if (!running && state !== "complete" && output == null) {
    return gated ? null : <StoppedChip reason="interrupted" name={active} />;
  }
  return <ToolRow segment={segment} running={running} />;
}
