// Makes sure a turn that thought and ran tools still ends with an answer: when the model
// stops with no visible text, one more pass with no tools writes it from what was gathered.
type Chunk = { type: string; delta?: string; toolCallId?: string };

const visible = (text: string) => text.replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/g, "").trim();

export function answerIfSilent<C extends Chunk>(
  first: ReadableStream<C>,
  answer: () => ReadableStream<C> | Promise<ReadableStream<C>>,
  stopped: () => boolean = () => false,
): ReadableStream<C> {
  let current: ReadableStreamDefaultReader<C> | null = null;
  return new ReadableStream<C>({
    cancel: (reason) => current?.cancel(reason),
    async start(controller) {
      let text = "";
      let failed = false;
      let awaitingUser = false;
      const open = new Set<string>();
      let finish: C | null = null;
      const reader = first.getReader();
      current = reader;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.type === "finish") { finish = value; continue; }
        if (value.type === "text-delta") text += value.delta ?? "";
        if (value.type === "error" || value.type === "abort") failed = true;
        if (value.type === "tool-approval-request") awaitingUser = true;
        if (value.type === "tool-input-available" && value.toolCallId) open.add(value.toolCallId);
        if (/^tool-output-/.test(value.type) && value.toolCallId) open.delete(value.toolCallId);
        controller.enqueue(value);
      }
      if (!finish || failed || awaitingUser || open.size > 0 || visible(text) !== "" || stopped()) {
        if (finish) controller.enqueue(finish);
        controller.close();
        return;
      }
      try {
        const reader2 = (await answer()).getReader();
        current = reader2;
        for (;;) {
          const { done, value } = await reader2.read();
          if (done) break;
          if (value.type !== "start") controller.enqueue(value);
        }
      } catch (error) {
        controller.enqueue({ type: "error", errorText: String(error) } as unknown as C);
      }
      controller.close();
    },
  });
}
