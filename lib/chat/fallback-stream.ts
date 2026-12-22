// The chat pipeline's retries: the next model takes over while nothing has reached the user,
// or continues a reply cut off mid-text, as long as no tool has run in it. Each failed attempt is reported,
// and a last attempt that stops on its own can end with an error the user can read.

type Chunk = { type: string; errorText?: string; reason?: string; delta?: string };

const CONTENT = /^(text-delta|reasoning-delta|tool-|source-|file$)/;

export function streamWithFallback<C extends Chunk>(
  attempts: Array<(partial?: string) => ReadableStream<C>>,
  isRetryable: (errorText: string) => boolean,
  hooks: { report?: (attempt: number, reason: string, silent: boolean, final: boolean) => void; explain?: (reason: string) => string | undefined } = {},
): ReadableStream<C> {
  let cancelled = false;
  let active: ReadableStreamDefaultReader<C> | undefined;

  return new ReadableStream<C>({
    async start(controller) {
      let partial: string | undefined;
      for (let i = 0; i < attempts.length && !cancelled; i++) {
        const canRetry = i < attempts.length - 1;
        const continuing = partial !== undefined;
        const held: C[] = [];
        let committed = continuing;
        let text = partial ?? "";
        let toolRan = false;
        const flush = () => {
          committed = true;
          for (const chunk of held.splice(0)) controller.enqueue(chunk);
        };
        const canContinue = (failure: string) => committed && canRetry && !toolRan && text.trim() !== "" && isRetryable(failure);
        try {
          active = attempts[i](partial).getReader();
          let retry = false;
          while (!cancelled) {
            const read = await active.read();
            if (read.done) break;
            let value = read.value;
            const failure = value.type === "error" ? value.errorText : value.type === "abort" ? value.reason : undefined;
            const retrying = failure !== undefined && (canContinue(failure) || (!committed && canRetry && isRetryable(failure)));
            if (failure !== undefined) hooks.report?.(i, failure, !committed, !retrying);
            if (retrying) {
              partial = committed ? text : undefined;
              retry = true;
              await active.cancel().catch(() => {});
              break;
            }
            const explained = value.type === "abort" && failure !== undefined ? hooks.explain?.(failure) : undefined;
            if (explained) value = { type: "error", errorText: explained } as C;
            if (value.type.startsWith("tool-")) toolRan = true;
            if (value.type === "text-delta") text += value.delta ?? "";
            if (committed) {
              if (!(continuing && value.type === "start")) controller.enqueue(value);
              continue;
            }
            held.push(value);
            if (value.type === "error" || CONTENT.test(value.type)) flush();
          }
          if (retry) continue;
          flush();
          break;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const retrying = canContinue(message) || (!committed && canRetry && isRetryable(message));
          hooks.report?.(i, message, !committed, !retrying);
          if (retrying) {
            partial = committed ? text : undefined;
            continue;
          }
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
