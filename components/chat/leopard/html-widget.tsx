// Sandboxed HTML widget: the model's HTML runs in an opaque-origin iframe with no network, sized by its own height reports.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { buildHtmlWidgetDoc, clampHtmlHeight } from "@/lib/ai/html-widget-doc";
import type { WidgetSpec } from "@/lib/ai/widget-schema";
import { paper, mono } from "./surfaces";

const TOKENS = [
  "--background", "--foreground", "--card", "--card-foreground", "--muted", "--muted-foreground",
  "--primary", "--primary-foreground", "--accent", "--accent-foreground", "--border", "--radius",
  "--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5",
];

type Theme = { vars: Record<string, string>; scheme: "light" | "dark" };

function readTheme(): Theme {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const vars = Object.fromEntries(TOKENS.map((name) => [name, style.getPropertyValue(name).trim()]).filter(([, v]) => v));
  return { vars, scheme: root.classList.contains("light") ? "light" : "dark" };
}

export function HtmlWidget({ html, title, height }: Extract<WidgetSpec, { _type: "html" }>) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [theme, setTheme] = useState<Theme | null>(null);
  const [shown, setShown] = useState(html);
  const [size, setSize] = useState(clampHtmlHeight(height ?? 240));

  useEffect(() => {
    setTheme(readTheme());
    const observer = new MutationObserver(() => setTheme(readTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setShown(html), 400);
    return () => clearTimeout(timer);
  }, [html]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const reported = (event.data as { leopardHtmlHeight?: unknown } | null)?.leopardHtmlHeight;
      if (typeof reported === "number") setSize(clampHtmlHeight(reported));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const doc = useMemo(() => (theme ? buildHtmlWidgetDoc(shown, theme.vars, theme.scheme) : null), [shown, theme]);

  return (
    <figure className="my-2">
      {doc ? (
        <iframe
          ref={frame}
          title={title ?? "HTML widget"}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={doc}
          className={cn(paper, "block w-full rounded-xl border-0")}
          style={{ height: size, colorScheme: theme?.scheme }}
        />
      ) : (
        <div className={cn(paper, "animate-pulse rounded-xl")} style={{ height: size }} />
      )}
      {title ? <figcaption className={cn(mono, "text-muted-foreground mt-1 text-[11px]")}>{title}</figcaption> : null}
    </figure>
  );
}
