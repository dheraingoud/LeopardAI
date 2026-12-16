// One Mermaid setup for every diagram view: the shared lazy import of the npm `mermaid`
// package, Leopard's amber theme, a render that repairs common model mistakes and drops
// broken trailing lines until the diagram parses, and cleanup of Mermaid's error graphics.

import { dropLastLinkStyle, repairMermaid } from "./mermaid-repair";

// Shared mermaid import — one promise for the whole session. Without this the
// 250ms-debounced render paid a fresh dynamic-import round trip per attempt
// and the first diagram appeared seconds late (operator 2026-09-04).
let mermaidPromise: Promise<typeof import("mermaid")> | null = null;
export const loadMermaid = () => (mermaidPromise ??= import("mermaid"));

// Mermaid appends its "Syntax error in text" bomb graphic to <body> on every
// failed parse — one per attempt, including repair and salvage retries (`d<id>`,
// `d<id>-repaired`, `d<id>-linksN`, `d<id>-salvageN`). Remove all of them for a given render id, plus any
// orphaned error element still floating under <body>.
export function purgeMermaidErrors(id: string) {
  if (typeof document === "undefined") return;
  document
    .querySelectorAll(
      `#${id}, #d${id}, [id^="d${id}-"], body > div[aria-roledescription="error"], body > .mermaid[aria-roledescription="error"]`,
    )
    .forEach((n) => n.remove());
}

// While a fence streams, draw only its finished lines, and nothing until a
// statement follows the diagram header.
export function liveMermaidSource(code: string, streaming: boolean): string {
  if (!streaming) return code;
  const cut = code.lastIndexOf("\n");
  if (cut < 0) return "";
  const done = code.slice(0, cut).trimEnd();
  const statements = done.split("\n").filter((l) => l.trim() && !l.trim().startsWith("%%"));
  return statements.length >= 2 ? done : "";
}

// Mermaid v12 writes into a body-level sandbox div keyed by render id and
// reads it back; overlapping renders (two diagrams, a live fence and a
// widget) can empty each other's sandbox mid-render. Serialize them all.
let renderQueue: Promise<unknown> = Promise.resolve();
export function queueMermaidRender(id: string, code: string, dark: boolean): Promise<string> {
  const run = renderQueue.then(() => renderMermaid(id, code, dark));
  renderQueue = run.catch(() => undefined);
  return run;
}

// Salvage pass: models often stream a valid diagram followed by a broken tail
// line (e.g. a `class a,b,c` with no className). If the full source fails,
// drop trailing lines until it parses — a slightly-less-decorated diagram beats
// "couldn't be rendered" for an otherwise-good flowchart.
export async function renderMermaid(
  id: string,
  code: string,
  dark: boolean,
): Promise<string> {
  // Import + render can BOTH hang/fail (a 404 on the mermaid chunk after a
  // dev build swap left cards on "rendering diagram…" forever, audit
  // 2026-10-09 RCA). Bound the whole thing; failure → softfail path.
  const mermaid = (await Promise.race([
    loadMermaid(),
    new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error("mermaid import/render timeout")), 10_000),
    ),
  ])).default;
  mermaid.initialize({
    startOnLoad: false,
    theme: "base",
    securityLevel: "loose",
    themeVariables: dark ? MERMAID_DARK : MERMAID_LIGHT,
    flowchart: {
      curve: "basis",
      htmlLabels: false,
      padding: 12,
      nodeSpacing: 36,
      rankSpacing: 44,
    },
    gantt: { useWidth: 720, axisFormat: "%b %d" },
    fontFamily: "var(--font-body), ui-sans-serif, system-ui, sans-serif",
  });
  const draw = (renderId: string, source: string) =>
    /^\s*block(-beta)?\b/m.test(source)
      ? withDomSafeJson(() => mermaid.render(renderId, source))
      : mermaid.render(renderId, source);
  try {
    // Mermaid renders model TEXT into its own SVG — the <style> block is
    // mermaid's theme, not model-supplied markup, so it must NOT go through
    // the style-stripping svg-fence sanitizer (that stripped the theme and
    // the diagram rendered as black boxes, 2026-10-11 regression).
    return (await draw(id, code)).svg;
  } catch (err) {
    const repaired = repairMermaid(code);
    if (repaired !== code) {
      try {
        return (await draw(`${id}-repaired`, repaired)).svg;
      } catch {
        /* fall through to dropping lines */
      }
    }
    let styled = repaired;
    for (let drop = 0; drop < 8; drop++) {
      const next = dropLastLinkStyle(styled);
      if (next === null) break;
      styled = next;
      try {
        return (await draw(`${id}-links${drop}`, styled)).svg;
      } catch {
        /* drop the next linkStyle */
      }
    }
    // Only worth retrying when there's something to drop.
    // Salvage: drop trailing lines one at a time until the diagram parses
    // (models often stream a valid chart + a broken tail like a classless
    // `class a,b,c` line). Cap at 5 drops so we don't eat the diagram.
    let trimmed = repaired;
    for (let drop = 0; drop < 5; drop++) {
      const lines = trimmed.split("\n");
      if (lines.length <= 3) break;
      trimmed = lines.slice(0, -1).join("\n").trimEnd();
      if (!trimmed) break;
      try {
        return (await draw(`${id}-salvage${drop}`, trimmed)).svg;
      } catch {
        /* try one line shorter */
      }
    }
    console.warn("[mermaid] render failed:", (err as Error)?.message?.slice(0, 200), "\ncode:", code.slice(0, 400));
    throw err;
  }
}

