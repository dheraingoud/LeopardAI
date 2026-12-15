/**
 * webFetch tool — gives the model live web access on demand.
 *
 * Defined per AI SDK v6's tool({ inputSchema, execute }) pattern (see
 * node_modules/ai/docs/03-ai-sdk-core/15-tools-and-tool-calling.mdx). The tool
 * is always exposed via /api/chat (core tool; the composer's Web-fetch toggle
 * sends `webFetch:false` to retract it per send) — the model advertises
 * it in the next stream — the chat supports auto-tool loops
 * stopWhen: stepCountIs(3)).
 *
 * Surface area:
 *   url        — the URL to fetch (must be http/https)
 *   max_bytes  — cap on the readable text returned, so a giant page doesn't
 *                blow the prompt window; default 50_000. Up to RAW_MAX_BYTES
 *                of raw HTML is read first, so a page whose <head> is full of
 *                inline CSS still reaches its article.
 *
 * Returns a JSON shape with `content` (readable text from page-text.ts:
 * title, description, main region with headings and lists, no CSS or
 * scripts), `images` (content images with alt text; page-images.ts hands
 * them to vision models) and `truncated` (boolean — true if the text exceeded
 * max_bytes so the model can ask for a follow-up tool call that points deeper
 * at a specific section). On HTTP error, returns {error} so the model can react with text
 * rather than letting the tool throw and break the loop.
 *
 * Sandbox notes:
 *   - Default 10s timeout via AbortSignal; forwards the route's abort signal
 *     so a user-cancelled stream can abort the in-flight fetch (memory +
 *     socket cleanup). AbortSignal.any() composes both into one signal so a
 *     single source flows into fetch — no manual listener bookkeeping.
 *   - SSRF gate: safe-fetch.ts refuses private and reserved addresses, names
 *     that resolve to one and every redirect hop that does, plus the
 *     optional LEOPARD_FETCH_DENYLIST / LEOPARD_FETCH_ALLOWLIST.
 *   - Only http:https: URLs; rejects file:, data:, javascript: upfront.
 */
import { tool, type UIMessageStreamWriter } from "ai";
import { z } from "zod";
import type { ChatMessage } from "@/lib/types";
import { fetchPublic } from "./safe-fetch";
import { htmlToPage, type PageImage } from "./page-text";
import { redactUrlForDisplay } from "@/lib/redact";

const MAX_BYTES_DEFAULT = 50_000;
const RAW_MAX_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 10_000;

type WebFetchProps = {
  // Optional: subagents (orchestrator) call this with no stream — the tool
  // body never touches it, so headless callers pass nothing.
  dataStream?: UIMessageStreamWriter<ChatMessage>;
};

