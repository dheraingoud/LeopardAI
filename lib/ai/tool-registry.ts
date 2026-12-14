// What each chat tool is, in one place: its kind, its risk and the words its row shows.
// The turn's tool set, approval, client decisions and the tool rows all read from here.

type ToolKind = "lookup" | "ui" | "client" | "action";

type ToolMeta = { kind: ToolKind; label: string; active: string; lowRisk?: boolean };

const TOOLS: Record<string, ToolMeta> = {
  webSearch: { kind: "lookup", label: "Searched the web", active: "Searching the web", lowRisk: true },
  webFetch: { kind: "lookup", label: "Read a page", active: "Reading a page", lowRisk: true },
  research_deep: { kind: "lookup", label: "Started deep research", active: "Starting deep research", lowRisk: true },
  askUser: { kind: "client", label: "Asked you", active: "Asking you" },
  renderWidget: { kind: "ui", label: "Made a widget", active: "Making a widget" },
  presentUI: { kind: "ui", label: "Built a view", active: "Building a view" },
  updateUI: { kind: "ui", label: "Updated a widget", active: "Updating a widget" },
  createDocument: { kind: "action", label: "Wrote a document", active: "Writing a document", lowRisk: true },
  memory_remember: { kind: "action", label: "Saved to memory", active: "Saving to memory", lowRisk: true },
  memory_list: { kind: "action", label: "Checked memory", active: "Checking memory", lowRisk: true },
  memory_forget: { kind: "action", label: "Removed from memory", active: "Removing from memory", lowRisk: true },
  spawn_agents: { kind: "action", label: "Ran helpers", active: "Running helpers" },
};

const words = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();

export function toolMeta(name: string): ToolMeta {
  const known = TOOLS[name];
  if (known) return known;
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  const what = mcp ? `${mcp[1]}: ${words(mcp[2])}` : words(name) || "a tool";
  return { kind: "action", label: `Used ${what}`, active: `Using ${what}` };
}

export const isLookupTool = (name: string) => toolMeta(name).kind === "lookup";
export const skipsApproval = (name: string) => ["ui", "client"].includes(toolMeta(name).kind);
export const isClientTool = (name: string) => toolMeta(name.replace(/^tool-/, "")).kind === "client";
export const isLowRiskTool = (name: string) => toolMeta(name).lowRisk === true;

export function toolTarget(name: string, input: unknown): string {
  if (!input || typeof input !== "object" || !isLookupTool(name)) return "";
  const { query, url } = input as { query?: unknown; url?: unknown };
  if (typeof query === "string") return query;
  if (typeof url === "string") return url.replace(/^https?:\/\//, "");
  return "";
}

export function toolResult(name: string, output: unknown): { line: string; ok: boolean } {
  const o = (output && typeof output === "object" ? output : {}) as Record<string, unknown>;
  if (typeof o.error === "string") return { line: o.error, ok: false };
  if (Array.isArray(o.results)) {
    const res = o.results as Array<{ title?: string; url?: string }>;
    if (!res.length) return { line: "No results", ok: true };
    const top = res[0].title || res[0].url || "";
    return { line: res.length > 1 ? `${top} (+${res.length - 1} more)` : top, ok: true };
  }
  if (name === "webFetch" && typeof o.status === "number") {
    return { line: `HTTP ${o.status} · ${o.bytes_read ?? 0} B${o.truncated ? " (truncated)" : ""}`, ok: true };
  }
  if (o.saved === true) return { line: "Saved", ok: true };
  if (typeof o.count === "number") return { line: `${o.count} saved fact${o.count === 1 ? "" : "s"}`, ok: true };
  if (typeof o.jobId === "string") return { line: "Running in the research panel", ok: true };
  return { line: "Done", ok: true };
}
