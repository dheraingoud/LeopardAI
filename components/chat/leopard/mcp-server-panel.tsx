"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRightIcon, Eye, EyeOff, PlugIcon, PlusIcon, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MCP_PRESETS, parseMcpJson, toMcpJson, type McpServerInput, type McpTransport } from "@/lib/mcp/format";
import { useMcpServers, type McpServerRow } from "@/hooks/use-mcp-servers";
import { skillErrorMessage } from "@/lib/skill-store";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { field, mono, paper } from "./surfaces";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

// Forked server-panel rows inside the Leopard modal shell. Each row's dot shows its last real
// connection check (stored on the row by /api/mcp/check); Test runs a new one. Under a
// connected server each tool can be turned off or set to run without asking, and its prompts are listed as the
// / commands they become. A remote server that asked for sign-in shows Sign in, which opens its own sign-in page;
// a signed-in one shows Sign out.

type CheckState = "ok" | "failed" | "unchecked" | "checking";

function checkState(server: McpServerRow, checking: boolean): CheckState {
  if (checking) return "checking";
  return server.check?.status ?? "unchecked";
}

const DOT: Record<CheckState, string> = {
  ok: "bg-emerald-500",
  failed: "bg-red-500",
  unchecked: "dark:bg-[#404040] light:bg-[#c0c0c0]",
  checking: "bg-[#ffb400] animate-pulse motion-reduce:animate-none",
};

function checkLabel(server: McpServerRow, state: CheckState): string {
  if (state === "checking") return "Checking the connection";
  if (state === "unchecked") return "Not checked yet";
  if (state === "failed") return `Couldn't connect: ${server.check?.error ?? "unknown error"}`;
  const n = server.check?.tools?.length ?? 0;
  const p = server.check?.prompts?.length ?? 0;
  return `Connected, ${n} ${n === 1 ? "tool" : "tools"}${p ? `, ${p} ${p === 1 ? "prompt" : "prompts"}` : ""}`;
}

const SWITCH =
  "data-checked:bg-[#ffb400] light:data-checked:bg-[#d49600] dark:data-unchecked:bg-white/[0.12] light:data-unchecked:bg-black/[0.22] [&_[data-slot=switch-thumb]]:data-checked:bg-black dark:[&_[data-slot=switch-thumb]]:data-unchecked:bg-[#d4d4d4] light:[&_[data-slot=switch-thumb]]:data-unchecked:bg-white";
const SECTION = "pt-1 text-[10.5px] font-medium uppercase tracking-wide dark:text-[#5a5a5a] light:text-[#9a9a9a]";

