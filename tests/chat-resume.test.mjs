// Tests the real lib/chat/resume.ts adapter against a transport that trims and reorders like HTTP pub/sub.

import { upstashPubSub } from "../lib/chat/resume.ts";
import { createAssert, sleep } from "./harness.mjs";

export async function run() {
  const t = createAssert();
  const listeners = new Map();
  let calls = 0;
  const redis = {
    async publish(channel, message) {
      await sleep(calls++ === 0 ? 30 : 1);
      listeners.get(channel)?.({ message: message.replace(/\n+$/, "") });
      return 1;
    },
    subscribe(channel) {
      const handlers = {};
      queueMicrotask(() => handlers.subscribe?.());
      listeners.set(channel, (e) => handlers.message?.(e));
      return { on: (type, fn) => { handlers[type] = fn; }, unsubscribe: async () => listeners.delete(channel) };
    },
  };
  const { publisher, subscriber } = upstashPubSub(redis);
  const got = [];
  await subscriber.subscribe("c", (m) => got.push(m));
  await Promise.all([publisher.publish("c", "data: 1\n\n"), publisher.publish("c", "data: 2\n\n")]);

  t.equal(got[0], "data: 1\n\n", "trailing newlines survive");
  t.equal(got[1], "data: 2\n\n", "publish order survives");
  await subscriber.unsubscribe("c");
  t.equal(listeners.size, 0, "unsubscribe releases the channel");

  return t;
}
