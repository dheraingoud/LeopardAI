// The row under a finished reply: copy, vote, retry, export, read aloud, and earlier versions of the reply.
"use client";

import { useEffect, useState } from "react";
import { EllipsisIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useActiveChat } from "@/hooks/use-active-chat";
import { plainText } from "@/lib/chat/message-segments";
import type { ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FeedbackDialog } from "../leopard/feedback-dialog";
import { MessageActions } from "../leopard/message-actions";
import { MessageBranches } from "../leopard/message-branches";
import { ReadAloudButton } from "../leopard/read-aloud";
import { RegenerateMenu } from "../leopard/regenerate-menu";
import { ghostButton } from "../leopard/surfaces";
import { downloadFile } from "./document-card";
import { AFTER_MODEL_SWITCH_MS, MODEL_OPTIONS, copyText } from "./shared";

const REASONS = ["Inaccurate", "Unhelpful", "Too long", "Wrong tone"];

function MoreMenu({ text }: { text: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="More response actions"
            className={cn(ghostButton, "size-7")}
          />
        }
      >
        <EllipsisIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem
          onClick={() => {
            downloadFile("leopard-response.md", text);
            toast.success("Exported as .md");
          }}
        >
          Export as .md
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void copyText(text, "Copied as Markdown")}>
          Copy as Markdown
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void copyText(plainText(text), "Copied as plain text")}>
          Copy as plain text
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Feedback({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (reasons: string[], note: string) => void }) {
  const [reasons, setReasons] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return (
    <FeedbackDialog
      reasons={REASONS}
      selected={reasons}
      note={note}
      sent={sent}
      onToggleReason={(r) =>
        setReasons((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]))
      }
      onNoteChange={setNote}
      onCancel={onCancel}
      onSubmit={() => {
        onSubmit(reasons, note);
        setSent(true);
        setTimeout(onCancel, 1400);
      }}
    />
  );
}

export function AssistantActions({
  message,
  text,
  siblings,
  branch,
  onBranchChange,
}: {
  message: ChatMessage;
  text: string;
  siblings: string[];
  branch: number | null;
  onBranchChange: (index: number) => void;
}) {
  const chat = useActiveChat();
  const saved = chat.votesByMessage.get(message.id)?.value;
  const [picked, setVote] = useState<"up" | "down" | null>();
  const vote = picked === undefined ? (saved === "up" || saved === "down" ? saved : null) : picked;
  const [copied, setCopied] = useState(false);
  const [panel, setPanel] = useState<"retry" | "feedback" | null>(null);

  const regenerate = () => {
    try {
      window.dispatchEvent(
        new CustomEvent("leopard:regen-ghost", { detail: { id: message.id, message } }),
      );
      chat.regenerateMessage(message.id);
    } catch {
      toast.error("Couldn't regenerate");
    }
  };

  const regenerateWith = (modelId: string) => {
    setPanel(null);
    if (modelId === chat.currentModelId) return regenerate();
    chat.setCurrentModel(modelId);
    setTimeout(regenerate, AFTER_MODEL_SWITCH_MS);
  };

  const react = (next: "up" | "down" | null) => {
    if (next === vote) return;
    if (next === "down") return setPanel("feedback");
    chat.setMessageFeedback(message.id, next);
    setVote(next);
    setPanel(null);
    if (next === "up") toast.success("Marked as helpful");
  };

  return (
    <div className="mt-3 action-reveal">
      <div className="flex items-center gap-1">
        <MessageActions
          copied={copied}
          reaction={vote}
          regenerating={chat.status === "submitted" || chat.status === "streaming"}
          onCopy={async () => {
            if (!(await copyText(text, "Copied to clipboard"))) return;
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          onReactionChange={react}
          onRegenerate={regenerate}
          regenerateMenu={
            <RegenerateMenu
              options={MODEL_OPTIONS}
              open={panel === "retry"}
              currentId={chat.currentModelId}
              onOpenChange={(open) => setPanel(open ? "retry" : null)}
              onRetry={regenerate}
              onPick={regenerateWith}
            />
          }
          moreMenu={<MoreMenu text={text} />}
        />
        <ReadAloudButton text={text} />
      </div>
      {siblings.length > 0 && (
        <MessageBranches
          className="mt-2"
          variants={[...siblings, text]}
          index={branch ?? siblings.length}
          onIndexChange={onBranchChange}
        />
      )}
      {panel === "feedback" && (
        <Feedback
          onCancel={() => setPanel(null)}
          onSubmit={(reasons, note) => {
            chat.setMessageFeedback(message.id, "down", reasons, note);
            setVote("down");
            toast.success("Marked — we'll improve the next reply");
          }}
        />
      )}
    </div>
  );
}
