"use client";

// The user's MCP servers from Convex, with the writes the servers panel needs. Header values never come back;
// rows carry only header names. Moves any servers still stored in their prefs into the mcpServers table once.
// test() asks /api/mcp/check to connect for real; the stored result comes back on the row. signIn() opens the
// server's own sign-in page in a popup; the callback stores the tokens and the row turns signedIn.
// useMcpPrompts() lists the prompts of the servers that are on and last checked fine, for the / menu.
import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useUserId } from "@/hooks/use-user-prefs";
import type { McpServerInput } from "@/lib/mcp/format";
import type { McpCheck } from "@/lib/mcp/probe";
import type { SlashPrompt } from "@/lib/slash-matches";

export type McpServerRow = McpServerInput & {
  _id: Id<"mcpServers">;
  headerNames: string[];
  enabled: boolean;
  check?: McpCheck;
  disabledTools?: string[];
  autoApproveTools?: string[];
  signedIn: boolean;
};

export function useMcpServers() {
  const userId = useUserId();
  const rows = useQuery(api.mcpServers.listMine, userId ? { userId } : "skip");
  const saveRow = useMutation(api.mcpServers.save);
  const setEnabledRow = useMutation(api.mcpServers.setEnabled);
  const removeRow = useMutation(api.mcpServers.remove);
  const toolPrefsRow = useMutation(api.mcpServers.setToolPrefs);
  const signOutRow = useMutation(api.mcpServers.signOut);
  const importLegacy = useMutation(api.mcpServers.importLegacy);
  const imported = useRef(false);

  useEffect(() => {
    if (!userId || imported.current) return;
    imported.current = true;
    void importLegacy({ userId }).catch(() => {
      imported.current = false;
    });
  }, [userId, importLegacy]);

  const need = () => {
    if (!userId) throw new Error("Sign in to save MCP servers.");
    return userId;
  };

  return {
    servers: (rows ?? []) as McpServerRow[],
    loaded: rows !== undefined,
    save: (server: McpServerInput & { id?: Id<"mcpServers">; enabled?: boolean }) => saveRow({ userId: need(), ...server }),
    setEnabled: (id: Id<"mcpServers">, enabled: boolean) => setEnabledRow({ userId: need(), id, enabled }),
    remove: (id: Id<"mcpServers">) => removeRow({ userId: need(), id }),
    setToolPrefs: (id: Id<"mcpServers">, tool: string, prefs: { enabled?: boolean; autoApprove?: boolean }) =>
      toolPrefsRow({ userId: need(), id, tool, ...prefs }),
    signOut: (id: Id<"mcpServers">) => signOutRow({ userId: need(), id }),
    signIn: async (id: Id<"mcpServers">): Promise<void> => {
      const popup = window.open("", "_blank", "popup,width=520,height=680");
      if (popup) popup.opener = null;
      const res = await fetch("/api/mcp/oauth/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || typeof body.url !== "string") {
        popup?.close();
        if (!res.ok) throw new Error(body.error ?? "Leopard couldn't start the sign-in.");
        return;
      }
      if (popup) popup.location.href = body.url;
      else window.location.assign(body.url);
    },
    test: async (id: Id<"mcpServers">): Promise<McpCheck> => {
      const res = await fetch("/api/mcp/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Leopard couldn't check that server.");
      return body as McpCheck;
    },
  };
}

export function useMcpPrompts(): SlashPrompt[] {
  const userId = useUserId();
  const rows = useQuery(api.mcpServers.listMine, userId ? { userId } : "skip") as McpServerRow[] | undefined;
  return useMemo(
    () =>
      (rows ?? [])
        .filter((r) => r.enabled && r.check?.status === "ok")
        .flatMap((r) => (r.check?.prompts ?? []).map((p) => ({ server: r.name, name: p.name, description: p.description }))),
    [rows],
  );
}
