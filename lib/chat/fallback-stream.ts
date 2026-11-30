// The only retry in the chat pipeline: try the next model while nothing has reached the user.

type Chunk = { type: string; errorText?: string; reason?: string };

const CONTENT = /^(text-delta|reasoning-delta|tool-|source-|file$)/;

export function streamWithFallback<C extends Chunk>(
  attempts: Array<() => ReadableStream<C>>,
  isRetryable: (errorText: string) => boolean,
): ReadableStream<C> {
  let cancelled = false;
  let active: ReadableStreamDefaultReader<C> | undefined;

  return new ReadableStream<C>({
    async start(controller) {
      for (let i = 0; i < attempts.length && !cancelled; i++) {
        const canRetry = i < attempts.length - 1;
        const held: C[] = [];
        let committed = false;
        const flush = () => {
          committed = true;
          for (const chunk of held.splice(0)) controller.enqueue(chunk);
        };
        try {
          active = attempts[i]().getReader();
          let retry = false;
          while (!cancelled) {
            const { done, value } = await active.read();
            if (done) break;
            if (committed) {
              controller.enqueue(value);
              continue;
            }
            const failure = value.type === "error" ? value.errorText : value.type === "abort" ? value.reason : undefined;
            if (failure !== undefined && canRetry && isRetryable(failure)) {
              retry = true;
              await active.cancel().catch(() => {});
              break;
            }
            held.push(value);
            if (value.type === "error" || CONTENT.test(value.type)) flush();
          }
          if (retry) continue;
          flush();
          break;
        } catch (error) {
          const text = error instanceof Error ? error.message : String(error);
          if (!committed && canRetry && isRetryable(text)) continue;
          if (!cancelled) controller.error(error);
          return;
        }
      }
      if (!cancelled) controller.close();
    },
    async cancel(reason) {
      cancelled = true;
      await active?.cancel(reason).catch(() => {});
    },
  });
}
