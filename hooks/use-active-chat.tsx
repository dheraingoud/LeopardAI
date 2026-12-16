"use client";
// Chat state for the open conversation: useChat while a turn is live, the database after a reload.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useChat, type UseChatHelpers } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { nanoid } from "nanoid";
import { useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { getDefaultChatModel, getModelById } from "@/lib/ai/models";
import { chatReasoningKey, resolveLevelFor, savedChatReasoning } from "@/lib/ai/effort-tiers";
import type { ReasoningLevel } from "@/lib/nim";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";
import { normalizeUIMessageParts } from "@/lib/ai/message-parts";
import { isPendingApprovalPart } from "@/lib/approval-target";
import { getInvokedSkillBodies } from "@/lib/skill-store";
import { useSettingsStore } from "@/hooks/use-settings-store";
import { useSkillLibrary } from "@/hooks/use-skill-library";
import { useUserSkills } from "@/hooks/use-user-skills";
import { useModelFallbackNotice } from "@/hooks/use-model-fallback-notice";
import { useUserPrefs } from "@/hooks/use-user-prefs";
import { getPrefsSnapshot } from "@/lib/prefs-cache";
import { stashPendingMessage, takePendingMessage, hasPendingMessage, type PendingPart } from "@/lib/draft-chat";
import type { ArtifactKind, ChatMessage } from "@/lib/types";

const FUNCTION_CEILING_MS = 310_000;

export type UIArtifact = {
  documentId: string;
  title: string;
  kind: ArtifactKind;
  content: string;
  status: "streaming" | "idle";
  isVisible: boolean;
};

type ActiveChatContextValue = UseChatHelpers<ChatMessage> & {
  chatMeta: Doc<"chats"> | null;
  isLoading: boolean;
  currentModelId: string;
  setCurrentModel: (id: string) => void;
  currentReasoning: ReasoningLevel | undefined;
  setReasoning: (level: ReasoningLevel) => void;
  votesByMessage: Map<string, { value: string; reasons?: string[]; note?: string }>;
  setMessageFeedback: (messageId: string, value: "up" | "down" | null, reasons?: string[], note?: string) => void;
  artifact: UIArtifact | null;
  setArtifact: (a: UIArtifact | null) => void;
  stopGeneration: () => void;
  isDraft: boolean;
  regenerateMessage: (messageId: string) => void;
  editMessage: (messageId: string) => Promise<unknown>;
  editToComposer: (messageId: string, text: string) => void;
  approveAndResume: (approvalId: string, approved: boolean, reason?: string) => void;
  serverStreaming: boolean;
  getSiblings: (messageId: string) => string[];
  retrying: boolean;
  lastErrorReason: string;
  stallSignal: { attempt: number; maxRetries: number; delayMs: number } | null;
  compactionNotice: boolean;
  dismissCompactionNotice: () => void;
};

const ActiveChatContext = createContext<ActiveChatContextValue | null>(null);

type ToolishPart = { type: string; state?: string; toolCallId?: string; approval?: { id?: string } };

const ERROR_COPY: Array<[RegExp, string]> = [
  [/took too long to answer/i, "The model took too long to answer — try again or pick another model."],
  [/empty.*(content|response)/i, "The model returned an empty response — try asking again."],
  [/Protocol|stream.*(mismatch|interrupted)|Response body is empty|network/i, "The response stream was interrupted — check your connection and retry."],
  [/daily_token_cap/i, "Daily generation limit reached. Try again tomorrow."],
  [/rate.?limit|429/i, "Too many requests right now — wait a moment and retry."],
  [/API key|401|Authentication/i, "Model authentication failed — check your API credentials."],
];

function toChatMessage(row: Doc<"messages">): ChatMessage {
  return {
    id: row.id ?? String(row._id),
    role: row.role,
    metadata: {
      ...(row.status === "streaming" ? { serverStreaming: true } : {}),
      ...(typeof row.createdAt === "number" ? { createdAt: row.createdAt } : {}),
    } as ChatMessage["metadata"],
    parts: normalizeUIMessageParts(
      row.parts ?? (row.content ? [{ type: "text", text: row.content }] : []),
    ) as ChatMessage["parts"],
  };
}

const textOf = (message: ChatMessage | undefined) =>
  (message?.parts ?? [])
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n");

const isOpenQuestion = (part: ToolishPart) => part.type === "tool-askUser" && part.state === "input-available";

const isAwaitingUser = (part: ToolishPart) => isOpenQuestion(part) || isPendingApprovalPart(part);

const wasDecided = (row: Doc<"messages">) =>
  ((row.parts ?? []) as Array<ToolishPart & { approval?: { approved?: boolean } }>).some(
    (p) => typeof p.approval?.approved === "boolean" || p.type === "tool-askUser",
  );

export function ActiveChatProvider({ chatId, children }: { chatId: string; children: ReactNode }) {
  const { user } = useUser();
  const router = useRouter();
  const uid: string | undefined = user?.id ?? (BYPASS_CLERK ? DEV_USER_ID : undefined);
  const isDraft = chatId === "draft";
  const badId = !isDraft && !/^[a-z0-9]{16,64}$/.test(chatId);
  const convexChatId = chatId as Id<"chats">;

  const chatMetaRaw = useQuery(api.chats.get, isDraft || badId || !uid ? "skip" : { chatId: convexChatId, userId: uid });
  const chatMeta = badId ? null : chatMetaRaw;
  const convexMessages = useQuery(
    api.messages.list,
    isDraft || badId || !uid ? "skip" : { chatId: convexChatId, userId: uid },
  );
  const convexVotes = useQuery(api.votes.getByChat, isDraft || badId ? "skip" : { chatId: convexChatId });

  const votesByMessage = useMemo(() => {
    const map = new Map<string, { value: string; reasons?: string[]; note?: string }>();
    for (const vote of convexVotes ?? []) {
      const value =
        vote.value === "up" || vote.value === "down"
          ? vote.value
          : vote.isUpvoted === true
            ? "up"
            : vote.isUpvoted === false
              ? "down"
              : null;
      if (value) map.set(vote.messageId, { value, reasons: vote.reasons, note: vote.note });
    }
    return map;
  }, [convexVotes]);

  const createChat = useMutation(api.chats.create);
  const deleteAfterTimestamp = useMutation(api.messages.deleteAfterTimestamp);
  const updateModel = useMutation(api.chats.updateModel);
  const requestAbort = useMutation(api.chats.requestAbort);
  const settleStreaming = useMutation(api.messages.settleStreaming);
  const documentsSave = useMutation(api.documents.save);
  const setFeedbackMutation = useMutation(api.votes.setFeedback);
  useSkillLibrary();
  useUserSkills();
  const userPrefs = useUserPrefs();

  const [currentModelId, setCurrentModelIdState] = useState<string>(() => getDefaultChatModel().id);
  const currentModelIdRef = useRef(currentModelId);
  const hasSyncedModelRef = useRef(false);
  useEffect(() => {
    currentModelIdRef.current = currentModelId;
  }, [currentModelId]);
  useEffect(() => {
    if (!chatMeta?.model || hasSyncedModelRef.current) return;
    hasSyncedModelRef.current = true;
    setCurrentModelIdState(getModelById(chatMeta.model) ? chatMeta.model : getDefaultChatModel().id);
  }, [chatMeta?.model]);
  useEffect(() => {
    if (!isDraft || hasSyncedModelRef.current) return;
    const last = getPrefsSnapshot().lastModel ?? userPrefs.prefs.lastModel;
    if (!last || !getModelById(last)) return;
    hasSyncedModelRef.current = true;
    setCurrentModelIdState(last);
  }, [isDraft, userPrefs.prefs.lastModel]);

  const draftReasoningRef = useRef<{ model: string; level: ReasoningLevel } | null>(null);
  const resolveReasoningFor = useCallback(
    (mid: string, cid: string, saved?: Record<string, string>): ReasoningLevel | undefined => {
      const cfg = getModelById(mid)?.reasoningConfig;
      if (!cfg?.enabled || !cfg.toggleable || !cfg.param) return undefined;
      if (cid !== "draft") return savedChatReasoning(cfg, saved, cid, mid);
      const draft = draftReasoningRef.current;
      return resolveLevelFor(cfg, draft?.model === mid ? draft.level : undefined);
    },
    [],
  );
  const [currentReasoning, setCurrentReasoning] = useState<ReasoningLevel | undefined>(undefined);
  useEffect(() => {
    setCurrentReasoning(resolveReasoningFor(currentModelId, chatId, getPrefsSnapshot().reasoning));
  }, [currentModelId, chatId, userPrefs.prefs.reasoning, resolveReasoningFor]);

  const uidRef = useRef(uid);
  useEffect(() => {
    uidRef.current = uid;
  }, [uid]);

  const [artifact, setArtifact] = useState<UIArtifact | null>(null);
  const draftArtifact = useRef({ id: "", kind: "text" as ArtifactKind, title: "", content: "" });
  const [compactionNotice, setCompactionNotice] = useState(false);
  const [lastErrorReason, setLastErrorReason] = useState("");
  const [siblings, setSiblings] = useState<Record<string, string[]>>({});
  const decidedRef = useRef(false);

  const transport = useMemo(
    () =>
      new DefaultChatTransport<ChatMessage>({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages, trigger, body }) => {
          const model = typeof body?.model === "string" ? body.model : currentModelIdRef.current;
          return {
            body: {
              id,
              message: messages.at(-1),
              trigger,
              model,
              reasoning: resolveReasoningFor(model, id, getPrefsSnapshot().reasoning),
              skills: getInvokedSkillBodies(textOf(messages.findLast((m) => m.role === "user"))),
              webFetch: useSettingsStore.getState().webFetchEnabled,
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            },
          };
        },
      }),
    [resolveReasoningFor],
  );

  const showArtifact = (status: UIArtifact["status"]) => {
    const draft = draftArtifact.current;
    setArtifact({
      documentId: draft.id,
      title: draft.title,
      kind: draft.kind,
      content: draft.content,
      status,
      isVisible: true,
    });
  };

  const chat = useChat<ChatMessage>({
    id: chatId,
    generateId: nanoid,
    transport,
    experimental_throttle: 100,
    sendAutomaticallyWhen: ({ messages }) => {
      const last = messages.at(-1);
      if (!decidedRef.current || last?.role !== "assistant") return false;
      if ((last.parts as ToolishPart[]).some(isAwaitingUser)) return false;
      decidedRef.current = false;
      return true;
    },
    onError: (error) => {
      const raw = String(error?.message ?? error ?? "");
      console.error("[chat] stream error:", raw);
      setLastErrorReason(raw);
      toast.error(ERROR_COPY.find(([re]) => re.test(raw))?.[1] ?? "Something went wrong streaming the response — try again.");
    },
    onData: (part) => {
      const draft = draftArtifact.current;
      switch (part.type) {
        case "data-fallback":
          useModelFallbackNotice.getState().show(part.data);
          return;
        case "data-compaction":
          setCompactionNotice(true);
          return;
        case "data-kind":
          draft.kind = part.data;
          showArtifact("streaming");
          return;
        case "data-id":
          draft.id = part.data;
          showArtifact("streaming");
          return;
        case "data-title":
          draft.title = part.data;
          showArtifact("streaming");
          return;
        case "data-clear":
          draft.content = "";
          showArtifact("streaming");
          return;
        case "data-textDelta":
          draft.content += part.data;
          showArtifact("streaming");
          return;
        case "data-finish": {
          setArtifact((a) => (a ? { ...a, status: "idle" } : a));
          const u = uidRef.current;
          if (!u || !draft.id) return;
          void documentsSave({
            id: draft.id,
            title: draft.title || "Untitled",
            kind: draft.kind,
            content: draft.content,
            userId: u,
          }).catch(() => toast.error("Failed to save artifact"));
          return;
        }
        default:
          return;
      }
    },
  });

  const chatRef = useRef(chat);
  chatRef.current = chat;

  const hydratedRef = useRef(false);
  const [following, setFollowing] = useState(false);
  useEffect(() => {
    if (isDraft || hydratedRef.current || convexMessages === undefined) return;
    hydratedRef.current = true;
    if (chatRef.current.messages.length > 0) return;
    const rows = convexMessages.map(toChatMessage);
    const tail = convexMessages.at(-1);
    if (tail?.role !== "assistant" || tail.status !== "streaming") {
      chatRef.current.setMessages(rows);
      if (tail?.role === "user") void chatRef.current.resumeStream();
      return;
    }
    if (wasDecided(tail)) {
      chatRef.current.setMessages(rows);
      setFollowing(true);
      return;
    }
    const tailId = rows.at(-1)!.id;
    chatRef.current.setMessages(rows.slice(0, -1));
    void chatRef.current.resumeStream().then(() => {
      if (!chatRef.current.messages.some((m) => m.id === tailId)) setFollowing(true);
    });
  }, [isDraft, convexMessages]);

  useEffect(() => {
    if (!following || !convexMessages) return;
    chatRef.current.setMessages(convexMessages.map(toChatMessage));
    if (convexMessages.at(-1)?.status !== "streaming") setFollowing(false);
  }, [following, convexMessages]);

  const convexMessagesRef = useRef(convexMessages);
  convexMessagesRef.current = convexMessages;
  useEffect(() => {
    if (!following) return;
    const timer = setTimeout(() => {
      const tail = convexMessagesRef.current?.at(-1);
      const u = uidRef.current;
      if (tail && u) void settleStreaming({ messageId: tail._id, userId: u }).catch(() => {});
      setFollowing(false);
    }, FUNCTION_CEILING_MS);
    return () => clearTimeout(timer);
  }, [following, settleStreaming]);

  const pendingSentRef = useRef(false);
  useEffect(() => {
    if (isDraft || pendingSentRef.current) return;
    const pending = takePendingMessage(chatId);
    if (!pending?.parts.length) return;
    pendingSentRef.current = true;
    hydratedRef.current = true;
    if (pending.model && pending.model !== currentModelIdRef.current) {
      currentModelIdRef.current = pending.model;
      setCurrentModelIdState(pending.model);
      hasSyncedModelRef.current = true;
    }
    setTimeout(() => void chatRef.current.sendMessage({ parts: pending.parts } as never), 0);
  }, [isDraft, chatId]);

  const setCurrentModel = useCallback(
    (id: string) => {
      setCurrentModelIdState(id);
      currentModelIdRef.current = id;
      userPrefs.update({ lastModel: id });
      const u = uidRef.current;
      if (!isDraft && u) void updateModel({ chatId: convexChatId, userId: u, model: id });
    },
    [isDraft, convexChatId, updateModel, userPrefs.update],
  );

  const setReasoning = useCallback(
    (level: ReasoningLevel) => {
      setCurrentReasoning(level);
      if (isDraft) {
        draftReasoningRef.current = { model: currentModelId, level };
        return;
      }
      userPrefs.update({
        reasoning: { ...getPrefsSnapshot().reasoning, [chatReasoningKey(chatId, currentModelId)]: level },
      });
    },
    [isDraft, currentModelId, chatId, userPrefs.update],
  );

  const setMessageFeedback = useCallback(
    (messageId: string, value: "up" | "down" | null, reasons?: string[], note?: string) => {
      const u = uidRef.current;
      if (!u || isDraft || badId) return;
      void setFeedbackMutation({ chatId: convexChatId, messageId, userId: u, value, reasons, note });
    },
    [isDraft, badId, convexChatId, setFeedbackMutation],
  );

  const stopGeneration = useCallback(() => {
    const u = uidRef.current;
    decidedRef.current = false;
    if (isDraft || !u) {
      void chatRef.current.stop();
      return;
    }
    void requestAbort({ chatId: convexChatId, userId: u }).catch(() => void chatRef.current.stop());
  }, [isDraft, convexChatId, requestAbort]);

  const sendMessage = useCallback<ActiveChatContextValue["sendMessage"]>(
    async (message, options) => {
      setCompactionNotice(false);
      decidedRef.current = false;
      const current = chatRef.current;
      if (!isDraft) {
        if (current.messages.some((m) => (m.parts as ToolishPart[]).some(isAwaitingUser))) {
          current.setMessages(
            current.messages.map((m) => ({
              ...m,
              parts: (m.parts as ToolishPart[]).map((p) =>
                isPendingApprovalPart(p)
                  ? { ...p, state: "output-denied", approval: { ...p.approval, approved: false } }
                  : isOpenQuestion(p)
                    ? { ...p, state: "output-error", errorText: "Not answered." }
                    : p,
              ) as ChatMessage["parts"],
            })),
          );
        }
        return current.sendMessage(message, options);
      }
      const u = uidRef.current;
      if (!u) return;
      const parts =
        message && typeof message === "object" && "parts" in message
          ? (message.parts as PendingPart[])
          : [{ type: "text", text: String((message as { text?: string })?.text ?? "") } as PendingPart];
      current.setMessages([{ id: "draft-pending", role: "user", parts: parts as never }]);
      try {
        const id = await createChat({ userId: u, title: "New Chat", model: currentModelIdRef.current });
        stashPendingMessage(id, parts, currentModelIdRef.current);
        const draftLevel = draftReasoningRef.current;
        draftReasoningRef.current = null;
        if (draftLevel?.model === currentModelIdRef.current) {
          userPrefs.update({
            reasoning: { ...getPrefsSnapshot().reasoning, [chatReasoningKey(id, draftLevel.model)]: draftLevel.level },
          });
        }
        router.replace(`/chat/${id}`);
      } catch (error) {
        current.setMessages([]);
        const text = parts
          .filter((p): p is PendingPart & { type: "text" } => (p as { type?: string }).type === "text")
          .map((p) => p.text)
          .join("\n");
        if (text) window.dispatchEvent(new CustomEvent("composer:set-text", { detail: { text } }));
        toast.error("Couldn't start the chat — check your connection and send again. Your message is back in the box.");
        console.error("[draft-send] createChat failed", error);
      }
    },
    [isDraft, createChat, router, userPrefs.update],
  );

  const deleteFrom = useCallback(
    async (messageId: string) => {
      const u = uidRef.current;
      const row = convexMessagesRef.current?.find((m) => m.id === messageId);
      if (!isDraft && u && row) {
        await deleteAfterTimestamp({ chatId: convexChatId, timestamp: row.createdAt, userId: u });
      }
    },
    [isDraft, convexChatId, deleteAfterTimestamp],
  );

  const regenerateMessage = useCallback(
    (messageId: string) => {
      const { messages, regenerate } = chatRef.current;
      const index = messages.findIndex((m) => m.id === messageId);
      const outgoing = messages[index];
      const prompt = messages.slice(0, Math.max(index, 0)).findLast((m) => m.role === "user");
      const previous = textOf(outgoing);
      if (outgoing?.role === "assistant" && prompt && previous.trim()) {
        setSiblings((s) => ({ ...s, [prompt.id]: [...(s[prompt.id] ?? []), previous] }));
      }
      const isLast = index === messages.length - 1;
      void (isLast || index < 0 ? Promise.resolve() : deleteFrom(messageId))
        .then(() => regenerate(index < 0 ? undefined : { messageId }))
        .catch(() => toast.error("Couldn't regenerate"));
    },
    [deleteFrom],
  );

  const editMessage = useCallback(
    (messageId: string) =>
      deleteFrom(messageId).then(
        () => {
          chatRef.current.setMessages((prev) => {
            const index = prev.findIndex((m) => m.id === messageId);
            return index >= 0 ? prev.slice(0, index) : prev;
          });
          return true;
        },
        () => {
          toast.error("Couldn't edit that message — check your connection and try again.");
          return false;
        },
      ),
    [deleteFrom],
  );

  const editToComposer = useCallback(
    (messageId: string, text: string) => {
      void editMessage(messageId).then((edited) => {
        if (edited) window.dispatchEvent(new CustomEvent("composer:set-text", { detail: { text } }));
      });
    },
    [editMessage],
  );

  const approveAndResume = useCallback((approvalId: string, approved: boolean, reason?: string) => {
    decidedRef.current = true;
    const current = chatRef.current;
    const question = (current.messages.at(-1)?.parts as ToolishPart[] | undefined)?.find(
      (p) => isOpenQuestion(p) && p.toolCallId === approvalId,
    );
    if (question) {
      void current.addToolOutput({ tool: "askUser", toolCallId: approvalId, output: { answer: reason } } as never);
      return;
    }
    void current.addToolApprovalResponse({ id: approvalId, approved, reason });
  }, []);

  const getSiblings = useCallback(
    (messageId: string) => {
      const index = chat.messages.findIndex((m) => m.id === messageId);
      const prompt = chat.messages.slice(0, Math.max(index, 0)).findLast((m) => m.role === "user");
      return prompt ? (siblings[prompt.id] ?? []) : [];
    },
    [chat.messages, siblings],
  );

  const isLoading =
    !isDraft && !badId && !hasPendingMessage(chatId) && (chatMetaRaw === undefined || convexMessages === undefined);

  const value: ActiveChatContextValue = {
    ...chat,
    sendMessage,
    serverStreaming: following,
    retrying: false,
    lastErrorReason,
    stallSignal: null,
    compactionNotice,
    dismissCompactionNotice: () => setCompactionNotice(false),
    chatMeta: chatMeta ?? null,
    isLoading,
    currentModelId,
    setCurrentModel,
    currentReasoning,
    setReasoning,
    votesByMessage,
    setMessageFeedback,
    artifact,
    setArtifact,
    stopGeneration,
    isDraft,
    regenerateMessage,
    editMessage,
    editToComposer,
    approveAndResume,
    getSiblings,
  };

  return <ActiveChatContext.Provider value={value}>{children}</ActiveChatContext.Provider>;
}

export function useActiveChat(): ActiveChatContextValue {
  const ctx = useContext(ActiveChatContext);
  if (!ctx) throw new Error("useActiveChat must be used within <ActiveChatProvider>");
  return ctx;
}
