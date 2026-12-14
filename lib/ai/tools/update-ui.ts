// updateUI: changes a widget or surface drawn earlier in the chat in place, by its id, with JSON-pointer ops.
import { tool } from "ai";
import { z } from "zod";

export function updateUI() {
  return tool({
    description:
      "Change a renderWidget or presentUI surface you drew earlier, in place, instead of drawing a new one. " +
      "It only works on a surface you gave an `id`. Pass that id and `ops`: JSON-pointer edits relative to " +
      "the surface's own arguments, applied in order. Use replace to change a value (\"/value\", " +
      "\"/children/0/text\"), add to insert (\"/rows/-\" appends), remove to delete. If any op's path does " +
      "not exist, the whole update is skipped. Use it for progress, a plan whose steps finish, or figures that change.",
    inputSchema: z.object({
      id: z.string().describe("The id you gave the surface when you drew it"),
      ops: z
        .array(
          z.object({
            op: z.enum(["replace", "add", "remove"]),
            path: z.string().describe("JSON pointer, e.g. /children/0/text"),
            value: z.unknown().optional(),
          }),
        )
        .min(1),
    }),
    execute: async ({ id, ops }) =>
      `Updated the "${id}" surface with ${ops.length} change${ops.length === 1 ? "" : "s"}. It now shows the new ` +
      `values in the chat. Do not draw it again.`,
  });
}
