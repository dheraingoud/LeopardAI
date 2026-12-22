// Tests the real lib/ai/chat-title.ts: a chat title is never blank, never
// "New Chat", and is driven by the PERSISTED title (not message shape).

import {
  cleanGeneratedTitle,
  fallbackTitleFrom,
  needsTitle,
  UNTITLED_CHAT_TITLE,
} from "../lib/ai/chat-title.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  {
    t.equal(needsTitle(undefined), true, "undefined title needs one");
    t.equal(needsTitle(""), true, "empty title needs one");
    t.equal(needsTitle("   "), true, "blank title needs one");
    t.equal(needsTitle(UNTITLED_CHAT_TITLE), true, "placeholder title needs one");
    t.equal(needsTitle("Capital of Portugal"), false, "a real title is kept");
  }

  {
    const fb = fallbackTitleFrom("What is the capital of Portugal?");
    t.ok(fb.length > 0, "fallback is never empty");
    t.equal(fb, "What is the capital of Portugal", "fallback uses the user's words");
    t.equal(fallbackTitleFrom(""), UNTITLED_CHAT_TITLE, "no text → placeholder");
    t.equal(fallbackTitleFrom("   "), UNTITLED_CHAT_TITLE, "blank text → placeholder");
    const long = fallbackTitleFrom("a ".repeat(80));
    t.ok(long.length <= 48, "fallback is clamped");
  }

  {
    t.equal(cleanGeneratedTitle("Capital of Portugal", "x"), "Capital of Portugal", "keeps a good title");
    t.equal(cleanGeneratedTitle("", "What is the capital of Portugal?"), "What is the capital of Portugal", "empty model output → fallback");
    t.equal(cleanGeneratedTitle(null, "hello world"), "hello world", "null model output → fallback");
    t.equal(cleanGeneratedTitle(undefined, "hello world"), "hello world", "undefined model output → fallback");
    t.equal(cleanGeneratedTitle("   ", "hello world"), "hello world", "whitespace-only output → fallback");
    t.equal(cleanGeneratedTitle('"Capital of Portugal"', "x"), "Capital of Portugal", "strips wrapping quotes");
    t.equal(cleanGeneratedTitle("Title: Capital of Portugal", "x"), "Capital of Portugal", "strips a title label");
    t.equal(cleanGeneratedTitle("Capital of Portugal\nSomething else", "x"), "Capital of Portugal", "uses the first non-empty line");
    t.equal(cleanGeneratedTitle("```\nCapital of Portugal\n```", "x"), "Capital of Portugal", "fenced output → inner title");
    t.equal(cleanGeneratedTitle("x".repeat(120), "hello world"), "hello world", "run-on output → fallback");
    t.equal(cleanGeneratedTitle("New Chat", "hello world"), "hello world", "placeholder output → fallback");
    t.ok(cleanGeneratedTitle("", "hello world").length > 0, "never persists a blank title");
  }

  t.equal(cleanGeneratedTitle("coffee-weekly-bars example-fetch-heading", "x"), "Coffee Weekly Bars Example Fetch Heading", "a slug becomes words");
  t.equal(cleanGeneratedTitle("| Fruit | Colour |\n|---|---|", "Make a table of fruits"), "Make a table of fruits", "an answer instead of a title falls back");
  t.equal(cleanGeneratedTitle("Non-stop flights to Rio", "x"), "Non-stop flights to Rio", "a normal hyphen stays");
  return { passed: t.passed, failed: t.failed };
}
