// One chat turn: the server owns history, runs the model once, and saves what the stream produced.

import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  type UIMessage,
} from "ai";
import { auth } from "@clerk/nextjs/server";
import { after } from "next/server";

import { allowedModelIds, getDefaultChatModel, getModelById, isImageModel, isVideoModel } from "@/lib/ai/models";
import { isModelRequestAllowed } from "@/lib/ai/model-allowlist";
import { hasNimKey } from "@/lib/ai/nim-keys";
import { isOverDailyTokenCap, persistChatTitle } from "@/lib/chat/db";
import { supersedePending } from "@/lib/chat/decisions";
import { generateReply, userFacingError } from "@/lib/chat/generate";
import { openTurn } from "@/lib/chat/open-turn";
import { reportError } from "@/lib/errors/report";
import { persistUIStream } from "@/lib/chat/persist";
import { clearReplyStream, publishReplyStream } from "@/lib/chat/resume";
import { titleForTurn, titleOrNull } from "@/lib/chat/title";
import { streamImageGeneration } from "@/lib/chat/image-turn";
import { saveAssistantMessage, watchStopRequest } from "@/lib/chat/store";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";
import { bodySchema } from "./schema";

export const runtime = "nodejs";
export const maxDuration = 300;

const TURN_BUDGET_MS = 270_000;
const FINAL_SAVE_WAIT_MS = 5_000;

const fail = (status: number, error: string, message?: string) => Response.json({ error, message }, { status });

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "bad_request");
  const body = parsed.data;
  const chatId = body.id;

  const { userId: authId } = await auth();
  if (!authId && !BYPASS_CLERK) return fail(401, "unauthorized");
  const userId = authId ?? DEV_USER_ID;

  if (await isOverDailyTokenCap(userId)) {
    return fail(429, "daily_token_cap_reached", "Daily generation limit reached. Try again tomorrow.");
  }
  if (body.model && !isModelRequestAllowed(body.model, allowedModelIds, process.env.LEOPARD_ENABLED_MODELS)) {
    return fail(400, "model_not_allowed", `Model '${body.model}' is not enabled for this deployment.`);
  }
  const modelId = body.model ?? getDefaultChatModel().id;
  if (isVideoModel(modelId)) return fail(400, "video_unsupported", "Video generation is not available in chat.");
  if (getModelById(modelId)?.provider === "nim" && !hasNimKey()) {
    return fail(500, "missing_key", "NVIDIA_API_KEY not configured on server");
  }

  const turn = await openTurn({
    chatId,
    userId,
    modelId,
    message: body.message as unknown as UIMessage,
    trigger: body.trigger,
  });
  if ("error" in turn) return fail(turn.status, turn.error);
  const { history, continuation } = turn;
  const assistantId = continuation?.id ?? generateId();

  if (isImageModel(modelId)) {
    return streamImageGeneration({
      request,
      messages: history,
      modelId,
      userId,
      assistantId,
      onText: (text) =>
        saveAssistantMessage(
          chatId,
          userId,
          { id: assistantId, role: "assistant", parts: [{ type: "text", text }] },
          "completed",
          modelId,
        ),
    });
  }

  const stop = new AbortController();
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(TURN_BUDGET_MS)]);
  const stopWatching = watchStopRequest(chatId, () => stop.abort("stopped by user"));
  const streamId = generateId();

  const titled = titleForTurn({ chatId, userId, messages: history }).catch((error) => {
    console.warn("[title] failed:", String(error).slice(0, 300));
    return null;
  });
  const titleSaved = titled
    .then(async (title) => {
      if (title) await persistChatTitle({ chatId, userId, title });
    })
    .catch((error) => console.warn("[title] save failed:", String(error).slice(0, 300)));

  let closeTools = async () => {};
  let answeredBy = () => modelId;

  const stream = createUIMessageStream({
    originalMessages: history,
    generateId: () => assistantId,
    onError: userFacingError,
    execute: async ({ writer }) => {
      const reply = await generateReply({
        writer,
        history,
        continuation: Boolean(continuation),
        chatId,
        userId,
        modelId,
        assistantId,
        signal,
        stopped: () => stop.signal.aborted,
        body,
      });
      closeTools = reply.close;
      answeredBy = reply.answeredBy;
      writer.merge(reply.stream);
      const title = await titleOrNull(titled, signal);
      if (title) writer.write({ type: "data-chat-title", data: title, transient: true });
    },
  });

  const [toClient, toStore] = stream.tee();

  const persisted = persistUIStream({
    stream: toStore,
    messageId: assistantId,
    initial: continuation,
    save: (reply, status) =>
      saveAssistantMessage(
        chatId,
        userId,
        status === "completed" && signal.aborted ? { ...reply, parts: supersedePending(reply.parts) } : reply,
        status,
        answeredBy(),
      ).catch((error) => {
        void reportError("saving a reply", error);
        throw error;
      }),
  }).catch((error) => console.warn("[persist] failed:", String(error).slice(0, 200)));

  const cleanup = persisted.then(async () => {
    stopWatching();
    await clearReplyStream(chatId, streamId);
    await closeTools().catch(() => {});
    await titleSaved;
  });
  after(cleanup);

  return createUIMessageStreamResponse({
    stream: toClient.pipeThrough(
      new TransformStream({
        flush: () => Promise.race([persisted, new Promise<void>((resolve) => setTimeout(resolve, FINAL_SAVE_WAIT_MS))]),
      }),
    ),
    consumeSseStream: ({ stream: sse }) => publishReplyStream(chatId, streamId, sse, after),
  });
}
