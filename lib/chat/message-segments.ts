// Turns a message's parts into the ordered pieces the transcript draws: thoughts, text, tool calls and surfaces.
// A tool that waited for approval and never ran is marked "gated" so it is not shown as a failure.

import type { AgentRunState } from "@/components/chat/leopard/agent-run-card";
import type { SourceItem } from "@/components/chat/leopard/sources";
import { isLookupTool, toolExists, toolMeta } from "@/lib/tools/catalog";

type Agent = AgentRunState["agents"][number];

type Part = {
  type: string;
  text?: string;
  durationMs?: number;
  data?: unknown;
  toolCallId?: string;
  toolName?: string;
  state?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  preliminary?: boolean;
  approval?: unknown;
};

export type ToolSegment = {
  kind: "tool";
  toolName: string;
  state: "streaming" | "pending" | "ask" | "complete" | "error" | "denied" | "skipped" | "unknown";
  input?: unknown;
  output?: unknown;
  toolCallId?: string;
  gated: boolean;
  orch?: AgentRunState;
};

export type Segment =
  | { kind: "surface"; part: number }
  | { kind: "text"; content: string }
  | { kind: "reasoning"; content: string; durationMs?: number }
  | ToolSegment;

const TOOL_STATES: Record<string, ToolSegment["state"]> = {
  "input-streaming": "streaming",
  "input-available": "pending",
  "approval-responded": "pending",
  "approval-requested": "ask",
  "output-available": "complete",
  "output-error": "error",
  "output-denied": "denied",
  interrupted: "skipped",
};

const stripToolSyntax = (text: string) => text.replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/g, "");

export function getMessageText(message: { parts: readonly unknown[] }): string {
  return (message.parts as Part[])
    .filter((p) => p.type === "text")
    .map((p) => stripToolSyntax(p.text ?? ""))
    .join("");
}

function isEchoedTaskList(text: string): boolean {
  const body = text.trim().replace(/^```(?:json)?|```$/g, "").trim();
  if (!body.startsWith("{") || !body.includes('"tasks"')) return false;
  try {
    return Array.isArray((JSON.parse(body) as { tasks?: unknown }).tasks);
  } catch {
    return false;
  }
}

function agentRun(progress: Agent[] | undefined, input: unknown, state: string, output: unknown): AgentRunState {
  const done = state === "complete";
  const finished = (output as { agents?: Partial<Agent>[] } | undefined)?.agents;
  if (finished?.length) {
    return {
      done,
      agents: finished.map((a) => ({
        name: a.name ?? "",
        kind: a.kind ?? "general",
        task: "",
        status: a.status ?? "done",
        note: a.note,
        durationMs: a.durationMs,
      })),
    };
  }
  if (progress) {
    return {
      done,
      agents: progress.map((a) =>
        a.status === "running" && a.startedAt === undefined ? { ...a, startedAt: Date.now() } : a,
      ),
    };
  }
  const tasks = (input as { tasks?: Pick<Agent, "name" | "kind" | "task">[] } | undefined)?.tasks ?? [];
  return {
    done,
    agents: tasks.map((task) => ({
      name: task.name,
      kind: task.kind ?? "general",
      task: task.task,
      status: done ? "done" : "pending",
    })),
  };
}

function isSurface(part: Part, toolName: string, parts: Part[]): boolean {
  if (toolName === "createDocument") {
    const madeOne = parts.some((p) => p.type === "tool-createDocument" && p.state === "output-available");
    return part.state !== "output-error" || madeOne;
  }
  return toolMeta(toolName).kind === "ui" && part.state !== "output-error" && part.state !== "output-denied";
}

