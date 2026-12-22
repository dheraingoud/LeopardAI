// What the user sent: attachments, a quoted passage, the text, and inline editing.
"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Copy, Paperclip, PencilLine } from "lucide-react";
import { toast } from "sonner";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { useActiveChat } from "@/hooks/use-active-chat";
import { getMessageText } from "@/lib/chat/message-segments";
import type { ChatMessage } from "@/lib/types";
import {
  createDirectiveText,
  type DirectiveTextFormatter,
  type DirectiveTextSegment,
} from "../leopard/directive-text";
import { EditMessage } from "../leopard/edit-message";
import { ImageLightbox } from "../leopard/image-lightbox";
import { AFTER_MODEL_SWITCH_MS, MODEL_OPTIONS, copyText } from "./shared";

type FilePart = { url: string; filename?: string; mediaType?: string };

const mentionFormatter: DirectiveTextFormatter = {
  parse(text) {
    const segs: DirectiveTextSegment[] = [];
    let last = 0;
    for (const m of text.matchAll(/@(\S+)/g)) {
      if (m.index > last) segs.push({ kind: "text", text: text.slice(last, m.index) });
      segs.push({ kind: "mention", type: "chat", label: `@${m[1]}`, id: m[1] });
      last = m.index + m[0].length;
    }
    if (last < text.length) segs.push({ kind: "text", text: text.slice(last) });
    return segs;
  },
};
const UserText = createDirectiveText(mentionFormatter);

function splitQuote(text: string) {
  const lines = text.split("\n");
  const end = lines.findIndex((line) => !line.trimStart().startsWith("> "));
  const count = end < 0 ? lines.length : end;
  const quote = lines.slice(0, count).map((line) => line.trimStart().slice(2)).join("\n").trim();
  const blankAfter = count > 0 && lines[count]?.trim() === "" ? 1 : 0;
  return { quote, rest: lines.slice(count + blankAfter).join("\n") };
}

function Attachments({ files }: { files: FilePart[] }) {
  const [open, setOpen] = useState<{ src: string; alt: string } | null>(null);
  return (
    <div className="mb-2 flex max-w-[70%] flex-col items-end gap-1.5">
      {files.map((f, i) =>
        f.mediaType?.startsWith("image/") ? (
          <button
            key={i}
            type="button"
            aria-label={`View ${f.filename ?? "image"} full size`}
            onClick={() => setOpen({ src: f.url, alt: f.filename ?? "attachment" })}
            className="block cursor-zoom-in rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <img
              src={f.url}
              alt={f.filename ?? "attachment"}
              className="max-h-64 max-w-full rounded-2xl object-cover dark:border border-hairline"
            />
          </button>
        ) : (
          <a
            key={i}
            href={f.url}
            download={f.filename ?? "attachment"}
            aria-label={`Download ${f.filename ?? "file"}`}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] bg-fill text-foreground transition-colors hover:bg-fill-strong outline-none focus-visible:ring-1 focus-visible:ring-ring/40"
          >
            <Paperclip className="h-3.5 w-3.5 shrink-0 opacity-50" />
            <span className="max-w-56 truncate">{f.filename ?? "file"}</span>
          </a>
        ),
      )}
      {open && <ImageLightbox src={open.src} alt={open.alt} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function UserMessage({ message }: { message: ChatMessage }) {
  const chat = useActiveChat();
  const text = getMessageText(message);
  const files = message.parts.filter((p) => p.type === "file") as FilePart[];
  const { quote, rest } = splitQuote(text);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const copy = async () => {
    if (!(await copyText(text, "Copied to clipboard"))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const saveEdit = () => {
    const edited = draft.trim();
    setEditing(false);
    if (!edited || edited === text) return;
    setTimeout(() => {
      try {
        chat.editToComposer?.(message.id, edited);
      } catch {
        toast.error("Couldn't put the edited message back in the composer");
      }
    }, AFTER_MODEL_SWITCH_MS);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      tabIndex={0}
      role="article"
      aria-label="You"
      className="group flex justify-end py-3 outline-none focus-visible:ring-1 focus-visible:ring-ring/25 rounded-lg"
    >
      <div className="w-full max-w-[68ch] ml-auto flex flex-col items-end">
        {editing ? (
          <EditMessage
            className="w-full"
            value={draft}
            originalValue={text}
            discardedReplies={Math.max(
              0,
              chat.messages.length - chat.messages.findIndex((m) => m.id === message.id) - 1,
            )}
            onValueChange={setDraft}
            onSave={saveEdit}
            onCancel={() => setEditing(false)}
            models={MODEL_OPTIONS.map((o) => ({ id: o.id, label: o.label }))}
            currentModelId={chat.currentModelId}
            onModelChange={(id) => chat.setCurrentModel(id)}
          />
        ) : (
          <>
            {files.length > 0 && <Attachments files={files} />}
            {text.trim() && (
              <Bubble
                align="end"
                variant="muted"
                className="max-w-[70%] items-end gap-1.5 *:data-[slot=bubble-content]:bg-fill"
              >
                {quote && (
                  <blockquote className="max-w-full rounded-xl border-l-2 border-primary/40 bg-primary/5 px-3 py-1.5 text-[13px] leading-[1.55] text-soft">
                    {quote}
                  </blockquote>
                )}
                {rest.trim() && (
                  <BubbleContent className="rounded-2xl border-0 px-4 py-2.5">
                    <p className="text-[15px] leading-[1.65] whitespace-pre-wrap break-words text-foreground">
                      <UserText text={rest} />
                    </p>
                  </BubbleContent>
                )}
              </Bubble>
            )}
          </>
        )}
        <div className="flex items-center justify-end gap-1 mt-2 action-reveal">
          <Button
            variant="ghost"
            size="xs"
            onClick={copy}
            aria-label="Copy message"
            className="h-auto gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono text-muted-foreground hover:text-foreground hover:bg-wash transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring/40"
          >
            {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setDraft(text);
              setEditing(true);
            }}
            aria-label="Edit message"
            className="h-auto gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono text-muted-foreground hover:text-brand hover:bg-primary/5 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring/40"
          >
            <PencilLine className="h-3 w-3" /> Edit
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
