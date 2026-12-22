// Builds the model request for one turn and returns its UI stream, with up to two fallback models that can see the turn's images
// and takes over or continues a cut-off reply, and one tool-free answer pass when a turn ends with no visible answer.

import { streamText, toUIMessageStream, type ModelMessage, type UIMessage, type UIMessageChunk, type UIMessageStreamWriter } from "ai";

import { getCapabilities, getModelById, nimReasoningProviderOptions } from "@/lib/ai/models";
import { outputReserveFor, resolveLevelFor, stepEffort } from "@/lib/ai/effort-tiers";
import { systemPrompt } from "@/lib/ai/prompts";
import { getLanguageModel } from "@/lib/ai/providers";
import { loadPageImage, pageImagesMessage } from "@/lib/tools/web-fetch/page-images";
import { repairToolCall } from "@/lib/tools/repair";
import { isSemanticMemoryEnabled } from "@/lib/ai/embeddings";
import { loadMcpTools } from "@/lib/mcp/connect";
import { resolvePromptPicks } from "@/lib/mcp/prompts";
import { summaryBlock } from "@/lib/ai/chat-context";
import { resolveOutputStyleDirective } from "@/lib/ai/output-styles";
import { buildFallbackModelChain, isFallbackableErrorText } from "@/lib/ai/fallback";
import { statusFromRows } from "@/lib/ai/model-status";
import { chatUsageTelemetry } from "@/lib/ai/telemetry";
import {
  getChatContext,
  listUserMcpServers,
  listUserSkills,
  listUserMemories,
  readModelHealth,
  recordAudit,
  recordModelDown,
  semanticRankMemories,
} from "@/lib/chat/db";
import { reportError } from "@/lib/errors/report";
import { getHistoryBudget } from "@/lib/token-estimator";
import { streamWithFallback } from "./fallback-stream";
import { answerIfSilent } from "./answer-if-silent";
import { declinedTools, spentTools } from "@/lib/tools/parts";
import { buildModelMessages, fixedOverheadTokens, stripUnsupportedFileParts } from "./model-messages";
import { getTextFromUIMessage } from "./title";
import { approvalPolicy } from "@/lib/tools/approval";
import { SYNTHESIS_NUDGE, guardStep, stopAfterMaxSteps } from "@/lib/tools/loop";
import { turnTools } from "@/lib/tools/turn";

const FIRST_CHUNK_MS = 60_000;
const FIRST_CHUNK_WITH_MEDIA_MS = 90_000;
const CHUNK_GAP_MS = 120_000;

export function userFacingError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  console.error("[chat] stream error:", text.slice(0, 500));
  if (/timeout|timed out/i.test(text)) return "The model took too long to answer. Try again, or pick another model.";
  if (/401|unauthorized|api key/i.test(text)) return "The selected model's API key is not configured on the server.";
  if (/unavailable|overloaded|\b5\d\d\b/i.test(text)) return "The model's provider is having trouble right now. Try again in a minute, or pick another model.";
  return "Oops, an error occurred while generating the response.";
}

