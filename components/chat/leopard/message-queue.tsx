// Leopard fork of the elements kit message-queue: hold messages typed while a
// run is streaming, flush them when it finishes.
"use client";

import { useCallback, useRef, useState } from "react";

export interface QueuedMessage {
  id: string;
  text: string;
}

// enqueue appends (returns the id); drain empties and returns what was held,
// in FIFO order, ready to send.
export function useMessageQueue() {
  const nextId = useRef(0);
  const listRef = useRef<QueuedMessage[]>([]);
  const [queued, setQueued] = useState<readonly QueuedMessage[]>([]);

  const enqueue = useCallback((text: string) => {
    const message: QueuedMessage = { id: `mq-${++nextId.current}`, text };
    listRef.current = [...listRef.current, message];
    setQueued(listRef.current);
    return message.id;
  }, []);

  const drain = useCallback(() => {
    const drained = listRef.current;
    listRef.current = [];
    setQueued([]);
    return drained;
  }, []);

  // Remove one held message (audit 2026-10-08: queued chips had no cancel —
  // on a failed turn the queue was a dead-end the user couldn't edit).
  const remove = useCallback((id: string) => {
    listRef.current = listRef.current.filter((m) => m.id !== id);
    setQueued(listRef.current);
  }, []);

  return { queued, enqueue, drain, remove };
}
