"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Loader2, FileText, Copy, Check, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useActiveChat, type UIArtifact } from "@/hooks/use-active-chat";
import { useSidebar } from "@/hooks/sidebar-context";
import { Surface } from "@/components/ui/surface";
import { FileTree, type FileTreeNode } from "@/components/chat/leopard/file-tree";
import { useShikiHtml } from "@/components/chat/leopard/primitives/shiki-highlighter";
import { artifactView, buildArtifactPreviewDoc } from "@/lib/artifacts/view";
import type { ArtifactKind } from "@/lib/types";

// ArtifactPanel — side panel for createDocument artifacts, in black and white.
// Writing renders as markdown and everything else as numbered code; HTML and
// SVG also get a Preview tab that runs the page in an opaque-origin iframe.
// When the chat holds ≥2 documents (or the open title is path-like), a
// FileTree of the chat's documents sits under the header.
const KIND_LABEL: Record<ArtifactKind, string> = {
  text: "Document",
  code: "Code",
  sheet: "Sheet",
  image: "Image",
  file: "File",
};

type DocPart = {
  type: string;
  state?: string;
  output?: { id: string; title: string; kind: ArtifactKind };
};

function isPathLike(title: string): boolean {
  return title.includes("/") || title.includes("\\");
}

// Build tree nodes from document titles, splitting path-like titles into
// folder segments. Folders sort before files; input order kept otherwise.
function buildTreeNodes(docs: { id: string; title: string }[]): FileTreeNode[] {
  const nodes: FileTreeNode[] = [];
  const folders = new Set<string>();
  docs.forEach((doc, n) => {
    const same = docs.filter((d) => d.title === doc.title);
    const version = same.length > 1 ? ` · v${docs.slice(0, n + 1).filter((d) => d.title === doc.title).length}` : "";
    const segs = doc.title.split(/[\\/]/).filter(Boolean);
    segs.forEach((seg, i) => {
      const path = segs.slice(0, i + 1).join("/");
      const isFile = i === segs.length - 1;
      if (isFile) {
        nodes.push({ path: `${path}#${doc.id}`, name: `${seg}${version}`, depth: i, kind: "file" });
      } else if (!folders.has(path)) {
        folders.add(path);
        nodes.push({ path, name: seg, depth: i, kind: "folder" });
      }
    });
  });
  return nodes;
}

