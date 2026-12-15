// Request body for /api/chat: one message, never the history.

import { z } from "zod";

export const bodySchema = z.object({
  id: z.string().min(1),
  message: z.object({
    id: z.string().min(1),
    role: z.enum(["user", "assistant"]),
    parts: z.array(z.record(z.string(), z.unknown())),
  }),
  trigger: z.enum(["submit-message", "regenerate-message"]).optional(),
  model: z.string().optional(),
  reasoning: z.string().optional(),
  styleRequested: z.string().optional(),
  skills: z.array(z.string()).optional(),
  webFetch: z.boolean().optional(),
  timeZone: z.string().max(64).optional(),
});
