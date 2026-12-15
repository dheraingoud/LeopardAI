"use client";

// The user's MCP servers from Convex, with the writes the servers panel needs. Header values never come back;
// rows carry only header names. Moves any servers still stored in their prefs into the mcpServers table once.
import { useEffect, useRef } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useUserId } from "@/hooks/use-user-prefs";
import type { McpServerInput } from "@/lib/mcp/format";

export type McpServerRow = McpServerInput & { _id: Id<"mcpServers">; headerNames: string[]; enabled: boolean };

export function useMcpServers() {
  const userId = useUserId();
  const rows = useQuery(api.mcpServers.listMine, userId ? { userId } : "skip");
  const saveRow = useMutation(api.mcpServers.save);
  const setEnabledRow = useMutation(api.mcpServers.setEnabled);
  const removeRow = useMutation(api.mcpServers.remove);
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
  };
}
