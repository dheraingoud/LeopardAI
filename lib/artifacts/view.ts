// Picks how the artifact panel shows a document (reading view or code view, and whether it can be previewed)
// and builds the sandboxed page for the HTML and SVG preview.
import type { ArtifactKind } from "@/lib/types";

export type ArtifactView = { mode: "markdown" | "code"; lang: string; previewable: boolean };

const LANG_BY_EXT: Record<string, string> = {
  md: "markdown", mdx: "mdx", markdown: "markdown", txt: "plaintext", text: "plaintext",
  html: "html", htm: "html", svg: "xml", xml: "xml", css: "css",
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx", ts: "typescript", tsx: "tsx",
  json: "json", jsonc: "jsonc", yaml: "yaml", yml: "yaml", toml: "toml", ini: "ini",
  py: "python", sh: "bash", bash: "bash", zsh: "bash", ps1: "powershell", bat: "bat",
  go: "go", rs: "rust", c: "c", h: "c", cpp: "cpp", cc: "cpp", hpp: "cpp", cs: "csharp",
  java: "java", kt: "kotlin", rb: "ruby", php: "php", sql: "sql", graphql: "graphql",
  vue: "vue", svelte: "svelte", diff: "diff", patch: "diff", dockerfile: "dockerfile",
};

const READING = new Set(["markdown", "mdx"]);

function extension(title: string): string {
  const name = title.trim().split(/[\\/]/).pop() ?? "";
  if (/^dockerfile$/i.test(name)) return "dockerfile";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function sniffsAsPage(content: string): boolean {
  const head = content.trimStart().slice(0, 200).toLowerCase();
  return head.startsWith("<!doctype html") || head.startsWith("<html") || head.startsWith("<svg");
}

export function artifactView({ title, kind, content }: { title: string; kind: ArtifactKind; content: string }): ArtifactView {
  const ext = extension(title);
  const previewable = ext === "html" || ext === "htm" || ext === "svg" || sniffsAsPage(content);
  const lang = LANG_BY_EXT[ext] ?? (previewable ? "html" : kind === "text" || (kind === "file" && !ext) ? "markdown" : "plaintext");
  return { mode: READING.has(lang) && !previewable ? "markdown" : "code", lang, previewable };
}

const CSP =
  "default-src 'none'; " +
  "script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com; " +
  "style-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://fonts.googleapis.com; " +
  "font-src data: https://fonts.gstatic.com https://cdn.jsdelivr.net; " +
  "img-src data: blob:; media-src data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";

const POLICY = `<meta http-equiv="Content-Security-Policy" content="${CSP}">`;
const VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1">';

export function buildArtifactPreviewDoc(title: string, content: string): string {
  const body = content.replace(/^\s*<!doctype[^>]*>/i, "");
  if (/<head[\s>]/i.test(body)) return `<!doctype html>${body.replace(/<head([^>]*)>/i, (m) => `${m}${POLICY}`)}`;
  if (/<html[\s>]/i.test(body)) return `<!doctype html>${body.replace(/<html([^>]*)>/i, (m) => `${m}<head>${POLICY}${VIEWPORT}</head>`)}`;
  const centered = extension(title) === "svg" || body.trimStart().toLowerCase().startsWith("<svg")
    ? "<style>body{margin:0;min-height:100vh;display:grid;place-items:center}svg{max-width:100%;height:auto}</style>"
    : "";
  return `<!doctype html><html><head>${POLICY}${VIEWPORT}${centered}</head><body>${body}</body></html>`;
}
