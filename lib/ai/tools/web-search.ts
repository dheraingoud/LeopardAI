/**
 * webSearch tool — gives the model live web discovery.
 *
 * Mirrors Claude's web_search contract: inputs query (+ optional
 * allowed_domains XOR blocked_domains), returns TITLES + URLS ONLY (never
 * page content). Content retrieval stays on webFetch, so the two compose:
 * search → pick a URL → fetch the page. Keeping search output content-free
 * keeps context lean and forces the model to be deliberate about what it
 * actually opens.
 *
 * BACKEND CHAIN: DuckDuckGo lite, StackExchange, Wikipedia, Google News RSS.
 * DuckDuckGo's endpoints 403 datacenter egress, so the chain fans out instead.
 *
 * Returns a JSON shape with `results` (array of {title,url}) and `error` on
 * failure so the model can react with text rather than throwing and breaking
 * the loop.
 */
import { tool } from "ai";
import { z } from "zod";

// html.duckduckgo.com POST is bot-walled (HTTP 202 → empty body) as of
// 2026-08-31; the lite GET endpoint still serves real results.
const DDG_ENDPOINT = "https://lite.duckduckgo.com/lite/";
const STACKEXCHANGE_ENDPOINT = "https://api.stackexchange.com/2.3/search/advanced";
const WIKIPEDIA_ENDPOINT = "https://en.wikipedia.org/w/api.php";
const GNEWS_ENDPOINT = "https://news.google.com/rss/search";
const SEARCH_TIMEOUT_MS = 10_000;
const BACKEND_TIMEOUT_MS = 6_000;
const MAX_RESULTS = 8;
const APP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) leopard-chat";

export type WebResult = { title: string; url: string; score?: number; content?: string };

const NAMED_ENTITIES: Record<string, number> = {
  amp: 38,
  lt: 60,
  gt: 62,
  quot: 34,
  apos: 39,
  nbsp: 32,
};

function decodeEntities(s: string): string {
  return s.replace(
    /&([a-z]+|#x[0-9a-f]+|[0-9]+);/gi,
    (full, ent: string) => {
      const key = ent.toLowerCase();
      if (key.startsWith("#x")) return String.fromCodePoint(parseInt(key.slice(2), 16));
      if (key.startsWith("#")) return String.fromCodePoint(Number(key.slice(1)));
      const code = NAMED_ENTITIES[key];
      return code === undefined ? full : String.fromCharCode(code);
    },
  );
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, "");
}

/** Parse DDG lite results: <a rel="nofollow" href="//duckduckgo.com/l/?uddg=<enc>…" class='result-link'>title</a> */
function parseResults(html: string, max: number): WebResult[] {
  const out: WebResult[] = [];
  const re = /<a[^>]*href="([^"]+)"[^>]*class='result-link'[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const href = decodeEntities(m[1]);
    const title = decodeEntities(stripTags(m[2])).trim();
    let url = href;
    const uddg = /[?&]uddg=([^&]+)/.exec(href);
    if (uddg) {
      try {
        url = decodeURIComponent(uddg[1]);
      } catch {
        continue;
      }
    }
    if (!title || !/^https?:\/\//.test(url)) continue;
    out.push({ title, url });
  }
  return out;
}

/** Snippet per result (research loop's evidence) from result-snippet cells. */
function parseSnippets(html: string): string[] {
  const out: string[] = [];
  const re = /<td[^>]*class='result-snippet'[^>]*>([\s\S]*?)<\/td>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push(decodeEntities(stripTags(m[1])).trim());
  return out;
}