export async function generateReply({
  writer,
  history,
  continuation,
  chatId,
  userId,
  modelId,
  assistantId,
  signal,
  stopped,
  body,
}: {
  writer: UIMessageStreamWriter;
  history: UIMessage[];
  continuation: boolean;
  chatId: string;
  userId: string;
  modelId: string;
  assistantId: string;
  signal: AbortSignal;
  stopped: () => boolean;
  body: { reasoning?: string; styleRequested?: string; skills?: string[]; webFetch?: boolean; timeZone?: string };
}) {
  const modelConfig = getModelById(modelId);
  const audit = (event: string, fields: Record<string, string | undefined>) =>
    void recordAudit({ assistantId, chatId, userId, event, ...fields } as never);

  const [servers, userSkills, health] = await Promise.all([
    listUserMcpServers(userId),
    listUserSkills(userId),
    readModelHealth(),
  ]);
  const mcp = await loadMcpTools(servers);
  const lastUser = history.findLast((m) => m.role === "user");
  const query = lastUser ? getTextFromUIMessage(lastUser) : "";
  let answered = modelId;
  const tools = turnTools({
    writer,
    userId,
    modelId: () => answered,
    request: query,
    earlierDocuments: writtenDocuments(history),
    signal,
    webFetchEnabled: body.webFetch !== false,
    mcpTools: mcp.tools as never,
    userSkills,
  });

  const mcpPrompts = await resolvePromptPicks(servers, query);
  const memories =
    process.env.LEOPARD_MEMORY !== "0"
      ? isSemanticMemoryEnabled()
        ? await semanticRankMemories({ userId, query })
        : await listUserMemories(userId)
      : undefined;
  const chatContext = await getChatContext(chatId, userId);
  const instructionsFor = (summary: string | undefined) =>
    systemPrompt({
      requestHints: { timeZone: body.timeZone },
      supportsTools: true,
      availableTools: Object.keys(tools),
      memories,
      userSkills,
      skills: [...(body.skills ?? []), ...mcpPrompts].filter((s) => s.trim().length > 0).slice(0, 20),
      styleDirective: resolveOutputStyleDirective({ style: body.styleRequested }),
      chatContext: summaryBlock(summary),
    });

  const outputReserve = outputReserveFor(
    modelConfig?.reasoningConfig,
    resolveLevelFor(modelConfig?.reasoningConfig, body.reasoning as never),
  );
  const budget = getHistoryBudget(
    modelConfig?.contextWindow ?? 128_000,
    fixedOverheadTokens(instructionsFor(chatContext?.summary), tools),
    outputReserve,
  );
  const context = await buildModelMessages({ history, budget, chatContext, chatId, userId });
  if (context.folded && context.summary) {
    writer.write({ type: "data-compaction", data: context.summary, transient: true });
  }
  const sendReasoning = (await getCapabilities())[modelId]?.reasoning === true;

  const settled = continuation ? (history.at(-1)?.parts ?? []) : [];
  const declined = declinedTools(settled);
  const spent = [...spentTools(settled), ...declined];
  const instructions = [instructionsFor(context.summary), declinedNote(declined)].filter(Boolean).join("\n\n");
  const activeTools = Object.keys(tools).filter((name) => !spent.includes(name));
  const approve = approvalPolicy((toolName, decision, reason) => audit("approval", { toolName, decision, reason }), {
    names: spent,
    callIds: new Set(
      ((continuation ? history.at(-1)?.parts : []) ?? []).map((p) => (p as { toolCallId?: string }).toolCallId ?? ""),
    ),
  }, mcp.autoApprove);
  const needs = mediaKinds(context.messages);
  const firstChunkMs = needs.length ? FIRST_CHUNK_WITH_MEDIA_MS : FIRST_CHUNK_MS;
  const chain = buildFallbackModelChain(modelId, { max: 3, needs, status: statusFromRows(health) });
  const startedAt: number[] = [];
  const attempts = chain.map((attemptId, attempt) => (partial?: string) => {
    const config = getModelById(attemptId);
    answered = attemptId;
    startedAt[attempt] = Date.now();
    if (attemptId !== modelId) {
      writer.write({
        type: "data-fallback",
        data: { from: modelConfig?.name ?? modelId, to: config?.name ?? attemptId },
        transient: true,
      });
    }
    const level = resolveLevelFor(config?.reasoningConfig, body.reasoning as never);
    const accepts = config?.supportsVision ? (config.visionModalities ?? ["image"]) : [];
    const images = new Map<string, ReturnType<typeof loadPageImage>>();
    const loadImage = (url: string) => {
      if (!images.has(url)) images.set(url, loadPageImage(url, signal));
      return images.get(url)!;
    };
    const messages: ModelMessage[] = [
      ...stripUnsupportedFileParts(context.messages, accepts as ("image" | "video")[]),
      ...(partial ? cutOffReply(partial) : []),
    ];
    const result = streamText({
      model: getLanguageModel(attemptId),
      instructions,
      messages,
      tools,
      activeTools,
      repairToolCall,
      prepareStep: (async (step: Parameters<typeof guardStep>[0] & { stepNumber: number; messages: ModelMessage[] }) => {
        const guard = guardStep(step);
        const effort = stepEffort(config?.reasoningConfig, level, { stepNumber: step.stepNumber, final: guard.toolChoice === "none" });
        const prepared = effort === level ? guard : { ...guard, providerOptions: nimReasoningProviderOptions(config, effort) };
        const pageImages = accepts.includes("image") ? await pageImagesMessage(step.messages, loadImage) : null;
        return pageImages ? { ...prepared, messages: [...step.messages, pageImages] } : prepared;
      }) as never,
      stopWhen: stopAfterMaxSteps,
      maxOutputTokens: outputReserve,
      abortSignal: signal,
      timeout: { firstChunkMs, chunkMs: CHUNK_GAP_MS },
      ...(approve ? { toolApproval: approve as never } : {}),
      providerOptions: {
        ...(config?.gatewayOrder ? { gateway: { order: config.gatewayOrder } } : {}),
        ...nimReasoningProviderOptions(config, level),
      },
      telemetry: {
        functionId: "chat-turn",
        recordInputs: false,
        recordOutputs: false,
        integrations: [chatUsageTelemetry({ chatId, userId })],
      },
      onToolExecutionEnd: (event: { toolCall?: { toolName?: string } }) =>
        audit("tool-execution", { toolName: String(event?.toolCall?.toolName ?? "") }),
    });
    const ui = (stream: typeof result.stream) =>
      toUIMessageStream({
        stream,
        tools,
        sendReasoning,
        onError: userFacingError,
        originalMessages: continuation ? history : undefined,
      }) as ReadableStream<UIMessageChunk>;
    return answerIfSilent(ui(result.stream), async (why) => {
      const gathered = await result.responseMessages;
      const effort = stepEffort(config?.reasoningConfig, level, { stepNumber: 1, final: true });
      const pass = streamText({
        model: getLanguageModel(attemptId),
        instructions: `${instructions}\n\n${SYNTHESIS_NUDGE}`,
        messages: [...messages, ...gathered, { role: "user", content: why === "cut-off" ? LENGTH_CUT_NUDGE : SILENT_TURN_NUDGE }],
        maxOutputTokens: outputReserve,
        abortSignal: signal,
        timeout: { firstChunkMs, chunkMs: CHUNK_GAP_MS },
        providerOptions: {
          ...(config?.gatewayOrder ? { gateway: { order: config.gatewayOrder } } : {}),
          ...nimReasoningProviderOptions(config, effort),
        },
      });
      return ui(pass.stream);
    }, stopped);
  });

  const worthRetrying = (errorText: string) =>
    !stopped() && (/timeout|timed out|too long|aborted/i.test(errorText) || isFallbackableErrorText(errorText));

  return {
    stream: streamWithFallback(
      attempts,
      worthRetrying,
      {
        report: (attempt, reason, silent, final) => {
          console.warn(
            `[chat] ${chain[attempt]} failed after ${Date.now() - (startedAt[attempt] ?? Date.now())}ms${needs.length ? ` with ${needs.join("+")}` : ""}:`,
            reason.slice(0, 300),
          );
          if (silent && !stopped() && /timeout|timed out|too long/i.test(reason)) void recordModelDown(chain[attempt]);
          if (final && !stopped()) void reportError(`chat with ${chain[attempt]}`, reason);
        },
        explain: (reason) =>
          !stopped() && /timeout|timed out/i.test(reason)
            ? `${getModelById(answered)?.name ?? answered} took too long to answer. Try again, or pick another model.`
            : undefined,
      },
    ),
    close: () => mcp.close(),
    answeredBy: () => answered,
  };
}

