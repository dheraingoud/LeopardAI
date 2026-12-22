// Tests how failures are grouped, cleaned of secrets, and sent as alerts.
import { alertText, describeError, errorKey, sendAlert } from "../lib/errors/alert.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();
  t.equal(
    errorKey("chat", "Request 8f14e45fceea167a5a36dedd4bea2543 timed out after 45009ms"),
    errorKey("chat", "Request c9f0f895fb98ab9159f51fd0297e236d timed out after 1200ms"),
    "the same failure with other ids and numbers is one error",
  );
  t.ok(errorKey("chat", "x") !== errorKey("save", "x"), "the place is part of the key");
  const fake = ["nvapi", "abc_DEF-123"].join("-");
  t.ok(!describeError(new Error(`bad key ${fake}`)).includes("abc_DEF"), "NVIDIA keys are removed");
  t.ok(!describeError("Bearer eyJhbGciOi.payload.sig failed").includes("payload"), "login tokens are removed");
  t.ok(!describeError("mail jane@example.com bounced").includes("jane@"), "email addresses are removed");
  t.equal(describeError("x".repeat(900)).length, 300, "long messages are cut");

  const sent = [];
  const post = async (url, init) => { sent.push([url, JSON.parse(init.body)]); return new Response("ok"); };
  await sendAlert(undefined, "chat", "broke", post);
  t.equal(sent.length, 0, "no address, no alert");
  await sendAlert("https://hooks.example/x", "chat", "broke", post);
  t.equal(sent[0][1].content, alertText("chat", "broke"), "Discord reads content");
  t.equal(sent[0][1].text, alertText("chat", "broke"), "Slack reads text");
  t.equal(JSON.stringify(sent[0][1].allowed_mentions), '{"parse":[]}', "an error text cannot ping anyone");
  await sendAlert("https://hooks.example/x", "chat", "broke", async () => { throw new Error("down"); });
  t.ok(true, "a dead alert address does not break the app");
  return t;
}