export function buildSegments(
  messageParts: readonly unknown[],
  { hideReasoning = false }: { hideReasoning?: boolean } = {},
): Segment[] {
  const parts = messageParts as Part[];
  const progress = new Map<string, Agent[]>();
  for (const p of parts) {
    if (p.type !== "data-orchestration" || !p.data) continue;
    const { toolCallId, agents } = p.data as { toolCallId: string; agents: Agent[] };
    progress.set(toolCallId, agents);
  }

  const out: Segment[] = [];
  parts.forEach((p, index) => {
    const last = out.at(-1);
    if (p.type === "reasoning") {
      const content = (p.text ?? "").trim();
      if (hideReasoning || !content) return;
      if (last?.kind === "reasoning") last.content += `\n${content}`;
      else out.push({ kind: "reasoning", content, durationMs: p.durationMs });
      return;
    }
    if (p.type === "text") {
      const content = stripToolSyntax(p.text ?? "");
      if (last?.kind === "text") last.content += content;
      else if (content.trim()) out.push({ kind: "text", content });
      return;
    }
    if (p.type !== "dynamic-tool" && !p.type.startsWith("tool-")) return;

    const toolName = p.toolName ?? p.type.slice("tool-".length);
    if (p.state === "output-error" && !toolExists(toolName)) return;
    if (isSurface(p, toolName, parts)) {
      out.push({ kind: "surface", part: index });
      return;
    }
    const state = p.preliminary ? "pending" : (TOOL_STATES[p.state ?? ""] ?? "unknown");
    const output = p.output ?? p.errorText;
    out.push({
      kind: "tool",
      toolName,
      state,
      input: p.input,
      output,
      toolCallId: p.toolCallId,
      gated: p.approval != null || state === "ask",
      orch:
        toolName === "spawn_agents"
          ? agentRun(progress.get(p.toolCallId ?? ""), p.input, state, output)
          : undefined,
    });
  });

  const isSpawn = (s: Segment) => s.kind === "tool" && s.toolName === "spawn_agents";
  const lastSpawn = out.findLastIndex(isSpawn);
  if (lastSpawn < 0) return out;
  return out.filter((s, i) =>
    isSpawn(s) ? i === lastSpawn : !(s.kind === "text" && isEchoedTaskList(s.content)),
  );
}

const STANDS_ALONE = new Set(["spawn_agents", "createDocument", "askUser"]);

export function groupToolRuns(segments: Segment[], isStreaming: boolean) {
  const leaders = new Map<number, ToolSegment[]>();
  const members = new Set<number>();
  let run: number[] = [];
  const flush = () => {
    if (run.length > 1) {
      leaders.set(run[0], run.map((i) => segments[i] as ToolSegment));
      run.slice(1).forEach((i) => members.add(i));
    }
    run = [];
  };
  segments.forEach((s, i) => {
    const isLiveTail = isStreaming && i === segments.length - 1;
    if (s.kind === "tool" && s.state === "complete" && !STANDS_ALONE.has(s.toolName) && !isLiveTail) run.push(i);
    else flush();
  });
  flush();
  return { leaders, members };
}

export function collectSources(segments: Segment[]): SourceItem[] {
  const sources = new Map<string, SourceItem>();
  for (const s of segments) {
    if (s.kind !== "tool" || s.state !== "complete" || !isLookupTool(s.toolName)) continue;
    const output = s.output as { error?: unknown; url?: string; results?: { url?: string; title?: string }[] } | undefined;
    if (typeof output?.error === "string") continue;
    const page = output?.url ?? (s.input as { url?: string } | undefined)?.url;
    const found: { url?: string; title?: string }[] = output?.results ?? [{ url: page }];
    for (const { url, title } of found) {
      if (!url || !URL.canParse(url)) continue;
      const domain = new URL(url).hostname.replace(/^www\./, "");
      if (!sources.has(domain)) sources.set(domain, { domain, title: title ?? domain, url });
    }
  }
  return [...sources.values()];
}

const LEADING_MEDIA = /^(\s*!?\[[^\]]*\]\([^)]*\)\s*)+/;
const REFUSAL =
  /^\s*(?:i\s+(?:can'?t|cannot|can\s+not|won'?t|must\s+decline)|i'?m\s+sorry|sorry,?\s+i\s+(?:can'?t|cannot))/i;

export const isRefusal = (text: string) => REFUSAL.test(text.replace(LEADING_MEDIA, ""));

export const plainText = (markdown: string) =>
  markdown
    .replace(/```[\w-]*\n?/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