export function ServerRow({
  server,
  expanded,
  onExpand,
  onToggle,
  onRemove,
  onTest,
  onToolPrefs,
  onSignIn,
  onSignOut,
  checking,
}: {
  server: McpServerRow;
  expanded: boolean;
  onExpand: (id: string) => void;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onTest: (id: string) => void;
  onToolPrefs: (id: string, tool: string, prefs: { enabled?: boolean; autoApprove?: boolean }) => void;
  onSignIn: (id: string) => void;
  onSignOut: (id: string) => void;
  checking: boolean;
}) {
  const state = checkState(server, checking);
  const label = checkLabel(server, state);
  const endpoint = server.transport === "stdio" ? server.command : server.url;
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 rounded-xl pe-1.5 transition-colors hover:dark:bg-white/[0.04] hover:light:bg-black/[0.03]">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => onExpand(server._id)}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-2 text-start"
      >
        <ChevronRightIcon
          className={cn(
            "size-3 shrink-0 transition-transform duration-200 motion-reduce:transition-none dark:text-[#505050] light:text-[#a0a0a0]",
            expanded && "rotate-90",
          )}
        />
        <PlugIcon className="size-3.5 shrink-0 dark:text-[#606060] light:text-[#8a8a8a]" />
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-[13.5px]",
            server.enabled ? "dark:text-[#e5e5e5] light:text-[#262626]" : "dark:text-[#666] light:text-[#909090]",
          )}
        >
          {server.name}
        </span>
        <span className={cn(mono, "shrink-0 dark:text-[#505050] light:text-[#9a9a9a]")}>{server.transport}</span>
        <span title={label} className={cn("size-1.5 shrink-0 rounded-full", DOT[state])} />
        <span className="sr-only">{label}</span>
      </button>
      <Switch
        size="sm"
        checked={server.enabled}
        onCheckedChange={() => onToggle(server._id)}
        aria-label={`${server.enabled ? "Turn off" : "Turn on"} ${server.name}`}
        className={SWITCH}
      />
      </div>

      {expanded && (
        <div className="flex flex-col gap-1.5 px-1.5 ps-8 pb-2">
          {endpoint && (
            <span className={cn(field, mono, "w-fit max-w-full truncate rounded-md px-1.5 py-0.5 dark:text-[#7a7a7a] light:text-[#6a6a6a]")}>
              {server.transport}: {endpoint}
            </span>
          )}
          <span
            role="status"
            data-slot="mcp-check"
            className={cn(
              "text-[12px] leading-snug",
              state === "failed" ? "dark:text-red-400 light:text-red-600" : "dark:text-[#8a8a8a] light:text-[#6a6a6a]",
            )}
          >
            {label}
          </span>
          {state === "ok" && server.check?.tools?.length ? (
            <>
            <span className={SECTION}>Tools</span>
            <ul data-slot="mcp-tools" className="flex flex-col gap-0.5">
              {server.check.tools.map((tool) => {
                const on = !server.disabledTools?.includes(tool.name);
                const auto = !!server.autoApproveTools?.includes(tool.name);
                return (
                  <li key={tool.name} className="flex items-center gap-2">
                    <Switch
                      size="sm"
                      checked={on}
                      aria-label={`Use ${tool.name}`}
                      onCheckedChange={() => onToolPrefs(server._id, tool.name, { enabled: !on })}
                      className={SWITCH}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cn(mono, "truncate", on ? "dark:text-[#c0c0c0] light:text-[#3a3a3a]" : "dark:text-[#505050] light:text-[#a8a8a8]")}>
                        {tool.name}
                      </span>
                      {tool.description && (
                        <span className="truncate text-[11px] dark:text-[#5f5f5f] light:text-[#9a9a9a]">{tool.description}</span>
                      )}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!on}
                      aria-pressed={auto}
                      aria-label={`Run ${tool.name} without asking`}
                      onClick={() => onToolPrefs(server._id, tool.name, { autoApprove: !auto })}
                      className={cn(
                        "h-6 w-[72px] rounded-md px-2 text-[10px] font-mono uppercase tracking-tight",
                        auto ? "dark:text-[#e5e5e5] light:text-[#262626]" : "dark:text-[#666] light:text-[#909090]",
                      )}
                    >
                      {auto ? "no ask" : "ask first"}
                    </Button>
                  </li>
                );
              })}
            </ul>
            </>
          ) : null}
          {state === "ok" && server.check?.prompts?.length ? (
            <>
            <span className={SECTION}>Prompts in the / menu</span>
            <ul data-slot="mcp-prompts" className="flex flex-col gap-0.5">
              {server.check.prompts.map((prompt) => (
                <li key={prompt.name} className="flex min-w-0 flex-col">
                  <span className={cn(mono, "truncate dark:text-[#c0c0c0] light:text-[#3a3a3a]")}>{`/mcp__${server.name}__${prompt.name}`}</span>
                  {prompt.description && (
                    <span className="truncate text-[11px] dark:text-[#5f5f5f] light:text-[#9a9a9a]">{prompt.description}</span>
                  )}
                </li>
              ))}
            </ul>
            </>
          ) : null}
          {server.headerNames.length > 0 && (
            <span data-slot="mcp-header-names" className={cn(mono, "dark:text-[#606060] light:text-[#8a8a8a]")}>
              {server.headerNames.map((h) => `${h}: ••••`).join(", ")}
            </span>
          )}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={checking}
              onClick={() => onTest(server._id)}
              aria-label={`Test ${server.name}`}
              className="h-7 rounded-md px-2.5 text-[10px] font-mono uppercase tracking-tight transition-colors dark:text-[#8a8a8a] light:text-[#6a6a6a] hover:dark:text-white hover:light:text-black"
            >
              {checking ? "testing" : "test"}
            </Button>
            {server.signedIn ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onSignOut(server._id)}
                aria-label={`Sign out of ${server.name}`}
                className="h-7 rounded-md px-2.5 text-[10px] font-mono uppercase tracking-tight transition-colors dark:text-[#8a8a8a] light:text-[#6a6a6a] hover:dark:text-white hover:light:text-black"
              >
                sign out
              </Button>
            ) : server.transport !== "stdio" && server.check?.needsSignIn ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onSignIn(server._id)}
                aria-label={`Sign in to ${server.name}`}
                className="h-7 rounded-md px-2.5 text-[10px] font-mono uppercase tracking-tight transition-colors dark:text-[#ffb400] light:text-[#d49600] hover:dark:bg-[#ffb400]/[0.08] hover:light:bg-[#d49600]/[0.08]"
              >
                sign in
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => onRemove(server._id)}
              aria-label="Remove server"
              title="Remove"
              className="rounded-md transition-colors dark:text-[#5a5a5a] light:text-[#a0a0a0] hover:dark:bg-red-500/10 hover:light:bg-red-500/10 hover:dark:text-red-400 hover:light:text-red-500"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

