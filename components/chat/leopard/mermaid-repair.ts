// Fixes the Mermaid mistakes models make most often, so a diagram that fails to parse gets a second try:
// unquoted brackets or quotes inside flowchart labels, a node named `end`, and semicolons inside
// sequence messages, plus `dropLastLinkStyle` for a linkStyle that points past the last edge, which
// stops the whole diagram. Only used after the source as written has failed.

const SHAPES: Array<[string, string]> = [
  ["(((", ")))"], ["((", "))"], ["([", "])"], ["[[", "]]"], ["[(", ")]"], ["{{", "}}"],
  ["[", "]"], ["{", "}"], ["(", ")"],
];
const SPECIAL = /[()[\]{}";]/;

function quote(text: string): string {
  return `"${text.replace(/"/g, "#quot;")}"`;
}

function repairNodes(line: string): string {
  let out = "";
  let i = 0;
  while (i < line.length) {
    const id = /^[A-Za-z_][\w-]*/.exec(line.slice(i));
    const before = i === 0 ? " " : line[i - 1];
    if (!id || /[\w-]/.test(before)) {
      out += line[i++];
      continue;
    }
    const after = i + id[0].length;
    const shape = SHAPES.find(([open]) => line.startsWith(open, after));
    if (!shape) {
      out += id[0];
      i = after;
      continue;
    }
    const [open, close] = shape;
    const start = after + open.length;
    const end = findClose(line, start, close);
    if (end < 0) {
      out += line.slice(i);
      break;
    }
    const inner = line.slice(start, end);
    const quoted = /^\s*".*"\s*$/.test(inner);
    out += id[0] + open + (!quoted && SPECIAL.test(inner) ? quote(inner.trim()) : inner) + close;
    i = end + close.length;
  }
  return out;
}

function findClose(line: string, from: number, close: string): number {
  const arrow = /-{2,}|={2,}|-\.+-|\s&\s/g;
  arrow.lastIndex = from;
  const stop = arrow.exec(line)?.index ?? line.length;
  const at = line.lastIndexOf(close, stop - close.length);
  return at >= from ? at : -1;
}

function repairEdgeLabels(line: string): string {
  return line.replace(/\|([^|"]*)\|/g, (m, text: string) => (SPECIAL.test(text) ? `|${quote(text.trim())}|` : m));
}

function repairEndNode(line: string): string {
  if (/^\s*end\s*$/.test(line)) return line;
  return line.replace(/(^|[\s>|&-])end(?=$|[\s&;[({-])/g, "$1End");
}

function repairFlowchart(code: string): string {
  return code
    .split("\n")
    .map((line, n) => {
      const t = line.trim();
      if (n === 0 || !t || t.startsWith("%%") || /^(classDef|class|style|linkStyle|click|subgraph|direction)\b/.test(t)) return line;
      return repairEndNode(repairEdgeLabels(repairNodes(line)));
    })
    .join("\n");
}

function repairSequence(code: string): string {
  return code
    .split("\n")
    .map((line) => line.replace(/^(\s*[^:%]+?(?:->>|-->>|->|-->|-x|--x|-\)|--\))[^:]+:)(.*)$/, (_, head: string, text: string) => head + text.replace(/;/g, "#59;")))
    .join("\n");
}

export function repairMermaid(code: string): string {
  const first = code.split("\n").find((l) => l.trim() && !l.trim().startsWith("%%"))?.trim() ?? "";
  if (/^(flowchart|graph)\b/.test(first)) return repairFlowchart(code);
  if (/^sequenceDiagram\b/.test(first)) return repairSequence(code);
  return code;
}

export function dropLastLinkStyle(code: string): string | null {
  const lines = code.split("\n");
  let at = -1;
  let top = -1;
  lines.forEach((line, n) => {
    const m = /^\s*linkStyle\s+([\d,\s]+?)\s/.exec(line);
    if (!m) return;
    const index = Math.max(...m[1].split(",").map(Number));
    if (index >= top) [top, at] = [index, n];
  });
  return at < 0 ? null : lines.filter((_, n) => n !== at).join("\n");
}