const declinedNote = (tools: string[]) =>
  tools.length > 0 &&
  `The user just declined your request to use ${tools.join(" and ")}. Respect that: do not work around it with another tool and do not say the tool is missing. Say in one short sentence that you did not do it because they declined, then help with what you already know.`;

const LENGTH_CUT_NUDGE =
  "Your reply above was cut off by the length limit. Continue it from exactly where it stopped, without repeating any of it or mentioning the cut.";

const SILENT_TURN_NUDGE =
  "You finished thinking and using tools but wrote no answer. Answer my last message now from what you gathered above.";

export function writtenDocuments(history: UIMessage[]): { id: string; title: string }[] {
  return history.flatMap((m) =>
    m.parts.flatMap((part) => {
      const p = part as { type: string; output?: { id?: unknown; title?: unknown } };
      const made = p.type === "tool-createDocument" && typeof p.output?.id === "string" && typeof p.output.title === "string";
      return made ? [{ id: p.output!.id as string, title: p.output!.title as string }] : [];
    }),
  );
}

function mediaKinds(messages: ModelMessage[]): ("image" | "video")[] {
  const kinds = new Set<"image" | "video">();
  for (const m of messages) {
    if (m.role !== "user" || !Array.isArray(m.content)) continue;
    for (const p of m.content as Array<{ type?: string; mediaType?: string }>) {
      const kind = p.type === "file" ? (p.mediaType ?? "").split("/")[0] : "";
      if (kind === "image" || kind === "video") kinds.add(kind);
    }
  }
  return [...kinds];
}

export function cutOffReply(partial: string): ModelMessage[] {
  return [
    { role: "assistant", content: partial },
    { role: "user", content: "Your reply above was cut off by a connection error. Continue it from exactly where it stopped, without repeating any of it or mentioning the error." },
  ];
}
