// Something the reply built rather than wrote: a document card, a generated interface, or a widget.
"use client";

import type { ReactNode } from "react";
import { generativeUiNode } from "@/lib/ai/generative-ui-tree";
import { liveSpec } from "@/lib/ai/surface-patch";
import { fixJson } from "@/lib/fix-json";
import type { ChatMessage } from "@/lib/types";
import { LeopardGenerativeUI } from "../leopard/generative-ui/renderer";
import { WidgetRenderer, specReady } from "../leopard/widget-renderer";
import { DocumentCard, type DocToolPart } from "./document-card";

function parseSpec(input: unknown): object | null {
  if (typeof input !== "string") return input && typeof input === "object" ? input : null;
  for (const read of [() => JSON.parse(input), () => JSON.parse(fixJson(input)[0])]) {
    try {
      const spec: unknown = read();
      return spec && typeof spec === "object" ? spec : null;
    } catch {}
  }
  return null;
}

function content(part: ChatMessage["parts"][number], live: boolean, messages: ChatMessage[]): ReactNode {
  const { type, state, input } = part as { type: string; state?: string; input?: unknown };
  if (state === "output-error" || state === "interrupted") return null;
  if (type === "tool-createDocument") return <DocumentCard part={part as unknown as DocToolPart} live={live} />;
  if (type === "tool-presentUI") {
    const node = generativeUiNode(input);
    return node ? <LeopardGenerativeUI node={liveSpec(node, messages)} /> : null;
  }
  if (type !== "tool-renderWidget") return null;
  const spec = parseSpec(input);
  if (!spec || (!live && !specReady(spec as never))) return null;
  return <WidgetRenderer spec={liveSpec(spec, messages) as never} />;
}

export function Surface({
  part,
  live,
  messages,
}: {
  part: ChatMessage["parts"][number];
  live: boolean;
  messages: ChatMessage[];
}) {
  const drawn = content(part, live, messages);
  return drawn && <div className="my-3">{drawn}</div>;
}
