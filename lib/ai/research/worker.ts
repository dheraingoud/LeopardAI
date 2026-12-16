// ═══════════════════════════════════════════════════════════════════════════
// Φ-docs · deep-research worker.
//
// A mini research agent: given a query, it (1) plans the question into a
// handful of sub-queries, (2) searches the web per sub-query and gathers raw
// snippets, (3) synthesizes a final markdown report. runResearch is an async
// generator that yields a progress snapshot after each stage, so the chat
// tool can stream it into its own row; the last snapshot carries the report.
//
// Testability: the LLM calls and web search are INDEPENDENTLY INJECTABLE
// (deps.llm / deps.search). The default implementations hit the configured
// language model + Tavily, but tests can feed canned responses to drive the
// full plan→search→synthesize loop without a live model or network.
// ═══════════════════════════════════════════════════════════════════════════

import { generateText, Output } from "ai";
import { z } from "zod";
import { getLanguageModel } from "@/lib/ai/providers";
import { searchWeb } from "@/lib/tools/web-search/tool";

export type ResearchStatus = "running" | "done" | "error";

export interface ResearchProgress {
  status: ResearchStatus;
  /** Sub-queries completed so far (step/totalSteps is the progress). */
  step: number;
  totalSteps: number;
  /** Human labels per sub-query (shown in the tool row while it runs). */
  steps: string[];
  report?: string;
  error?: string;
}

/** A single LLM completion → plain text. Injectable for tests. */
export type LLMCall = (
  prompt: string,
  opts?: { system?: string; maxTokens?: number },
) => Promise<string>;

/** A structured plan → concrete sub-query list. Injectable for tests. */
export type PlanCall = (query: string) => Promise<string[]>;

/** A single web search → plain result list. Injectable for tests. */
export type SearchCall = (
  query: string,
) => Promise<Array<{ title: string; url: string; content?: string }>>;

export interface ResearchDeps {
  llm?: LLMCall;
  /** Structured plan step (Output.object) — overrides the default + the
   * injected-`llm` fallback. Injectable for tests to exercise the typed path. */
  plan?: PlanCall;
  search?: SearchCall;
}

const MAX_SNIPPET = 1200;
const RESULTS_PER_QUERY = 4;
const MAX_SUB_QUERIES = 6;

function defaultSearch(query: string): Promise<Awaited<ReturnType<SearchCall>>> {
  return searchWeb({ query, withContent: true, maxResults: RESULTS_PER_QUERY }).then((out) =>
    "error" in out
      ? []
      : out.results.map(({ title, url, content }) => ({
          title,
          url,
          content: (content ?? "").slice(0, MAX_SNIPPET),
        })),
  );
}

function defaultLlm(modelId: string): LLMCall {
  return async (prompt, opts) => {
    const { text } = await generateText({
      model: getLanguageModel(modelId),
      prompt,
      system: opts?.system,
      ...(opts?.maxTokens ? { maxOutputTokens: opts.maxTokens } : {}),
    });
    return text;
  };
}

const PLAN_SYSTEM =
  "You are a research planner. Decompose the user's question into 2-6 " +
  "concrete, independently-searchable sub-queries. Return ONE per line. " +
  "No numbering, no bullets, no preamble.";

const SYNTH_SYSTEM =
  "You are a research analyst. Write a well-structured markdown report " +
  "(with ## section headers) that answers the original question using ONLY " +
  "the provided evidence. Cite sources inline as [title](url). Where the " +
  "evidence is thin, say so explicitly. Do not invent facts.";