// The block diagram JSON.stringify()s its layout, which holds d3 selections
// rooted at <html>; React's fiber on <html> makes that circular and the render
// throws. DOM nodes are dropped from JSON while such a diagram renders.
async function withDomSafeJson<T>(run: () => Promise<T>): Promise<T> {
  const original = JSON.stringify;
  const call = original as (value: unknown, replacer?: unknown, space?: string | number) => string;
  const skipDom = (v: unknown) => (typeof Node !== "undefined" && v instanceof Node ? undefined : v);
  JSON.stringify = ((value: unknown, replacer?: unknown, space?: string | number) =>
    call(
      value,
      Array.isArray(replacer)
        ? replacer
        : function (this: unknown, key: string, v: unknown) {
            return skipDom(typeof replacer === "function" ? replacer.call(this, key, v) : v);
          },
      space,
    )) as typeof JSON.stringify;
  try {
    return await run();
  } finally {
    JSON.stringify = original;
  }
}

const MERMAID_BASE: Record<string, string> = {
  fontSize: "15px",
};
const MERMAID_DARK: Record<string, string> = {
  ...MERMAID_BASE,
  primaryColor: "#7c2d12",
  primaryTextColor: "#ffedd5",
  primaryBorderColor: "#f59e0b",
  lineColor: "#f59e0b",
  secondaryColor: "#3f3f46",
  secondaryTextColor: "#fafafa",
  tertiaryColor: "#166534",
  tertiaryTextColor: "#dcfce7",
  textColor: "#e4e4e7",
  clusterBkg: "#18181b",
  clusterBorder: "#52525b",
  actorBkg: "#27272a",
  actorBorder: "#f59e0b",
  actorTextColor: "#fafafa",
  actorLineColor: "#71717a",
  noteBkgColor: "#78350f",
  noteTextColor: "#fef3c7",
  noteBorderColor: "#f59e0b",
  edgeLabelBackground: "#18181b",
};
const MERMAID_LIGHT: Record<string, string> = {
  ...MERMAID_BASE,
  primaryColor: "#fde68a",
  primaryTextColor: "#7c2d12",
  primaryBorderColor: "#d97706",
  lineColor: "#b45309",
  secondaryColor: "#e5e7eb",
  secondaryTextColor: "#111827",
  tertiaryColor: "#bbf7d0",
  tertiaryTextColor: "#14532d",
  textColor: "#1f2937",
  clusterBkg: "#fffaf0",
  clusterBorder: "#d6c6a3",
  actorBkg: "#ffffff",
  actorBorder: "#d97706",
  actorTextColor: "#111827",
  actorLineColor: "#9ca3af",
  noteBkgColor: "#fef3c7",
  noteTextColor: "#78350f",
  noteBorderColor: "#d97706",
  edgeLabelBackground: "#fffaf0",
};
