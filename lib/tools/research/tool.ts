// Φ-docs · deep-research — model tool.
//
// When the user asks something that benefits from genuine multi-source study,
// the model hands it to the research worker (lib/ai/research/worker). The tool
// runs the plan → search → synthesize loop inside the turn and streams each
// progress snapshot as a preliminary result, so its row shows live progress;
// the last result carries the markdown report for the model to answer from.
//
// Gating: on by default, LEOPARD_DEEP_RESEARCH=0 turns it off. The route treats
// it as low-risk (auto-approve unless TOOL_APPROVAL_RULES explicitly deny).

import { tool } from "ai";
import { z } from "zod";
import { runResearch } from "@/lib/ai/research/worker";

export type ResearchToolContext = { modelId: () => string };

const MAX_QUERY = 2000;

export const researchTools = ({ modelId }: ResearchToolContext) => ({
  // Member tool names: key prefix `research_` so the route's gate can treat
  // the whole family as low-risk and rules can scope it (`research_=deny`).
  research_deep: tool({
    description:
      "Run deep research on a question: plan sub-queries, search the web per " +
      "sub-query, and produce a complete cited markdown report. Progress shows " +
      "in the chat while it runs and the report comes back as this tool's result; " +
      "answer the user from it, keeping its citations. Use it when the user wants " +
      "breadth (several viewpoints, facts checked across sources), not a quick answer.",
    inputSchema: z.object({
      query: z
        .string()
        .max(MAX_QUERY)
        .describe("The research question to investigate, stated as plainly as the user asked."),
    }),
    async *execute({ query }) {
      yield* runResearch({ query, modelId: modelId() });
    },
  }),
});