/** Parse the planner's line-per-sub-query output into a clean query list. */
export function parsePlan(llmOut: string, fallbackQuery: string): string[] {
  const sqs = llmOut
    .split("\n")
    .map((l) => l.replace(/^[*#>-]*\s*/, "").replace(/^\d+[.)]\s*/, "").trim())
    .filter(Boolean);
  const out = sqs.slice(0, MAX_SUB_QUERIES);
  return out.length ? out : [fallbackQuery];
}

/** Typed plan schema (AI SDK `Output.object`) — replaces hand-parsing the
 * planner when the model supports structured output. */
const planSchema = z.object({
  subQueries: z
    .array(z.string().min(1))
    .min(1)
    .max(MAX_SUB_QUERIES)
    .describe("The concrete, independently-searchable sub-questions"),
});

const planPrompt = (query: string): string =>
  `Research question: ${query}\n\nBreak this down into searchable sub-queries.`;

/**
 * Default structured plan step. Tries `Output.object` (typed, validated);
 * on a model that can't/ won't produce structured output (NoObjectGeneratedError
 * or a non-stop finish), gracefully falls back to the regex parsePlan path —
 * so a weak NIM model degrades to the old behavior instead of failing the job.
 */
export function defaultPlan(modelId: string): PlanCall {
  return async (query) => {
    try {
      const r = await generateText({
        model: getLanguageModel(modelId),
        instructions: PLAN_SYSTEM,
        output: Output.object({ schema: planSchema, name: "research_plan" }),
        prompt: planPrompt(query),
        maxOutputTokens: 800,
      });
      const sqs = (r.output?.subQueries ?? [])
        .map((s) => (typeof s === "string" ? s.trim() : ""))
        .filter(Boolean);
      return sqs.length ? sqs.slice(0, MAX_SUB_QUERIES) : [query];
    } catch {
      // Any structured-output failure (no object, or the model refuses/pipes
      // plain text) → regex fallback on a plain text call. Graceful, never fatal.
      const raw = await defaultLlm(modelId)(planPrompt(query), {
        system: PLAN_SYSTEM,
        maxTokens: 400,
      });
      return parsePlan(raw, query);
    }
  };
}

export async function* runResearch(input: {
  query: string;
  modelId: string;
  deps?: ResearchDeps;
}): AsyncGenerator<ResearchProgress> {
  const deps = input.deps ?? {};
  const llm = deps.llm ?? defaultLlm(input.modelId);
  const search = deps.search ?? defaultSearch;
  const job: ResearchProgress = { status: "running", step: 0, totalSteps: 1, steps: [] };
  const snapshot = (p: Partial<ResearchProgress>): ResearchProgress => {
    Object.assign(job, p);
    return { ...job, steps: [...job.steps] };
  };

  try {
    yield snapshot({});

    // 1. Plan — structured (Output.object) by default; an injected `plan`
    // overrides; a test-injected `llm` keeps the old parsePlan path so canned
    // raw-text fixtures still drive the loop. Graceful on any plan failure.
    const plan =
      deps.plan ??
      (deps.llm
        ? async (q: string) =>
            parsePlan(await (deps.llm as LLMCall)(planPrompt(q), { system: PLAN_SYSTEM, maxTokens: 400 }), q)
        : defaultPlan(input.modelId));
    const subQueries = await plan(input.query).catch(() => [input.query]);
    yield snapshot({ totalSteps: subQueries.length, steps: subQueries });

    // 2. Gather evidence.
    const evidence: string[] = [];
    for (let i = 0; i < subQueries.length; i++) {
      try {
        const results = await search(subQueries[i]);
        for (const r of results) {
          const body = (r.content ?? "").trim();
          evidence.push(
            `### [${r.title}](${r.url})\n` +
              (body ? body : `(no snippet available for ${r.url})`),
          );
        }
      } catch {
        /* a single failed search step is skipped, never fatal */
      }
      yield snapshot({ step: i + 1 });
    }

    if (!evidence.length) {
      yield snapshot({
        status: "error",
        error: "No usable web results were returned — try again or rephrase.",
      });
      return;
    }

    // 3. Synthesize → final report, carried by the last snapshot.
    const report = await llm(
      `Original question:\n${input.query}\n\nEvidence collected (truncated per source):\n\n` +
        evidence.join("\n\n"),
      { system: SYNTH_SYSTEM, maxTokens: 3000 },
    );
    yield snapshot({ report: report.trim(), status: "done" });
  } catch (err) {
    yield snapshot({ status: "error", error: err instanceof Error ? err.message : String(err) });
  }
}
