// Some models (Qwen on NIM) write tool calls as text: <function=name><parameter=k>v</parameter></function> or <tool_call>{json}</tool_call>.
// This middleware turns those into real tool-call parts so the tool runs; when no tools are on offer it only removes the syntax from the reply.
import { generateId, type LanguageModelMiddleware } from "ai";

type ToolDef = { type?: string; name: string; inputSchema?: { properties?: Record<string, { type?: string | string[] }> } };
export type TextToolCall = { type: "tool-call"; toolCallId: string; toolName: string; input: string };

const MARKERS = ["<function=", "<tool_call>"];
const MARKER_RE = /<function=|<tool_call>/g;

const insideFence = (text: string) => ((text.match(/```/g)?.length ?? 0) % 2) === 1;

function coerce(raw: string, type: string | string[] | undefined): unknown {
  const value = raw.trim();
  const types = Array.isArray(type) ? type : type ? [type] : [];
  if (types.includes("string") && !types.some((t) => t !== "string" && t !== "null")) return value;
  if (!types.length && !/^[[{]/.test(value)) return value;
  try { return JSON.parse(value); } catch { return value; }
}

function functionBlock(body: string, tool: ToolDef | undefined, name: string) {
  const args: Record<string, unknown> = {};
  for (const m of body.matchAll(/<parameter=([^>\s]+)>([\s\S]*?)(?:<\/parameter>|(?=<parameter=)|$)/g)) {
    args[m[1]] = coerce(m[2], tool?.inputSchema?.properties?.[m[1]]?.type);
  }
  return { name, args };
}

function parseBlock(block: string, tools: ToolDef[]) {
  const fn = block.match(/<function=([^>\s]+)>([\s\S]*?)(?:<\/function>|$)/);
  if (fn) return functionBlock(fn[2], tools.find((t) => t.name === fn[1]), fn[1]);
  const json = block.replace(/<\/?tool_call>/g, "").trim();
  try {
    const parsed = JSON.parse(json) as { name?: string; arguments?: unknown; parameters?: unknown };
    const args = typeof parsed.arguments === "string" ? JSON.parse(parsed.arguments) : (parsed.arguments ?? parsed.parameters ?? {});
    return parsed.name ? { name: parsed.name, args } : null;
  } catch {
    return null;
  }
}

export function parseTextToolCalls(text: string, tools: ToolDef[]): { calls: TextToolCall[]; rest: string } {
  const calls: TextToolCall[] = [];
  let rest = "";
  let pos = 0;
  while (pos < text.length) {
    MARKER_RE.lastIndex = pos;
    let m = MARKER_RE.exec(text);
    while (m && insideFence(text.slice(0, m.index))) m = MARKER_RE.exec(text);
    if (!m) break;
    rest += text.slice(pos, m.index);
    const closer = m[0] === "<tool_call>" ? "</tool_call>" : "</function>";
    const close = text.indexOf(closer, m.index);
    const end = close < 0 ? text.length : close + closer.length;
    const call = parseBlock(text.slice(m.index, end), tools);
    if (call && tools.some((t) => t.name === call.name)) {
      calls.push({ type: "tool-call", toolCallId: `text-call-${generateId()}`, toolName: call.name, input: JSON.stringify(call.args ?? {}) });
    }
    pos = end;
  }
  return { calls, rest: rest + text.slice(pos) };
}

function heldPrefix(text: string): number {
  for (let n = Math.min(text.length, 11); n > 0; n--) {
    const tail = text.slice(-n);
    if (MARKERS.some((mk) => mk.startsWith(tail))) return n;
  }
  return 0;
}

export function textToolCallMiddleware(): LanguageModelMiddleware {
  return {
    wrapStream: async ({ doStream, params }) => {
      const result = await doStream();
      const offered = ((params as { tools?: ToolDef[] }).tools ?? []).filter((t) => t.type !== "provider");
      const tools = (params as { toolChoice?: { type?: string } }).toolChoice?.type === "none" ? [] : offered;
      const shown = new Map<string, string>();
      const pending = new Map<string, string>();
      const inCall = new Set<string>();
      const calls: TextToolCall[] = [];
      type Part = { type: string; id?: string; delta?: string; finishReason?: { unified: string; raw?: string } };
      const flush = (id: string, emit: (p: Part) => void) => {
        const held = pending.get(id) ?? "";
        pending.delete(id);
        if (!held) return;
        const parsed = inCall.has(id) ? parseTextToolCalls(held, tools) : { calls: [], rest: held };
        inCall.delete(id);
        calls.push(...parsed.calls);
        if (parsed.rest) emit({ type: "text-delta", id, delta: parsed.calls.length ? parsed.rest.trimEnd() : parsed.rest });
      };
      const stream = (result.stream as ReadableStream<Part>).pipeThrough(
        new TransformStream<Part, Part>({
          transform(part, controller) {
            const emit = (p: Part) => {
              if (p.type === "text-delta" && p.id) shown.set(p.id, (shown.get(p.id) ?? "") + (p.delta ?? ""));
              controller.enqueue(p);
            };
            if (part.type === "text-delta" && part.id) {
              const id = part.id;
              const text = (pending.get(id) ?? "") + (part.delta ?? "");
              if (inCall.has(id)) return void pending.set(id, text);
              const before = shown.get(id) ?? "";
              MARKER_RE.lastIndex = 0;
              let m = MARKER_RE.exec(text);
              while (m && insideFence(before + text.slice(0, m.index))) m = MARKER_RE.exec(text);
              if (m) {
                if (m.index > 0) emit({ ...part, delta: text.slice(0, m.index) });
                pending.set(id, text.slice(m.index));
                inCall.add(id);
                return;
              }
              const keep = insideFence(before + text) ? 0 : heldPrefix(text);
              if (text.length > keep) emit({ ...part, delta: text.slice(0, text.length - keep) });
              pending.set(id, text.slice(text.length - keep));
              return;
            }
            if (part.type === "text-end" && part.id) {
              flush(part.id, emit);
              return void controller.enqueue(part);
            }
            if (part.type === "finish") {
              for (const id of [...pending.keys()]) flush(id, emit);
              for (const call of calls) controller.enqueue(call as Part);
              const reason = part.finishReason;
              const switched = calls.length && reason && (reason.unified === "stop" || reason.unified === "other");
              return void controller.enqueue(switched ? { ...part, finishReason: { ...reason, unified: "tool-calls" } } : part);
            }
            controller.enqueue(part);
          },
        }),
      );
      return { ...result, stream: stream as typeof result.stream };
    },
  };
}