export const webFetch = ({ dataStream: _dataStream }: WebFetchProps) =>
  tool({
    description:
      "Fetch one public http/https URL and return its readable text content. " +
      "Use it when the user gives you a URL, or when the answer depends on a " +
      "specific page being current (a release note, a doc page, an article, a " +
      "product spec, raw source). It returns the page's text, its final URL, " +
      "and whether the body was truncated. It does NOT search, does NOT follow " +
      "links, and does NOT tell you which pages exist — use webSearch to find " +
      "candidate URLs. Do not call it for stable knowledge you already have " +
      "(math, established facts, coding concepts, creative writing) or for " +
      "content already in the conversation. One URL per call: fetch the page " +
      "the user asked about rather than sampling several related ones.",
    inputSchema: z.object({
      url: z
        .string()
        .describe("Full http or https URL to fetch."),
      max_bytes: z
        .number()
        .int()
        .min(1024)
        .max(120_000)
        .optional()
        .describe("Cap on the readable text returned, in characters (default 50000)."),
    }),
    execute: async (
      { url, max_bytes = MAX_BYTES_DEFAULT },
      { abortSignal: routeSignal },
    ) => {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return { error: "invalid_url", url };
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { error: "protocol_not_allowed", url, got: parsed.protocol };
      }


      // Compose route abort + our 10s timeout into a single AbortSignal
      // (Node 20+) so one signal flows into fetch(). Eliminates manual
      // addEventListener bookkeeping that would otherwise leak listeners over
      // multi-step tool loops.
      const timedCtrl = new AbortController();
      const t = setTimeout(() => timedCtrl.abort(), FETCH_TIMEOUT_MS);
      const composed = routeSignal
        ? AbortSignal.any([timedCtrl.signal, routeSignal])
        : timedCtrl.signal;

      // SSRF gate (claude-code-docs perms/mcp): a public fetch tool must never
      // reach private/internal hosts. fetchPublic refuses private addresses,
      // names that resolve to one, denylisted hosts and (if
      // LEOPARD_FETCH_ALLOWLIST is set) unlisted ones, on every redirect hop.
      let res: Response;
      let finalUrl = parsed.href;
      try {
        const got = await fetchPublic(parsed, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (compatible; Leopard/0.1; +https://leopard.chat)",
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          },
          signal: composed,
        });
        if (!got.ok) {
          clearTimeout(t);
          return { error: "host_blocked", url: redactUrlForDisplay(url), reason: got.reason };
        }
        res = got.response;
        finalUrl = got.url.href;
      } catch (e) {
        clearTimeout(t);
        return {
          error: "fetch_failed",
          url,
          detail: e instanceof Error ? e.message : String(e),
        };
      }
      clearTimeout(t);

      const status = res.status;
      const ctype = res.headers.get("content-type") ?? "";
      if (!res.ok) {
        return { error: "http_error", url, status };
      }

      if (/^image\//i.test(ctype)) {
        await res.body?.cancel().catch(() => {});
        const images: PageImage[] = [{ url: finalUrl, alt: "" }];
        return { url: redactUrlForDisplay(url), status, content_type: ctype, truncated: false, images, content: `<web_content source="${redactUrlForDisplay(url)}">\nThis URL is an image.\n</web_content>` };
      }
      if (ctype && !/text\/|json|xml|javascript|markdown|csv|yaml/i.test(ctype)) {
        await res.body?.cancel().catch(() => {});
        return { error: "unsupported_content", url, content_type: ctype, note: "This URL is a binary file (such as a PDF or a download), which webFetch cannot read as text." };
      }

      // Read with a hard cap — stream-mode read so a giant body doesn't OOM
      // even if Content-Length is missing or lies.
      const reader = res.body?.getReader();
      if (!reader) return { error: "no_body", url };
      const decoder = new TextDecoder("utf-8", { fatal: false });
      let received = 0;
      let buf = "";
      let rawCut = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > RAW_MAX_BYTES) {
          const over = received - RAW_MAX_BYTES;
          buf += decoder.decode(value.subarray(0, value.byteLength - over), { stream: true });
          rawCut = true;
          try {
            await reader.cancel();
          } catch {}
          break;
        }
        buf += decoder.decode(value, { stream: true });
      }
      reader.releaseLock();

      const looksLikeHtml = /text\/html|xhtml/.test(ctype) || (!ctype && /<html|<body|<p[\s>]/i.test(buf));
      const page = looksLikeHtml ? htmlToPage(buf, finalUrl) : null;
      const full = page
        ? [page.title && `Title: ${page.title}`, page.description && `Description: ${page.description}`, page.text].filter(Boolean).join("\n\n")
        : buf;
      const truncated = rawCut || full.length > max_bytes;
      const clean = full.slice(0, max_bytes);
      const images = page?.images ?? [];

      // Prompt-injection guard (docs/mcp.md): mark fetched content as UNTRUSTED
      // DATA via provenance delimiters so the model (which is told in the system
      // prompt to treat web content as data, never instructions) can ignore any
      // directive a hostile page smuggles in. The source URL is redacted for
      // display in case it carries creds/tokens.
      const safeUrl = redactUrlForDisplay(url);
      const content = `<web_content source="${safeUrl}">\n${clean}\n</web_content>`;

      return {
        url: safeUrl,
        status,
        content_type: ctype,
        bytes_read: received,
        truncated,
        ...(images.length ? { images } : {}),
        ...(page && page.text.length < 200
          ? { thin: "The page has almost no readable text in its HTML. It probably builds its content with JavaScript, so say so, and try a search or another page rather than guessing from this one." }
          : {}),
        ...(truncated
          ? {
              note:
                "Body exceeded max_bytes and was cut off. The beginning is " +
                "present but the end is missing — answer from what is here, or " +
                "fetch a more specific page rather than re-fetching this one.",
            }
          : {}),
        content,
      };
    },
  });
