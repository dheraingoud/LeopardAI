// The card for a document the reply wrote: open it beside the chat, preview it, or download it.
"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { Code, Download, Eye, FileText, ImageIcon, Table, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/convex/_generated/api";
import { useActiveChat } from "@/hooks/use-active-chat";
import { documentCardStatus } from "@/lib/tools/parts";
import type { ArtifactKind } from "@/lib/types";
import { ArtifactCard } from "../leopard/artifact-card";
import { StoppedChip } from "./stopped-chip";

type DocToolOutput = {
  id: string;
  title: string;
  kind: ArtifactKind;
  content?: string;
};
export type DocToolPart = {
  type: "tool-createDocument";
  state: string;
  input?: Partial<DocToolOutput> & { isUpdate?: boolean };
  output?: DocToolOutput;
};

const KIND_ICON: Record<ArtifactKind, typeof FileText> = {
  text: FileText,
  code: Code,
  sheet: Table,
  image: ImageIcon,
  file: FileText,
};

function mimeForFilename(filename: string): string {
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  const map: Record<string, string> = {
    md: "text/markdown",
    txt: "text/plain",
    json: "application/json",
    csv: "text/csv",
    yaml: "text/yaml",
    yml: "text/yaml",
    toml: "text/plain",
    py: "text/x-python",
    js: "text/javascript",
    mjs: "text/javascript",
    ts: "text/plain",
    tsx: "text/plain",
    jsx: "text/plain",
    html: "text/html",
    htm: "text/html",
    css: "text/css",
    xml: "application/xml",
    svg: "image/svg+xml",
  };
  return map[ext] ?? "text/plain";
}

export function downloadFile(filename: string, content: string): void {
  if (!content) return;
  const blob = new Blob([content], { type: mimeForFilename(filename) });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.split("/").pop() ?? filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function extensionOf(filename: string): string {
  const ext = (filename.split(".").pop() ?? "").trim();
  return ext ? ext.toUpperCase() : "";
}

export function DocumentCard({ part, live }: { part: DocToolPart; live: boolean }) {
  const { setArtifact } = useActiveChat();
  const [previewOpen, setPreviewOpen] = useState(false);
  const docId = part.output?.id;
  const fetched = useQuery(api.documents.getLatest, docId ? { id: docId } : "skip");
  const content = fetched?.content ?? "";

  const status = documentCardStatus(part.state, live);
  if (status === "hidden") return null;
  if (status !== "ready" || !part.output) {
    if (status === "declined" || !live) {
      return (
        <StoppedChip
          reason={status === "declined" ? "declined" : "interrupted"}
          name={part.input?.title ?? "document"}
        />
      );
    }
    return (
      <ArtifactCard
        className="mt-3"
        title={part.input?.title ?? "document"}
        meta=""
        generating
        words={0}
      />
    );
  }

  const { id, title, kind } = part.output;
  const Icon = KIND_ICON[kind] ?? FileText;
  const extLabel = extensionOf(title) || kind;

  const handleOpen = () => {
    setArtifact({
      documentId: id,
      title,
      kind,
      content: "",
      status: "idle",
      isVisible: true,
    });
  };

  return (
    <>
      <div className="group/card mt-3 w-full sm:max-w-sm overflow-hidden rounded-lg border border-hairline bg-wash transition-colors">
        <ArtifactCard
          title={title || "Untitled"}
          meta={`${extLabel} · ${content ? `${(content.length / 1024).toFixed(1)} KB` : "created"}`}
          onClick={handleOpen}
          className="max-w-none rounded-none border-0"
        />

        <div className="flex items-center gap-1 border-t px-2.5 py-1.5 border-hairline">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setPreviewOpen(true)}
            disabled={!content}
            className="h-auto gap-1.5 rounded-md px-2 py-1 text-[11px] font-mono text-muted-foreground hover:text-foreground hover:bg-fill disabled:opacity-40 transition-colors"
          >
            <Eye className="h-3 w-3" /> Preview
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => downloadFile(title || "file", content)}
            disabled={!content}
            className="h-auto gap-1.5 rounded-md px-2 py-1 text-[11px] font-mono text-muted-foreground hover:text-brand hover:bg-primary/5 disabled:opacity-40 transition-colors"
          >
            <Download className="h-3 w-3" /> Download
          </Button>
        </div>
      </div>

      <Dialog open={previewOpen && !!content} onOpenChange={setPreviewOpen}>
          <DialogContent
            showCloseButton={false}
            className="flex max-h-[80vh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-2xl border p-0 text-foreground ring-0 border-border bg-popover shadow-2xl sm:max-w-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3 border-hairline">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10">
                  <Icon className="h-3.5 w-3.5 text-brand" />
                </span>
                <div className="min-w-0">
                  <DialogTitle className="truncate text-sm font-body font-medium text-foreground">
                    {title || "Untitled"}
                  </DialogTitle>
                  <span className="text-[10px] font-mono uppercase tracking-tighter text-muted-foreground">
                    {extLabel} · {content.length.toLocaleString()} chars
                  </span>
                </div>
              </div>
              <DialogClose
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Close preview"
                    className="shrink-0 rounded-lg text-muted-foreground hover:text-foreground hover:bg-fill transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  />
                }
              >
                <XIcon className="h-4 w-4" />
              </DialogClose>
            </div>
            <pre className="flex-1 overflow-auto whitespace-pre-wrap break-words px-5 py-4 text-[13px] leading-[1.6] font-mono text-foreground">
              {content}
            </pre>
          </DialogContent>
      </Dialog>
    </>
  );
}