type Draft = { name: string; transport: McpTransport; url: string; command: string; headers?: Record<string, string> };
const EMPTY_DRAFT: Draft = { name: "", transport: "http", url: "", command: "" };

function PanelBody() {
  const { servers, save, setEnabled, remove, test, setToolPrefs, signIn, signOut } = useMcpServers();
  const [testing, setTesting] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [showHeaders, setShowHeaders] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [mode, setMode] = useState<"manual" | "json">("manual");
  const [jsonDraft, setJsonDraft] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setType = (t: McpTransport) => setDraft((d) => ({ ...d, transport: t }));

  const canSave =
    draft.name.trim().length > 0 &&
    (draft.transport === "stdio" ? draft.command.trim().length > 0 : draft.url.trim().length > 0);

  const resetDraft = () => setDraft(EMPTY_DRAFT);

  const run = async (write: () => Promise<unknown>) => {
    setError(null);
    try {
      await write();
      return true;
    } catch (err) {
      setError(skillErrorMessage(err));
      return false;
    }
  };

  const addServer = async () => {
    if (!canSave) return;
    const input: McpServerInput = draft.transport === "stdio"
      ? { name: draft.name.trim(), transport: "stdio", command: draft.command.trim() }
      : { name: draft.name.trim(), transport: draft.transport, url: draft.url.trim(), headers: draft.headers };
    if (await run(() => save(input))) {
      setFormOpen(false);
      resetDraft();
    }
  };

  const toggleServer = (id: string) => {
    const row = servers.find((s) => s._id === id);
    if (row) void run(() => setEnabled(row._id, !row.enabled));
  };

  const testServer = async (id: string) => {
    const row = servers.find((s) => s._id === id);
    if (!row) return;
    setTesting(id);
    await run(() => test(row._id));
    setTesting(null);
  };

  // Destructive: removal is gated by ConfirmDialog — trash icon only arms it.
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);

  const removeServer = (id: string) => {
    const row = servers.find((s) => s._id === id);
    if (row) void run(() => remove(row._id));
    setPendingRemove(null);
  };

  const addPreset = (preset: McpServerInput) => {
    if (servers.some((s) => s.name === preset.name)) return;
    void run(() => save(preset));
  };

  const importJson = async () => {
    setJsonError(null);
    const res = parseMcpJson(jsonDraft);
    if (!res.ok) {
      setJsonError(res.error);
      return;
    }
    const failed: string[] = [];
    for (const server of res.servers) {
      try {
        await save(server);
      } catch (err) {
        failed.push(`${server.name}: ${skillErrorMessage(err)}`);
      }
    }
    if (failed.length) {
      setJsonError(failed.join(" "));
      return;
    }
    setJsonDraft("");
    setFormOpen(false);
    setMode("manual");
  };

  const exportJson = async () => {
    const body = toMcpJson(servers);
    try {
      await navigator.clipboard.writeText(body);
    } catch {
      const url = URL.createObjectURL(new Blob([body], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "mcp-servers.json";
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const headerText = () => (draft.headers ? JSON.stringify(draft.headers, null, 0) : "");
  const setHeaderText = (raw: string) => {
    try {
      const parsed = raw.trim() ? JSON.parse(raw) : undefined;
      if (parsed === undefined || (typeof parsed === "object" && parsed !== null)) {
        setDraft((d) => ({ ...d, headers: parsed }));
      }
    } catch {
      /* invalid JSON — keep last-valid */
    }
  };

  const enabled = servers.filter((s) => s.enabled).length;
  const inputCls =
    "w-full h-9 px-3 rounded-lg text-[12px] md:text-[12px] font-mono outline-none dark:bg-black/40 light:bg-white/60 dark:text-[#e5e5e5] light:text-[#262626] dark:border dark:border-white/10 light:border light:border-black/10 placeholder:dark:text-[#505050] placeholder:light:text-[#aaaaaa] focus:dark:border-[#ffb400]/[0.5] focus:light:border-[#d49600]/[0.5]";

  return (
    <>
            <div className="flex h-14 shrink-0 items-center justify-between border-b px-5 dark:border-white/[0.07] light:border-black/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="flex size-7 items-center justify-center rounded-lg dark:bg-[#ffb400]/[0.12] light:bg-[#d49600]/[0.14]">
                  <PlugIcon className="size-3.5 dark:text-[#ffb400] light:text-[#d49600]" />
                </div>
                <div className="leading-tight">
                  <DialogTitle className="text-[13px] font-medium dark:text-[#e5e5e5] light:text-[#262626]">MCP Servers</DialogTitle>
                  <p className={cn(mono, "dark:text-[#6a6a6a] light:text-[#8a8a8a]")}>tools and prompts</p>
                </div>
              </div>
              <DialogClose
                render={<Button variant="ghost" size="icon-sm" aria-label="Close MCP servers" title="Close" />}
              >
                <X className="size-4" />
              </DialogClose>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {error && (
                <Alert variant="destructive" className="mb-3">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              {servers.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="text-[13px] dark:text-[#737373] light:text-[#808080]">No servers configured yet.</p>
                  <p className={cn(mono, "mt-1 dark:text-[#505050] light:text-[#a8a8a8]")}>
                    Add one to expose its tools to the model.
                  </p>
                </div>
              ) : (
                <div data-slot="mcp-server-panel" className="flex flex-col gap-1">
                  {servers.map((s) => (
                    <ServerRow
                      key={s._id}
                      server={s}
                      expanded={expandedId === s._id}
                      onExpand={(id) => setExpandedId((cur) => (cur === id ? undefined : id))}
                      onToggle={toggleServer}
                      onRemove={(id) => setPendingRemove(id)}
                      onTest={(id) => void testServer(id)}
                      onToolPrefs={(id, tool, prefs) => {
                        const row = servers.find((s) => s._id === id);
                        if (row) void run(() => setToolPrefs(row._id, tool, prefs));
                      }}
                      onSignIn={(id) => {
                        const row = servers.find((s) => s._id === id);
                        if (row) void run(() => signIn(row._id));
                      }}
                      onSignOut={(id) => {
                        const row = servers.find((s) => s._id === id);
                        if (row) void run(() => signOut(row._id));
                      }}
                      checking={testing === s._id}
                    />
                  ))}
                </div>
              )}

              <ConfirmDialog
                open={pendingRemove !== null}
                title="Remove this server?"
                description={`"${servers.find((s) => s._id === pendingRemove)?.name ?? "This server"}" and its config are removed. Its tools stop being available to the model.`}
                confirmLabel="Remove server"
                onConfirm={() => (pendingRemove ? removeServer(pendingRemove) : undefined)}
                onCancel={() => setPendingRemove(null)}
              />

              <AnimatePresence initial={false}>
                {formOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 rounded-xl border p-4 dark:border-white/[0.08] light:border-black/[0.08] dark:bg-white/[0.03] light:bg-black/[0.02]">
                      {MCP_PRESETS.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={cn(mono, "uppercase dark:text-[#6a6a6a] light:text-[#909090]")}>quick add</span>
                          {MCP_PRESETS.map((p) => (
                            <Button
                              key={p.name}
                              variant="ghost"
                              size="xs"
                              onClick={() => addPreset(p)}
                              disabled={servers.some((s) => s.name === p.name)}
                              className={cn(
                                "h-6 rounded-md border px-2.5 text-[10px] font-mono uppercase tracking-tight transition-colors",
                                servers.some((s) => s.name === p.name)
                                  ? "cursor-not-allowed dark:border-white/5 light:border-black/5 dark:text-[#505050] light:text-[#b8b8b8]"
                                  : "dark:border-white/10 light:border-black/10 dark:text-[#a3a3a3] light:text-[#525252] hover:dark:border-[#ffb400]/[0.4] hover:light:border-[#d49600]/[0.4] hover:dark:text-white hover:light:text-black",
                              )}
                            >
                              {p.name}
                            </Button>
                          ))}
                        </div>
                      )}

                      <ToggleGroup
                        aria-label="Add mode"
                        value={[mode]}
                        onValueChange={(value) => {
                          if (value[0] !== "manual" && value[0] !== "json") return;
                          setMode(value[0]);
                          setJsonError(null);
                        }}
                        spacing={1}
                        className="mt-3 flex w-fit gap-1 rounded-lg border p-1 dark:border-white/[0.06] light:border-black/[0.06] dark:bg-black/30 light:bg-white/40"
                      >
                        {(["manual", "json"] as const).map((val) => (
                          <ToggleGroupItem
                            key={val}
                            value={val}
                            className={cn(
                              "h-7 rounded-md px-3 text-[10px] font-mono uppercase tracking-tight transition-colors",
                              mode === val
                                ? "bg-[#ffb400] light:bg-[#d49600] text-black light:text-white aria-pressed:bg-[#ffb400] light:aria-pressed:bg-[#d49600] hover:bg-[#ffb400] hover:text-black"
                                : "dark:text-[#808080] light:text-[#808080] hover:bg-transparent hover:dark:text-white hover:light:text-black",
                            )}
                          >
                            {val === "json" ? "import json" : val}
                          </ToggleGroupItem>
                        ))}
                      </ToggleGroup>

                      {mode === "json" ? (
                        <div className="mt-2">
                          <Textarea
                            value={jsonDraft}
                            onChange={(e) => {
                              setJsonDraft(e.target.value);
                              setJsonError(null);
                            }}
                            rows={6}
                            placeholder={'{"mcpServers": {"github": {"url": "https://..."}}}'}
                            className={cn(inputCls, "h-auto resize-none py-2 text-[11px] leading-relaxed")}
                          />
                          {jsonError && (
                            <p className="mt-1.5 text-[10px] font-mono dark:text-red-400 light:text-red-500">{jsonError}</p>
                          )}
                          <div className="mt-2 flex justify-end">
                            <Button
                              onClick={importJson}
                              disabled={!jsonDraft.trim()}
                              className={cn(
                                "h-8 rounded-lg px-4 text-[11px] font-mono uppercase tracking-tight transition-colors",
                                jsonDraft.trim()
                                  ? "bg-[#ffb400] light:bg-[#d49600] text-black light:text-white hover:brightness-110"
                                  : "cursor-not-allowed dark:bg-white/[0.04] light:bg-black/[0.04] dark:text-[#505050] light:text-[#b0b0b0]",
                              )}
                            >
                              Import
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <Input
                            value={draft.name}
                            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                            placeholder="server name"
                            className={cn(inputCls, "mt-2")}
                          />
                          <ToggleGroup
                            aria-label="Transport"
                            value={[draft.transport]}
                            onValueChange={(value) => {
                              if (value[0] === "http" || value[0] === "stdio") setType(value[0]);
                            }}
                            spacing={1}
                            className="mt-2 flex w-fit gap-1 rounded-lg border p-1 dark:border-white/[0.06] light:border-black/[0.06] dark:bg-black/30 light:bg-white/40"
                          >
                            {(["http", "stdio"] as McpTransport[]).map((val) => (
                              <ToggleGroupItem
                                key={val}
                                value={val}
                                className={cn(
                                  "h-7 rounded-md px-3 text-[10px] font-mono uppercase tracking-tight transition-colors",
                                  draft.transport === val
                                    ? "bg-[#ffb400] light:bg-[#d49600] text-black light:text-white aria-pressed:bg-[#ffb400] light:aria-pressed:bg-[#d49600] hover:bg-[#ffb400] hover:text-black"
                                    : "dark:text-[#808080] light:text-[#808080] hover:bg-transparent hover:dark:text-white hover:light:text-black",
                                )}
                              >
                                {val}
                              </ToggleGroupItem>
                            ))}
                          </ToggleGroup>
                          {draft.transport !== "stdio" ? (
                            <Input
                              value={draft.url}
                              onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                              placeholder="https://host.example/mcp"
                              className={cn(inputCls, "mt-2")}
                            />
                          ) : (
                            <Input
                              value={draft.command}
                              onChange={(e) => setDraft((d) => ({ ...d, command: e.target.value }))}
                              placeholder="npx -y @modelcontextprotocol/server-filesystem ./"
                              className={cn(inputCls, "mt-2")}
                            />
                          )}
                          {draft.transport === "stdio" && (
                            <p data-slot="mcp-stdio-note" className="mt-1.5 text-[11px] dark:text-[#808080] light:text-[#707070]">
                              Stdio servers run a program on Leopard&apos;s server, so they only work when Leopard runs locally.
                            </p>
                          )}
                          {draft.transport !== "stdio" && (
                            <div className="mt-2">
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => setShowHeaders((s) => !s)}
                                className="h-auto gap-1 px-0 text-[10px] hover:bg-transparent font-mono uppercase tracking-tight transition-colors dark:text-[#606060] light:text-[#8a8a8a] hover:dark:text-white hover:light:text-black"
                              >
                                {showHeaders ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                                headers
                              </Button>
                              {showHeaders && (
                                <Textarea
                                  value={headerText()}
                                  onChange={(e) => setHeaderText(e.target.value)}
                                  rows={2}
                                  placeholder={'{"authorization": "Bearer …"}'}
                                  className={cn(inputCls, "mt-2 h-auto resize-none py-2 text-[11px]")}
                                />
                              )}
                            </div>
                          )}
                          <div className="mt-3 flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              onClick={() => {
                                setFormOpen(false);
                                resetDraft();
                              }}
                              className="h-8 rounded-lg px-3 text-[11px] font-mono uppercase tracking-tight transition-colors dark:text-[#8a8a8a] light:text-[#808080] hover:dark:text-white hover:light:text-black"
                            >
                              Cancel
                            </Button>
                            <Button
                              onClick={addServer}
                              disabled={!canSave}
                              className={cn(
                                "h-8 rounded-lg px-4 text-[11px] font-mono uppercase tracking-tight transition-colors",
                                canSave
                                  ? "bg-[#ffb400] light:bg-[#d49600] text-black light:text-white hover:brightness-110"
                                  : "cursor-not-allowed dark:bg-white/[0.04] light:bg-black/[0.04] dark:text-[#505050] light:text-[#b0b0b0]",
                              )}
                            >
                              Add server
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex h-14 shrink-0 items-center justify-between border-t px-5 dark:border-white/[0.07] light:border-black/[0.07]">
              <div className="flex items-center gap-3">
                <p className={cn(mono, "dark:text-[#505050] light:text-[#a0a0a0]")}>
                  {enabled} of {servers.length} enabled
                </p>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={exportJson}
                  className="h-auto px-0 text-[10px] hover:bg-transparent dark:hover:bg-transparent font-mono uppercase tracking-tight transition-colors dark:text-[#606060] light:text-[#8a8a8a] hover:dark:text-[#ffb400] hover:light:text-[#d49600]"
                >
                  export json
                </Button>
              </div>
              <Button
                variant="ghost"
                onClick={() => setFormOpen((o) => !o)}
                className="h-8 gap-1.5 rounded-lg border px-3.5 text-[11px] font-mono uppercase tracking-tight transition-colors dark:border-white/10 light:border-black/10 dark:bg-white/[0.06] light:bg-black/[0.05] dark:text-[#e5e5e5] light:text-[#262626] hover:dark:border-[#ffb400]/[0.4] hover:light:border-[#d49600]/[0.4]"
              >
                <PlusIcon className="size-3.5" />
                {formOpen ? "close form" : "add server"}
              </Button>
            </div>
    </>
  );
}

export function McpServerPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={cn(
          paper,
          "top-[12vh] flex max-h-[85dvh] w-[calc(100vw-2rem)] max-w-[960px] translate-y-0 flex-col gap-0 overflow-hidden rounded-2xl p-0 text-foreground ring-0 sm:max-h-[70vh] sm:w-[70vw] sm:max-w-[960px]",
          "dark:shadow-[0_24px_80px_rgba(0,0,0,0.6)] light:shadow-[0_24px_80px_rgba(0,0,0,0.25)]",
        )}
      >
        <PanelBody />
      </DialogContent>
    </Dialog>
  );
}
