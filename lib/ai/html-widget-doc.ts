// Builds the srcdoc for the sandboxed HTML widget: a CSP that blocks all network, Leopard's theme tokens, and a height reporter.

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; " +
  "font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";

const REPORTER =
  "<script>(()=>{const post=()=>parent.postMessage({leopardHtmlHeight:document.body.getBoundingClientRect().height},\"*\");" +
  "new ResizeObserver(post).observe(document.body);addEventListener(\"load\",post);post();})()</script>";

const safe = (value: string) => value.replace(/[<>{};]/g, "");

export function clampHtmlHeight(value: number): number {
  if (!Number.isFinite(value)) return 240;
  return Math.min(1200, Math.max(80, Math.ceil(value)));
}

export function buildHtmlWidgetDoc(html: string, vars: Record<string, string>, scheme: "light" | "dark"): string {
  const tokens = Object.entries(vars)
    .filter(([name]) => /^--[a-z0-9-]+$/i.test(name))
    .map(([name, value]) => `${name}: ${safe(value)};`)
    .join(" ");
  const style =
    `:root { ${tokens} color-scheme: ${scheme}; } ` +
    "html, body { margin: 0; background: transparent; color: var(--foreground); " +
    "font: 14px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; } body { padding: 12px; }";
  return (
    `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${CSP}">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><style>${style}</style></head>` +
    `<body>${html}${REPORTER}</body></html>`
  );
}