export function ArtifactPanel() {
  const { artifact, setArtifact, messages } = useActiveChat();
  // Operator 2026-09-04: opening an artifact auto-collapses the sidebar so
  // the panel gets real width (chat shifts left, artifact on the right);
  // closing restores the user's previous sidebar state.
  const { autoCollapse, restoreCollapse } = useSidebar();
  const openNow = artifact?.isVisible === true;
  useEffect(() => {
    if (!openNow) return;
    autoCollapse();
    return () => restoreCollapse();
    // autoCollapse/restoreCollapse are stable callbacks from the layout.
  }, [openNow, autoCollapse, restoreCollapse]);

  // Rehydrate reopened artifacts from Convex (seeded content:"" + status:"idle"
  // by the DocumentCard click in message.tsx). Skipped during live streams and
  // once content is present.
  const reopenId =
    artifact?.status === "idle" && !artifact.content
      ? artifact.documentId
      : undefined;
  const fetched = useQuery(
    api.documents.getLatest,
    reopenId ? { id: reopenId } : "skip",
  );
  useEffect(() => {
    if (fetched && artifact && !artifact.content && artifact.status === "idle") {
      setArtifact({
        ...artifact,
        content: fetched.content ?? "",
        title: artifact.title || fetched.title || "Untitled",
      });
    }
  }, [fetched, artifact, setArtifact]);

  // Documents created in this chat, from tool-createDocument parts.
  const chatDocs = useMemo(() => {
    const seen = new Set<string>();
    const docs: { id: string; title: string; kind: ArtifactKind }[] = [];
    for (const m of messages) {
      for (const p of m.parts as DocPart[]) {
        if (p.type === "tool-createDocument" && p.output && !seen.has(p.output.id)) {
          seen.add(p.output.id);
          docs.push(p.output);
        }
      }
    }
    return docs;
  }, [messages]);

  const open = artifact?.isVisible === true;

  const handleClose = () => {
    setArtifact(null);
  };

  const showTree =
    !!artifact && (chatDocs.length >= 2 || isPathLike(artifact.title));
  const treeNodes = useMemo(
    () => (showTree ? buildTreeNodes(chatDocs) : []),
    [showTree, chatDocs],
  );

  return (
    <AnimatePresence>
      {open && artifact ? (
        <Surface
          key="artifact-panel"
          blur={20}
          radius={20}
          saturation={1}
          chroma={0}
          // Split canvas: ≥md the panel sits in-flow beside the transcript
          // (flex row in chat-shell → transcript shrinks, ChatGPT-canvas
          // style; the sidebar auto-collapses to make room); below md it
          // stays an absolute overlay.
          className="absolute inset-y-3 right-3 z-20 w-[min(472px,calc(100vw-1.5rem))] md:static md:z-auto md:my-3 md:ml-0 md:mr-3 md:h-auto md:w-[480px] md:shrink-0"
        >
          <motion.aside
            initial={{ scale: 0.985, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.985, opacity: 0, y: 8 }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
            // a11y (audit 2026-10-10): the side panel is a complementary
            // region — screen readers navigate by landmark; an anonymous
            // aside reads as content inline with the transcript.
            aria-label={`Artifact: ${artifact.title}`}
            className="flex h-full flex-col overflow-hidden rounded-[20px] border dark:border-white/[0.14] dark:bg-black light:border-black/[0.12] light:bg-white"
          >
            <ArtifactDocument
              key={artifact.documentId}
              artifact={artifact}
              onClose={handleClose}
              tree={showTree && (
              <div className="shrink-0 border-b px-3 py-2 dark:border-white/[0.08] light:border-black/[0.08]">
                <FileTree
                  className="max-w-none rounded-xl p-2"
                  nodes={treeNodes}
                  visibleCount={8}
                  label="documents"
                  activePath={`${artifact.title.split(/[\\/]/).filter(Boolean).join("/")}#${artifact.documentId}`}
                  onFileClick={(node) => {
                    const id = node.path.split("#").pop()!;
                    const doc = chatDocs.find((d) => d.id === id);
                    if (doc && doc.id !== artifact.documentId) {
                      setArtifact({
                        documentId: doc.id,
                        title: doc.title,
                        kind: doc.kind,
                        content: "",
                        status: "idle",
                        isVisible: true,
                      });
                    }
                  }}
                />
              </div>
              )}
            />
          </motion.aside>
        </Surface>
      ) : null}
    </AnimatePresence>
  );
}

function ArtifactDocument({
  artifact,
  tree,
  onClose,
}: {
  artifact: UIArtifact;
  tree: React.ReactNode;
  onClose: () => void;
}) {
  const isStreaming = artifact.status === "streaming";
  const view = artifactView(artifact);
  const [tab, setTab] = useState<"code" | "preview">("preview");
  const [previewTick, setPreviewTick] = useState(0);
  const previewing = view.previewable && !isStreaming && !!artifact.content.trim() && tab === "preview";
  return (
    <>
      <PanelHeader
        artifact={artifact}
        canPreviewKind={view.previewable}
        canPreview={view.previewable && !isStreaming && !!artifact.content.trim()}
        tab={previewing ? "preview" : "code"}
        onTab={setTab}
        onReload={() => setPreviewTick((t) => t + 1)}
        onClose={onClose}
      />
      {tree}
      {previewing ? (
        <iframe
          key={previewTick}
          title={`Preview of ${artifact.title || "the document"}`}
          sandbox="allow-scripts"
          srcDoc={buildArtifactPreviewDoc(artifact.title, artifact.content)}
          className="min-h-0 w-full flex-1 bg-white"
        />
      ) : (
        <PanelBody artifact={artifact} mode={view.mode} lang={view.lang} />
      )}
    </>
  );
}

const iconButton =
  "h-8 w-8 flex items-center justify-center rounded-lg shrink-0 outline-none transition-colors dark:text-white/45 light:text-black/45 hover:dark:text-white hover:light:text-black hover:dark:bg-white/[0.08] hover:light:bg-black/[0.05] focus-visible:ring-2 dark:focus-visible:ring-white/50 light:focus-visible:ring-black/40";

function PanelHeader({
  artifact,
  canPreviewKind,
  canPreview,
  tab,
  onTab,
  onReload,
  onClose,
}: {
  artifact: UIArtifact;
  canPreviewKind: boolean;
  canPreview: boolean;
  tab: "code" | "preview";
  onTab: (tab: "code" | "preview") => void;
  onReload: () => void;
  onClose: () => void;
}) {
  const isStreaming = artifact.status === "streaming";
  const kindLabel = canPreviewKind ? "Web page" : KIND_LABEL[artifact.kind];
  const lineCount = artifact.content.replace(/\n$/, "").split("\n").length;
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(artifact.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="flex items-center gap-1 pl-2 pr-2 py-2 border-b dark:border-white/[0.1] light:border-black/[0.1] shrink-0">
      <div className="flex min-w-0 flex-1 items-center gap-2.5 p-1.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg dark:bg-white/[0.07] dark:text-white/55 light:bg-black/[0.05] light:text-black/50">
          <FileText className="size-3.5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13.5px] font-medium dark:text-white light:text-black">{artifact.title || "Writing…"}</span>
          <span className="truncate text-[12px] dark:text-white/45 light:text-black/45">
            {isStreaming ? `${kindLabel} · writing` : `${kindLabel} · ${lineCount} ${lineCount === 1 ? "line" : "lines"}`}
          </span>
        </div>
      </div>
      {canPreview && (
        <ToggleGroup
          aria-label="View"
          value={[tab]}
          onValueChange={(value) => {
            if (value[0] === "code" || value[0] === "preview") onTab(value[0]);
          }}
          spacing={1}
          className="flex shrink-0 items-center gap-0.5 rounded-lg border p-0.5 dark:border-white/[0.14] light:border-black/[0.12]"
        >
          {(["preview", "code"] as const).map((t) => (
            <ToggleGroupItem
              key={t}
              value={t}
              aria-label={t === "preview" ? "Show the preview" : "Show the code"}
              className={`h-7 rounded-md px-2.5 text-[12px] font-medium outline-none transition-colors hover:bg-transparent aria-pressed:bg-transparent ${
                tab === t
                  ? "dark:bg-white dark:text-black light:bg-black light:text-white dark:aria-pressed:bg-white light:aria-pressed:bg-black dark:hover:text-black light:hover:text-white"
                  : "dark:text-white/55 light:text-black/55 hover:dark:text-white hover:light:text-black"
              }`}
            >
              {t === "preview" ? "Preview" : "Code"}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {canPreview && tab === "preview" && (
        <Button type="button" variant="ghost" size="icon" onClick={onReload} aria-label="Reload the preview" className={iconButton}>
          <RotateCw className="h-3.5 w-3.5" />
        </Button>
      )}
      {artifact.content && (
        <Button type="button" variant="ghost" size="icon" onClick={copy} aria-label="Copy the document" className={iconButton}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </Button>
      )}
      <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close panel" className={iconButton}>
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}

const quiet = "dark:text-white/50 light:text-black/50";

function PanelNote({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="flex-1 flex items-center justify-center px-8 text-center">
      <div className="space-y-2">
        <FileText className={`h-5 w-5 mx-auto ${quiet}`} />
        <p className={`text-sm font-body ${quiet}`}>{title}</p>
        {detail && <p className="text-xs dark:text-white/35 light:text-black/40">{detail}</p>}
      </div>
    </div>
  );
}

function PanelBody({ artifact, mode, lang }: { artifact: UIArtifact; mode: "markdown" | "code"; lang: string }) {
  const isStreaming = artifact.status === "streaming";

  if (artifact.kind === "image") {
    const src = artifact.content.trim();
    if (/^(data:image\/|https:\/\/)/.test(src)) {
      return (
        <div className="flex-1 min-h-0 overflow-auto p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={artifact.title} className="mx-auto max-w-full" />
        </div>
      );
    }
    return <PanelNote title="This image can't be shown here." />;
  }

  if (!artifact.content && isStreaming) {
    return (
      <div className="flex-1 flex items-center justify-center px-8">
        <div className={`flex items-center gap-2 text-sm ${quiet}`}>
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Writing…
        </div>
      </div>
    );
  }

  if (!artifact.content) {
    return (
      <PanelNote
        title="This document came back empty."
        detail="The turn may have been interrupted before any content was written."
      />
    );
  }

  if (mode === "code") return <CodeView text={artifact.content} lang={lang} streaming={isStreaming} />;

  return (
    <div className="flex-1 overflow-y-auto px-5 py-6 min-h-0">
      <div className="markdown-body artifact-mono text-[15px] leading-[1.75] dark:text-[#e6e6e6] light:text-[#1a1a1a]">
        {/* Same allow-list as the transcript (audit 2026-10-09): no
            javascript:/data: hrefs from model output. */}
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          urlTransform={(u) => (/^(https?:|mailto:)/i.test(u) ? u : "")}
        >
          {artifact.content}
        </ReactMarkdown>
        {isStreaming && (
          <span className="inline-block w-1.5 h-4 bg-current ml-0.5 align-text-bottom animate-pulse" />
        )}
      </div>
    </div>
  );
}

function CodeView({ text, lang, streaming }: { text: string; lang: string; streaming: boolean }) {
  const html = useShikiHtml(lang, text, streaming, "mono");
  const lines = text.replace(/\n$/, "").split("\n");
  return (
    <div className="markdown-body artifact-mono min-h-0 flex-1 overflow-auto">
      <div className="cb-body cb-numbered" style={{ "--cb-gutter": `${String(lines.length).length}ch` } as CSSProperties}>
        {html ? (
          <div dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <pre className="cb-plain">
            <code>
              {lines.map((line, i) => (
                <span className="line" key={i}>{line}</span>
              ))}
            </code>
          </pre>
        )}
      </div>
    </div>
  );
}
