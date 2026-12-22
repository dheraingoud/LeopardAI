"use client";

import { useMemo } from "react";
import { useUser } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { MessageSquareIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { floating } from "./leopard/surfaces";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";

/**
 * @-mention popover (leopard). Offers recent chat titles
 * (max 8) from the same Convex source the sidebar uses (api.chats.list, ordered
 * desc by updatedAt). Selecting one applies `applyMention` (composer.tsx) —
 * plain-text insertion, no backend change. Pure presentational; the parent owns
 * input, open state, active index, and keyboard handling.
 */

const MAX_TITLES = 8;

/** Recent chat titles (newest first), read from api.chats.list. */
export function useRecentChatTitles(): string[] {
  const { user } = useUser();
  const userId = user?.id ?? (BYPASS_CLERK ? DEV_USER_ID : null);
  const chats = useQuery(api.chats.list, userId ? { userId } : "skip");
  return useMemo(() => {
    if (!chats) return [];
    return chats
      .slice(0, MAX_TITLES)
      .map((c) => c.title)
      .filter((t): t is string => Boolean(t && t.trim().length > 0));
  }, [chats]);
}

export function MentionMenu({
  titles,
  activeIndex,
  onSelect,
}: {
  titles: readonly string[];
  activeIndex: number;
  onSelect: (title: string) => void;
}) {
  return (
    <div
      data-slot="mention-menu"
      className={cn(
        // Share the kit's floating surface (glass + hairline + elevation) so
        // the mention menu matches the slash menu it sits beside.
        floating,
        "absolute bottom-full start-0 z-30 mb-2 w-full max-h-[36dvh] overflow-y-auto sm:w-64 rounded-2xl",
        "flex max-h-72 flex-col overflow-y-auto p-1.5",
      )}
      role="listbox"
      aria-label="Chats"
    >
      {titles.length === 0 ? (
        <div className="flex items-center gap-2 px-2 py-2">
          <MessageSquareIcon className="size-3 text-muted-foreground" />
          <span className="font-mono text-[11px] text-muted-foreground">
            No chats yet
          </span>
        </div>
      ) : (
        titles.map((title, i) => {
          const active = i === activeIndex;
          return (
            <button
              // key on index+title (audit 2026-10-10): two chats sharing a
              // title produced duplicate keys + wrong selection.
              key={`${i}-${title}`}
              type="button"
              role="option"
              aria-selected={active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onSelect(title)}
              className={cn(
                "flex w-full items-center gap-2 rounded-[6px] px-2 py-2 text-start transition-colors",
                active
                  ? "bg-fill"
                  : "hover:bg-wash",
              )}
            >
              <span
                className={cn(
                  "w-[2px] shrink-0 rounded-full bg-primary transition-opacity",
                  active ? "opacity-100" : "opacity-0",
                )}
              />
              <MessageSquareIcon
                className={cn(
                  "size-3.5 shrink-0",
                  active
                    ? "text-brand"
                    : "text-muted-foreground",
                )}
              />
              <span
                className={cn(
                  "truncate text-[13px] text-foreground",
                  active &&
                    "text-brand",
                )}
              >
                {title}
              </span>
            </button>
          );
        })
      )}
    </div>
  );
}