function parseStackExchange(body: string, max: number): WebResult[] {
  let payload: {
    items?: Array<{ title?: string; link?: string; body?: string; score?: number }>;
  };
  try {
    payload = JSON.parse(body);
  } catch {
    return [];
  }
  const out: WebResult[] = [];
  for (const it of payload.items ?? []) {
    const title = decodeEntities(it.title ?? "").trim();
    const url = it.link ?? "";
    if (!title || !/^https?:\/\//.test(url)) continue;
    const excerpt = decodeEntities(stripTags(it.body ?? "")).trim().slice(0, 400);
    out.push({
      title,
      url,
      ...(typeof it.score === "number" ? { score: it.score } : {}),
      ...(excerpt ? { content: excerpt } : {}),
    });
    if (out.length >= max) break;
  }
  return out;
}

function parseWikipedia(body: string, max: number): WebResult[] {
  let payload: { query?: { search?: Array<{ title?: string; snippet?: string }> } };
  try {
    payload = JSON.parse(body);
  } catch {
    return [];
  }
  const out: WebResult[] = [];
  for (const it of payload.query?.search ?? []) {
    const title = decodeEntities(it.title ?? "").trim();
    if (!title) continue;
    const slug = title.replace(/ /g, "_");
    const snippet = decodeEntities(stripTags(it.snippet ?? "")).trim();
    out.push({
      title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(slug)}`,
      ...(snippet ? { content: snippet } : {}),
    });
    if (out.length >= max) break;
  }
  return out;
}

function parseGnewsRss(xml: string, max: number): WebResult[] {
  const out: WebResult[] = [];
  for (const item of xml.split(/<item>/).slice(1)) {
    const title = decodeEntities(
      stripTags(/<title>([\s\S]*?)<\/title>/.exec(item)?.[1] ?? ""),
    ).trim();
    const link = decodeEntities(
      stripTags(/<link>([\s\S]*?)<\/link>/.exec(item)?.[1] ?? ""),
    ).trim();
    const desc = decodeEntities(
      stripTags(/<description>([\s\S]*?)<\/description>/.exec(item)?.[1] ?? ""),
    ).trim();
    if (!title || !/^https?:\/\//.test(link)) continue;
    out.push({ title, url: link, ...(desc ? { content: desc.slice(0, 400) } : {}) });
    if (out.length >= max) break;
  }
  return out;
}

type Backend = {
  name: string;
  run: (query: string, max: number, signal: AbortSignal) => Promise<WebResult[]>;
};

const BACKENDS: Backend[] = [
  {
    name: "duckduckgo",
    run: async (query, max, signal) => {
      const res = await fetch(`${DDG_ENDPOINT}?q=${encodeURIComponent(query)}`, {
        headers: { "User-Agent": APP_UA },
        signal,
      });
      if (!res.ok) throw new Error(`duckduckgo http ${res.status}`);
      const html = await res.text();
      const results = parseResults(html, max);
      const snippets = parseSnippets(html);
      return results.map((r, i) => (snippets[i] ? { ...r, content: snippets[i] } : r));
    },
  },
  {
    name: "stackexchange",
    run: async (query, max, signal) => {
      const params = new URLSearchParams({
        q: query,
        order: "desc",
        sort: "relevance",
        site: "stackoverflow",
        pagesize: String(max),
        filter: "withbody",
      });
      const res = await fetch(`${STACKEXCHANGE_ENDPOINT}?${params.toString()}`, {
        headers: { "User-Agent": APP_UA, Accept: "application/json" },
        signal,
      });
      if (!res.ok) throw new Error(`stackexchange http ${res.status}`);
      return parseStackExchange(await res.text(), max);
    },
  },
  {
    name: "wikipedia",
    run: async (query, max, signal) => {
      const params = new URLSearchParams({
        action: "query",
        list: "search",
        srsearch: query,
        format: "json",
        srlimit: String(max),
      });
      const res = await fetch(`${WIKIPEDIA_ENDPOINT}?${params.toString()}`, {
        headers: { "User-Agent": APP_UA, Accept: "application/json" },
        signal,
      });
      if (!res.ok) throw new Error(`wikipedia http ${res.status}`);
      return parseWikipedia(await res.text(), max);
    },
  },
  {
    name: "google-news",
    run: async (query, max, signal) => {
      const params = new URLSearchParams({
        q: query,
        hl: "en-US",
        gl: "US",
        ceid: "US:en",
      });
      const res = await fetch(`${GNEWS_ENDPOINT}?${params.toString()}`, {
        headers: { "User-Agent": APP_UA },
        signal,
      });
      if (!res.ok) throw new Error(`google-news http ${res.status}`);
      return parseGnewsRss(await res.text(), max);
    },
  },
];

/**
 * Core web search — NO AI SDK tool wrapper. Returns plain structured results
 * so non-model code (the deep-research worker) can search directly.
 * `withContent` attaches the result snippet as `content`, which the research
 * loop uses as raw evidence; the `webSearch` tool leaves it off to keep that
 * path content-free.
 */
export async function searchWeb(opts: {
  query: string;
  maxResults?: number;
  withContent?: boolean;
  allowedDomains?: string[];
  blockedDomains?: string[];
  abortSignal?: AbortSignal;
}): Promise<
  { results: WebResult[] } | { error: string; detail?: string; status?: number }
> {
  const max = opts.maxResults ?? MAX_RESULTS;
  const timedCtrl = new AbortController();
  const t = setTimeout(() => timedCtrl.abort(), SEARCH_TIMEOUT_MS);
  const composed = opts.abortSignal
    ? AbortSignal.any([timedCtrl.signal, opts.abortSignal])
    : timedCtrl.signal;

  const settled = await Promise.allSettled(
    BACKENDS.map(async (backend) => {
      const backendCtrl = new AbortController();
      const bt = setTimeout(() => backendCtrl.abort(), BACKEND_TIMEOUT_MS);
      const signal = AbortSignal.any([composed, backendCtrl.signal]);
      try {
        return await backend.run(opts.query, max, signal);
      } finally {
        clearTimeout(bt);
      }
    }),
  );
  clearTimeout(t);

  if (opts.abortSignal?.aborted) {
    return {
      error: "search_aborted",
      detail: opts.abortSignal.reason
        ? String(opts.abortSignal.reason)
        : "aborted by caller",
    };
  }

  const failures: string[] = [];
  const merged: WebResult[] = [];
  const seen = new Set<string>();
  settled.forEach((outcome, i) => {
    if (outcome.status === "rejected") {
      const reason = outcome.reason;
      failures.push(
        `${BACKENDS[i].name}: ${reason instanceof Error ? reason.message : String(reason)}`,
      );
    }
  });

  for (const outcome of settled) {
    if (outcome.status !== "fulfilled") continue;
    for (const r of outcome.value) {
      if (seen.has(r.url)) continue;
      seen.add(r.url);
      merged.push(r);
      if (merged.length >= max) break;
    }
    if (merged.length >= max) break;
  }

  if (merged.length === 0) {
    return { error: "search_failed", detail: failures.join(" | ") };
  }

  let results = merged;

  if (opts.allowedDomains?.length) {
    results = results.filter((r) => opts.allowedDomains!.some((d) => r.url.includes(d)));
  }
  if (opts.blockedDomains?.length) {
    results = results.filter((r) => !opts.blockedDomains!.some((d) => r.url.includes(d)));
  }

  if (!opts.withContent) {
    results = results.map(({ title, url, score }) => ({ title, url, score }));
  }

  return { results };
}

export const webSearch = () =>
  tool({
    description:
      "Search the public web and return a ranked list of result titles and " +
      "URLs. Use it to DISCOVER which pages exist when you don't have a URL — " +
      "finding an official site, a doc page, or coverage of something recent. " +
      "It returns NO page content, so a follow-up webFetch on a chosen result " +
      "is usually needed before you can answer. Do not call it when the user " +
      "already gave you a URL (fetch that directly), when the answer is stable " +
      "knowledge you already have, or when the conversation already contains " +
      "what you need. Write plain natural-language queries rather than " +
      "appending years or operators.",
    inputSchema: z
      .object({
        query: z.string().describe("The search query (natural language)."),
        allowed_domains: z
          .array(z.string())
          .optional()
          .describe(
            "Restrict results to these domains. Mutually exclusive with blocked_domains.",
          ),
        blocked_domains: z
          .array(z.string())
          .optional()
          .describe(
            "Exclude results from these domains. Mutually exclusive with allowed_domains.",
          ),
      })
      .refine(
        (v) => !(v.allowed_domains && v.blocked_domains),
        "allowed_domains and blocked_domains are mutually exclusive",
      ),
    execute: async (input, { abortSignal }) => {
      const out = await searchWeb({
        query: input.query,
        allowedDomains: input.allowed_domains,
        blockedDomains: input.blocked_domains,
        abortSignal,
      });
      if ("error" in out) {
        return { error: out.error, detail: out.detail, status: out.status };
      }
      return {
        query: input.query,
        results: out.results.map(({ title, url, score }) => ({ title, url, score })),
      };
    },
  });
