// Picks how a message is drawn: the user's own words, or a reply.
"use client";

import { memo } from "react";
import { motion } from "framer-motion";
import type { ChatMessage } from "@/lib/types";
import { ThinkingIndicator } from "./leopard/thinking-indicator";
import { AssistantMessage } from "./message/assistant-message";
import { UserMessage } from "./message/user-message";

export { getMessageText } from "@/lib/chat/message-segments";

export const PreviewMessage = memo(function PreviewMessage({
  message,
  isLast,
  status,
  hideSpawnCard = false,
  hideReasoning = false,
}: {
  message: ChatMessage;
  isLast: boolean;
  status: string;
  hideSpawnCard?: boolean;
  hideReasoning?: boolean;
}) {
  if (message.role === "user") return <UserMessage message={message} />;
  return (
    <AssistantMessage
      message={message}
      isStreaming={isLast && status === "streaming"}
      hideAgents={hideSpawnCard}
      hideReasoning={hideReasoning}
    />
  );
});

export function ThinkingMessage() {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="max-w-3xl mx-auto">
      <div className="flex items-start gap-3 py-5">
        <ThinkingIndicator className="max-w-none" label="Working" />
      </div>
    </motion.div>
  );
}
