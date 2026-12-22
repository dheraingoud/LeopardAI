// The createDocument tool: writes a file with the model that is answering and streams it to the artifact panel.
// The browser saves it on data-finish; the server saves it too, in case the tab reloads first.

import { tool, type UIMessageStreamWriter } from "ai";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import { documentPrompt, writeDocument } from "@/lib/artifacts/write";
import { convexClient, readDocument } from "@/lib/chat/db";
import type { ChatMessage } from "@/lib/types";

const STALL_MS = 60_000;

const WRITE_TEXT = "Write the requested document in Markdown. Use headings wherever appropriate. Output only the document.";
const WRITE_FILE =
  "Write the complete content for the requested file. Output ONLY the file content: no explanations, no introductions, no markdown fences or code-block wrappers. Match the format implied by the title's extension (.md markdown, .txt plain text, .json valid JSON, .csv comma-separated, .py / .ts / .tsx / .js source code, .html, .css, etc.). If there is no extension, match the format the user described.";

export type EarlierDocument = { id: string; title: string };

export const createDocument = ({
  dataStream,
  modelId,
  userId,
  request,
  earlier,
}: {
  dataStream: UIMessageStreamWriter<ChatMessage>;
  modelId: () => string;
  userId: string;
  request: string;
  earlier: EarlierDocument[];
}) =>
  tool({
    description:
      "Create a downloadable file card that appears in the chat after your reply. Use this whenever the user asks for a real file ('.md file', '.txt file', '.json', '.csv', 'a script', 'make me a sheet', etc). Set kind='file' for any arbitrary file and include the extension in the title (e.g. title: 'notes.md'). kind='text' for a document/essay. kind='code' for a script. kind='sheet' for tabular/CSV data. A single-file web page titled '.html' (inline CSS and JS, CDN scripts from jsdelivr, unpkg or cdnjs are fine, no fetch calls) opens with a live preview beside its code. To change a file made earlier in this chat, call this again with exactly the same title and put the change in brief.",
    inputSchema: z.object({
      title: z
        .string()
        .describe(
          "The filename with extension (e.g. 'notes.md', 'data.csv', 'script.py', 'draft.txt'). Extension drives the file type + download.",
        ),
      kind: z
        .enum(["text", "file", "code", "sheet"])
        .describe(
          "REQUIRED. 'file' for any downloadable file (md/txt/json/csv/script — include the extension in the title), 'text' for essays/writing, 'code' for a script, 'sheet' for tabular data",
        ),
      brief: z
        .string()
        .optional()
        .describe(
          "Everything the file must contain or change: requirements, facts and decisions from this chat, tone and length. The writer sees only this, the title and the user's last message.",
        ),
    }),
    execute: async ({ title, kind, brief }) => {
      const id = crypto.randomUUID();
      const same = earlier.findLast((d) => d.title.trim().toLowerCase() === title.trim().toLowerCase());
      const current = same ? await readDocument(same.id, userId) : undefined;

      dataStream.write({ type: "data-kind", data: kind, transient: true });
      dataStream.write({ type: "data-id", data: id, transient: true });
      dataStream.write({ type: "data-title", data: title, transient: true });
      dataStream.write({ type: "data-clear", data: null, transient: true });

      const stalled = new AbortController();
      let lastDelta = Date.now();
      let content = "";
      const guard = setInterval(() => {
        if (Date.now() - lastDelta > STALL_MS) stalled.abort();
      }, 5_000);
      try {
        await writeDocument({
          modelId: modelId(),
          system: kind === "text" ? WRITE_TEXT : WRITE_FILE,
          prompt: documentPrompt({ title, brief, request, current }),
          signal: stalled.signal,
          onText: (text) => {
            lastDelta = Date.now();
            content += text;
            dataStream.write({ type: "data-textDelta", data: text, transient: true });
          },
        });
      } catch (error) {
        if (!content.trim()) console.warn("[document] writing failed:", String(error).slice(0, 300));
      } finally {
        clearInterval(guard);
      }

      dataStream.write({ type: "data-finish", data: null, transient: true });
      if (!content.trim()) throw new Error("The file could not be written: the model returned nothing.");

      void convexClient()
        ?.mutation(api.documents.save, { id, title: title || "Untitled", kind, content, userId })
        .catch(() => {});

      return { id, title, kind, content: `The ${kind === "code" ? "script" : "file"} was written and the user can see it.` };
    },
  });
