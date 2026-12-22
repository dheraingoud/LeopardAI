// Tests the real lib/ai/attachments.ts: a text file part must reach the model
// MARKED as an attachment. The openai-compatible provider flattens a text file
// part into bare, unmarked prose — the model then reads the file body as the
// user's own statement and answers "I can't see the attached file".

import { hoistFilePartsToLastUser, labelFileAttachments } from "../lib/ai/attachments.ts";
import { createAssert } from "./harness.mjs";

const dataUrl = (text) =>
  `data:text/plain;base64,${Buffer.from(text).toString("base64")}`;

const userMessage = (parts) => ({ role: "user", parts });

export async function run() {
  const t = createAssert();

  {
    const out = labelFileAttachments([
      userMessage([
        {
          type: "file",
          url: dataUrl("The magic word is BANANA."),
          filename: "secret.txt",
          mediaType: "text/plain",
        },
        { type: "text", text: "What is the magic word?" },
      ]),
    ]);
    const parts = out[0].parts;
    t.equal(parts.length, 2, "the file part becomes a text part, the question stays");
    t.equal(parts[0].type, "text", "the attachment is a text part");
    t.ok(
      parts[0].text.startsWith("[Attached file: secret.txt]"),
      "the attachment carries its filename",
    );
    t.ok(
      parts[0].text.includes("The magic word is BANANA."),
      "the attachment carries its content",
    );
    t.equal(parts[1].text, "What is the magic word?", "the question is untouched");
  }

  {
    const out = labelFileAttachments([
      userMessage([
        {
          type: "file",
          url: "data:image/png;base64,iVBORw0KGgo=",
          filename: "shot.png",
          mediaType: "image/png",
        },
      ]),
    ]);
    t.equal(out[0].parts[0].type, "file", "an image stays a file part");
    t.equal(out[0].parts[0].filename, "shot.png", "an image keeps its filename");
  }

  {
    const out = labelFileAttachments([
      userMessage([
        {
          type: "file",
          url: "data:application/pdf;base64,JVBERi0=",
          filename: "doc.pdf",
          mediaType: "application/pdf",
        },
      ]),
    ]);
    t.equal(out[0].parts[0].type, "file", "a pdf stays a file part");
  }

  {
    const out = labelFileAttachments([
      userMessage([
        {
          type: "file",
          url: "data:application/zip;base64,UEsDBA==",
          filename: "bundle.zip",
          mediaType: "application/zip",
        },
      ]),
    ]);
    t.equal(out[0].parts[0].type, "text", "an unreadable type becomes text, not a throw");
    t.ok(
      out[0].parts[0].text.includes("[Attached file: bundle.zip]"),
      "the unreadable attachment is still named",
    );
  }

  {
    const out = labelFileAttachments([
      userMessage([
        {
          type: "file",
          url: "data:application/octet-stream;base64,AAECAwQ=",
          filename: "blob.bin",
          mediaType: "application/octet-stream",
        },
      ]),
    ]);
    t.equal(out[0].parts[0].type, "text", "a binary file becomes a labelled note");
    t.ok(
      out[0].parts[0].text.includes("binary file"),
      "the note says the contents are not shown",
    );
  }

  {
    const out = labelFileAttachments([
      userMessage([{ type: "text", text: "no attachment here" }]),
    ]);
    t.equal(out[0].parts.length, 1, "a message with no file part is unchanged");
    t.equal(out[0].parts[0].text, "no attachment here", "the text is untouched");
  }

  {
    const out = labelFileAttachments([
      { role: "assistant", parts: [{ type: "text", text: "hi" }] },
    ]);
    t.equal(out[0].parts[0].text, "hi", "an assistant message is left alone");
  }

  {
    const out = labelFileAttachments([
      userMessage([
        {
          type: "file",
          url: "https://example.invalid/a.txt",
          filename: "remote.txt",
          mediaType: "text/plain",
        },
      ]),
    ]);
    t.equal(out[0].parts[0].type, "text", "a non-data url becomes a labelled note");
    t.ok(
      out[0].parts[0].text.includes("remote.txt"),
      "the remote attachment is still named",
    );
  }

  {
    const long = "x".repeat(200_000);
    const out = labelFileAttachments([
      userMessage([
        {
          type: "file",
          url: dataUrl(long),
          filename: "big.txt",
          mediaType: "text/plain",
        },
      ]),
    ]);
    t.ok(
      out[0].parts[0].text.length < 130_000,
      "a huge attachment is truncated instead of eating the context window",
    );
    t.ok(out[0].parts[0].text.includes("[truncated]"), "the truncation is marked");
  }

  {
    const source = userMessage([
      {
        type: "file",
        url: dataUrl("hi"),
        filename: "a.txt",
        mediaType: "text/plain",
      },
    ]);
    labelFileAttachments([source]);
    t.equal(source.parts[0].type, "file", "the source message is not mutated");
  }

  {
    const img = {
      type: "file",
      url: "data:image/png;base64,iVBORw0KGgo=",
      filename: "shot.png",
      mediaType: "image/png",
    };
    const out = hoistFilePartsToLastUser([
      userMessage([img, { type: "text", text: "first question" }]),
      { role: "assistant", parts: [{ type: "text", text: "answer" }] },
      userMessage([{ type: "text", text: "follow-up question" }]),
    ]);
    t.equal(out[0].parts.length, 1, "the earlier user message loses the file part");
    t.equal(out[0].parts[0].text, "first question", "the earlier text stays");
    t.equal(out[2].parts[0].type, "file", "the file part lands in the last user message");
    t.equal(out[2].parts[1].text, "follow-up question", "the last text follows the file");
  }

  {
    const img = (url) => ({
      type: "file",
      url,
      filename: "shot.png",
      mediaType: "image/png",
    });
    const out = hoistFilePartsToLastUser([
      userMessage([img("data:image/png;base64,AAA=")]),
      userMessage([img("data:image/png;base64,AAA="), { type: "text", text: "again" }]),
    ]);
    const files = out[1].parts.filter((p) => p.type === "file");
    t.equal(files.length, 1, "the same attachment url is deduped, not duplicated");
    t.equal(out[0].parts[0].type, "text", "a file-only earlier message gets a placeholder");
  }

  {
    const out = hoistFilePartsToLastUser([
      { role: "assistant", parts: [{ type: "text", text: "hi" }] },
    ]);
    t.equal(out[0].parts[0].text, "hi", "no user message means no change");
  }

  return { passed: t.passed, failed: t.failed };
}
