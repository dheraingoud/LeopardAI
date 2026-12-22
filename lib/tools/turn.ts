// Builds the tool set for one chat turn from the tool folders, honoring the feature switches.
import type { ToolSet, UIMessageStreamWriter } from "ai";
import { webFetch } from "./web-fetch/tool";
import { webSearch } from "./web-search/tool";
import { createDocument, type EarlierDocument } from "./create-document/tool";
import { renderWidget } from "./render-widget/tool";
import { presentUI } from "./present-ui/tool";
import { updateUI } from "./update-ui/tool";
import { askUser } from "./ask-user/tool";
import { memoryTools } from "./memory/tool";
import { researchTools } from "./research/tool";
import { agentsTools } from "./agents/tool";
import { loadSkill } from "./load-skill/tool";
import type { UserSkill } from "@/lib/chat/db";

export function turnTools({
  writer,
  userId,
  modelId,
  request,
  earlierDocuments,
  signal,
  webFetchEnabled,
  mcpTools,
  userSkills = [],
}: {
  writer: UIMessageStreamWriter;
  userId: string;
  modelId: () => string;
  request: string;
  earlierDocuments: EarlierDocument[];
  signal: AbortSignal;
  webFetchEnabled: boolean;
  mcpTools: ToolSet;
  userSkills?: UserSkill[];
}): ToolSet {
  const ask = { ...askUser(), execute: undefined };
  return {
    ...(webFetchEnabled ? { webFetch: webFetch({ dataStream: writer } as never) } : {}),
    webSearch: webSearch(),
    askUser: ask,
    ...(process.env.LEOPARD_MEMORY !== "0" ? memoryTools({ userId }) : {}),
    ...(process.env.LEOPARD_DEEP_RESEARCH !== "0" ? researchTools({ modelId }) : {}),
    ...(process.env.LEOPARD_MULTI_AGENTS !== "0"
      ? agentsTools({ dataStream: writer as never, userId, abortSignal: signal })
      : {}),
    createDocument: createDocument({ dataStream: writer as never, modelId, userId, request, earlier: earlierDocuments }),
    renderWidget: renderWidget(),
    presentUI: presentUI(),
    updateUI: updateUI(),
    loadSkill: loadSkill(userSkills),
    ...mcpTools,
  } as ToolSet;
}
