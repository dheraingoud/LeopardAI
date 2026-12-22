// Tests the real lib/ai/tools/web-search.ts against recorded backend payloads.
//
// 2026-10-28: DuckDuckGo's keyless endpoints 403 every cloud/datacenter IP
// (probed from Vercel's egress), so searchWeb walks a chain of backends —
// DuckDuckGo lite → StackExchange → Wikipedia → Google News RSS. These tests
// pin the parsing of each backend, the fallback behaviour when one backend
// dies, and the content-free contract of the model-facing tool.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { searchWeb } from "../lib/tools/web-search/tool.ts";
import { createAssert } from "./harness.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFileSync(path.join(here, "fixtures", name), "utf8");

const DDG_HTML = fixture("ddg.html");
const SE_JSON = fixture("stackexchange.json");
const WIKI_JSON = fixture("wikipedia.json");
const GNEWS_XML = fixture("gnews.xml");

const originalFetch = globalThis.fetch;

function stubFetch(handlers) {
  globalThis.fetch = async (input) => {
    const url = typeof input === "string" ? input : input.url;
    for (const [needle, respond] of handlers) {
      if (url.includes(needle)) return respond(url);
    }
    return new Response("not found", { status: 404 });
  };
}

const okText = (body) => ({ ok: true, status: 200, text: async () => body });
const httpError = (status) => ({ ok: false, status, text: async () => "" });

const ALL_OK = [
  ["lite.duckduckgo.com", () => okText(DDG_HTML)],
  ["api.stackexchange.com", () => okText(SE_JSON)],
  ["en.wikipedia.org", () => okText(WIKI_JSON)],
  ["news.google.com", () => okText(GNEWS_XML)],
];

export async function run() {
  const t = createAssert();

  try {
    {
      stubFetch(ALL_OK);
      const out = await searchWeb({ query: "postgres index not used", maxResults: 8 });
      t.ok(!("error" in out), "all-healthy chain returns results");
      if (!("error" in out)) {
        t.ok(out.results.length > 0, "chain produced at least one result");
        t.ok(out.results.length <= 8, "maxResults caps the merged list");
        const urls = out.results.map((r) => r.url);
        t.ok(
          urls.every((u) => u.startsWith("http")),
          "every result has an absolute http url",
        );
        t.equal(new Set(urls).size, urls.length, "duplicate urls are removed");
        t.ok(
          out.results.every((r) => r.content === undefined),
          "tool path stays content-free",
        );
        t.ok(
          out.results[0].url === "https://philipmcclarence.com/how-to-find-out-why-postgres-isnt-using-your-index-and-how-to-fix-it/",
          "duckduckgo leads the list",
        );
        t.ok(
          out.results.every((r) => !r.url.includes("en.wikipedia.org/wiki/")),
          "a full first backend is not topped up",
        );
      }
    }

    {
      let anchorCount = 0;
      const twoResults = DDG_HTML.replace(
        /<a[^>]*href="[^"]*"[^>]*class='result-link'[^>]*>[\s\S]*?<\/a>/g,
        (anchor) => (anchorCount++ < 2 ? anchor : ""),
      );
      stubFetch([
        ["lite.duckduckgo.com", () => okText(twoResults)],
        ...ALL_OK.slice(1),
      ]);
      const out = await searchWeb({ query: "postgres index not used", maxResults: 20 });
      t.ok(!("error" in out), "short-first-backend run returns results");
      if (!("error" in out)) {
        t.ok(
          out.results.some((r) => r.url.includes("en.wikipedia.org/wiki/")),
          "wikipedia tops up a short first backend",
        );
        t.ok(
          out.results.some((r) => r.url.includes("news.google.com")),
          "google news tops up a short first backend",
        );
        t.ok(
          out.results[0].url.includes("philipmcclarence.com"),
          "the leading backend still ranks first after the top-up",
        );
      }
    }

    {
      stubFetch(ALL_OK);
      const out = await searchWeb({
        query: "postgres index not used",
        maxResults: 4,
        withContent: true,
      });
      t.ok(!("error" in out), "withContent run returns results");
      if (!("error" in out)) {
        t.equal(out.results.length, 4, "withContent respects maxResults");
        t.ok(
          out.results.every((r) => typeof r.content === "string" && r.content.length > 0),
          "every result carries evidence content",
        );
      }
    }

    {
      stubFetch([
        ["lite.duckduckgo.com", () => httpError(403)],
        ...ALL_OK.slice(1),
      ]);
      const out = await searchWeb({ query: "postgres index not used" });
      t.ok(!("error" in out), "a 403 on duckduckgo does not fail the search");
      if (!("error" in out)) {
        t.ok(out.results.length > 0, "fallback backends still produced results");
        t.ok(
          !out.results.some((r) => r.url.includes("duckduckgo.com")),
          "no duckduckgo rows leak in when it 403s",
        );
        t.ok(
          out.results.some((r) => r.url.includes("stackoverflow.com/questions/")),
          "stackexchange answers when duckduckgo is blocked",
        );
      }
    }

    {
      stubFetch([["lite.duckduckgo.com", () => httpError(403)]]);
      const out = await searchWeb({ query: "postgres index not used" });
      t.ok("error" in out, "every backend down yields an error, not a silent empty");
      if ("error" in out) {
        t.equal(out.error, "search_failed", "error code is search_failed");
        t.ok(
          typeof out.detail === "string" && out.detail.includes("duckduckgo"),
          "detail names the failing backend",
        );
      }
    }

    {
      stubFetch(ALL_OK);
      const out = await searchWeb({
        query: "postgres index not used",
        allowedDomains: ["stackoverflow.com"],
      });
      t.ok(!("error" in out), "allowedDomains filter run returns results");
      if (!("error" in out)) {
        t.ok(
          out.results.every((r) => r.url.includes("stackoverflow.com")),
          "allowedDomains keeps only matching domains",
        );
      }
    }

    {
      stubFetch(ALL_OK);
      const out = await searchWeb({
        query: "postgres index not used",
        blockedDomains: ["stackoverflow.com"],
      });
      t.ok(!("error" in out), "blockedDomains filter run returns results");
      if (!("error" in out)) {
        t.ok(
          out.results.every((r) => !r.url.includes("stackoverflow.com")),
          "blockedDomains drops matching domains",
        );
      }
    }

    {
      stubFetch(ALL_OK);
      const out = await searchWeb({ query: "postgres index not used", maxResults: 2 });
      t.ok(!("error" in out), "cap run returns results");
      if (!("error" in out)) {
        t.equal(out.results.length, 2, "maxResults is a hard cap");
      }
    }

    {
      const ctrl = new AbortController();
      ctrl.abort("user stopped");
      stubFetch(ALL_OK);
      const out = await searchWeb({
        query: "postgres index not used",
        abortSignal: ctrl.signal,
      });
      t.ok("error" in out, "an aborted search reports an error");
      if ("error" in out) {
        t.equal(out.error, "search_aborted", "aborted search reports search_aborted");
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
  }

  return { passed: t.passed, failed: t.failed };
}
