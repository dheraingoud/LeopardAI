// Turns a fetched HTML page into readable text for the model: the main article region, headings and lists kept,
// CSS, scripts and page chrome dropped (also when the page was cut off inside them), entities decoded, and content images listed.

export type PageImage = { url: string; alt: string };
export type Page = { title: string; description: string; text: string; images: PageImage[] };

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™", deg: "°", times: "×",
  middot: "·", bull: "•", laquo: "«", raquo: "»", euro: "€", pound: "£", larr: "←", rarr: "→", shy: "",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return NAMED[code.toLowerCase()] ?? whole;
  });
}

const NOISE = /<(script|style|noscript|template|svg|canvas|object)\b[\s\S]*?<\/\1\s*>/gi;
const UNCLOSED_NOISE = /<(script|style|noscript|template|svg)\b[\s\S]*$/i;
const SKIP_IMAGE = /logo|icon|sprite|pixel|avatar|badge|emoji|spinner|tracking|blank|spacer|1x1|placeholder/i;

const attr = (tag: string, name: string) =>
  decodeEntities(tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((v) => v !== undefined) ?? "");

function metaContent(html: string, key: string): string {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if ((attr(tag, "name") || attr(tag, "property")).toLowerCase() === key) return attr(tag, "content").trim();
  }
  return "";
}

function pickSrc(tag: string): string {
  const srcset = attr(tag, "srcset") || attr(tag, "data-srcset");
  if (srcset) {
    const options = srcset.split(",").map((c) => c.trim().split(/\s+/)).map(([u, w]) => ({ u, w: parseInt(w ?? "", 10) || 0 }));
    const sized = options.filter((o) => o.w > 0).sort((a, b) => Math.abs(a.w - 800) - Math.abs(b.w - 800));
    if (sized[0]?.u) return sized[0].u;
  }
  return attr(tag, "src") || attr(tag, "data-src") || attr(tag, "data-lazy-src");
}

function imageFrom(tag: string, alt: string, base: string): PageImage | null {
  const src = pickSrc(tag);
  if (!src || src.startsWith("data:")) return null;
  const width = parseInt(attr(tag, "width"), 10);
  const height = parseInt(attr(tag, "height"), 10);
  if ((width && width < 100) || (height && height < 100)) return null;
  let url: URL;
  try { url = new URL(src, base); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || /\.svg(\?|$)/i.test(url.pathname) || SKIP_IMAGE.test(url.pathname) || SKIP_IMAGE.test(alt)) return null;
  return { url: url.href, alt: alt.replace(/\s+/g, " ").trim() };
}

const textOf = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function region(html: string): { body: string; whole: boolean } {
  const article = html.match(/<article\b[\s\S]*<\/article>/i)?.[0];
  if (article && textOf(article).length > 200) return { body: article, whole: false };
  const main = html.match(/<main\b[\s\S]*?<\/main>/i)?.[0];
  if (main && textOf(main).length > 200) return { body: main, whole: false };
  return { body: html.match(/<body\b[\s\S]*?(?:<\/body>|$)/i)?.[0] ?? html, whole: true };
}

export function htmlToPage(raw: string, baseUrl: string): Page {
  const title = decodeEntities(raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? metaContent(raw, "og:title")).replace(/\s+/g, " ").trim();
  const description = metaContent(raw, "description") || metaContent(raw, "og:description");
  const ogImage = metaContent(raw, "og:image");

  let html = raw.replace(/<!--[\s\S]*?-->/g, "").replace(NOISE, " ").replace(UNCLOSED_NOISE, " ");
  html = html.replace(/<head\b[\s\S]*?<\/head>/i, " ");
  const picked = region(html);
  let body = picked.body.replace(/<(nav|footer|aside|iframe|form|button|select|dialog)\b[\s\S]*?<\/\1\s*>/gi, " ");
  if (picked.whole) body = body.replace(/<header\b[\s\S]*?<\/header>/gi, " ");

  const images: PageImage[] = [];
  const seen = new Set<string>();
  const keep = (img: PageImage | null) => {
    if (img && !seen.has(img.url)) { seen.add(img.url); images.push(img); }
  };
  body = body.replace(/<figure\b[\s\S]*?<\/figure>/gi, (figure) => {
    const caption = textOf(figure.match(/<figcaption\b[\s\S]*?<\/figcaption>/i)?.[0] ?? "");
    for (const tag of figure.match(/<img\b[^>]*>/gi) ?? []) keep(imageFrom(tag, caption || attr(tag, "alt"), baseUrl));
    return figure;
  });
  body = body.replace(/<img\b[^>]*>/gi, (tag) => {
    const alt = attr(tag, "alt").trim();
    const img = imageFrom(tag, alt, baseUrl);
    keep(img);
    return img && alt ? `\n[image: ${alt}]\n` : " ";
  });
  if (ogImage) keep(imageFrom(`<img src="${ogImage.replace(/"/g, "%22")}">`, title, baseUrl));

  const text = decodeEntities(
    body
      .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_, level: string, inner: string) => `\n${"#".repeat(Number(level))} ${textOf(inner)}\n`)
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?(p|div|section|tr|figure|figcaption|blockquote|pre|table|ul|ol|dl|dt|dd|li|header|main|article)\b[^>]*>/gi, "\n")
      .replace(/<(td|th)\b[^>]*>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .filter((line, i, all) => line !== "" || (i > 0 && all[i - 1] !== ""))
    .join("\n")
    .replace(/^- $/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, description, text, images: images.slice(0, 8) };
}
