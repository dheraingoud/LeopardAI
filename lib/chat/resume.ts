// Resumable reply streams over Upstash REST. Every failure degrades to no resume.

import { Redis } from "@upstash/redis";
import { createResumableStreamContext, type Publisher, type Subscriber } from "resumable-stream/generic";

const ACTIVE_TTL_SECONDS = 600;

type WaitUntil = ((promise: Promise<unknown>) => void) | null;

export function upstashPubSub(redis: Redis): { publisher: Publisher; subscriber: Subscriber } {
  const open = new Map<string, ReturnType<Redis["subscribe"]>>();
  let queue: Promise<unknown> = Promise.resolve();
  return {
    publisher: {
      connect: async () => {},
      publish: (channel, message) => {
        const sent = queue.then(() => redis.publish(channel, JSON.stringify(message)));
        queue = sent.catch(() => {});
        return sent;
      },
      set: (key, value, options) => redis.set(key, value, options?.EX ? { ex: options.EX } : undefined),
      get: (key) => redis.get<string>(key),
      incr: (key) => redis.incr(key),
    },
    subscriber: {
      connect: async () => {},
      subscribe: (channel, callback) =>
        new Promise<void>((resolve, reject) => {
          const subscription = redis.subscribe<string>(channel);
          open.set(channel, subscription);
          subscription.on("message", (event) => callback(JSON.parse(String(event.message)) as string));
          subscription.on("subscribe", () => resolve());
          subscription.on("error", reject);
        }),
      unsubscribe: async (channel) => {
        const subscription = open.get(channel);
        open.delete(channel);
        await subscription?.unsubscribe();
      },
    },
  };
}

export function redisFromEnv(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
}

function context(redis: Redis, waitUntil: WaitUntil) {
  return createResumableStreamContext({ waitUntil, keyPrefix: "leopard:stream", ...upstashPubSub(redis) });
}

const activeKey = (chatId: string) => `leopard:active:${chatId}`;

export async function publishReplyStream(
  chatId: string,
  streamId: string,
  stream: ReadableStream<string>,
  waitUntil: WaitUntil,
  redis = redisFromEnv(),
) {
  if (!redis) return stream.cancel();
  const held: Promise<unknown>[] = [];
  try {
    await context(redis, (promise) => held.push(promise)).createNewResumableStream(streamId, () => stream);
    for (const promise of held) waitUntil?.(promise);
    await redis.set(activeKey(chatId), streamId, { ex: ACTIVE_TTL_SECONDS });
  } catch (error) {
    console.warn("[resume] publish failed:", String(error).slice(0, 200));
    await stream.cancel().catch(() => {});
  }
}

export async function clearReplyStream(chatId: string, streamId: string) {
  const redis = redisFromEnv();
  if (!redis) return;
  try {
    if ((await redis.get<string>(activeKey(chatId))) === streamId) await redis.del(activeKey(chatId));
  } catch (error) {
    console.warn("[resume] clear failed:", String(error).slice(0, 200));
  }
}

export async function resumeReplyStream(chatId: string, waitUntil: WaitUntil): Promise<ReadableStream<string> | null> {
  const redis = redisFromEnv();
  if (!redis) return null;
  try {
    const streamId = await redis.get<string>(activeKey(chatId));
    return streamId ? ((await context(redis, waitUntil).resumeExistingStream(streamId)) ?? null) : null;
  } catch (error) {
    console.warn("[resume] resume failed:", String(error).slice(0, 200));
    return null;
  }
}
