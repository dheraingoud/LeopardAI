// Saves a failure to the errors table and alerts ERROR_WEBHOOK_URL when it is new or back after a quiet hour.

import { convexClient } from "@/lib/chat/db";
import { internal } from "@/convex/_generated/api";
import { describeError, errorKey, sendAlert } from "./alert";

export async function reportError(where: string, error: unknown): Promise<void> {
  const message = describeError(error);
  const isNews = await convexClient()
    ?.mutation(internal.errors.record as never, { key: errorKey(where, message), where, message } as never)
    .catch(() => true);
  if (isNews) await sendAlert(process.env.ERROR_WEBHOOK_URL, where, message);
}
