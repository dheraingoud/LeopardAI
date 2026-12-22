// The second provider: off without its own key, last in line, and reachable when NVIDIA is not.
import { createAssert } from "./harness.mjs";
import { generateText } from "ai";

const MINE = "LEOPARD_OPENROUTER_KEY";
const { attemptChain, BACKUP_MODEL, backupModel, shouldTryNext } = await import("../lib/ai/backup.ts");
const { getActiveModels, getModelById, nimReasoningProviderOptions } = await import("../lib/ai/models.ts");

export async function run() {
  const t = createAssert();
  const before = process.env[MINE];
  const other = process.env.OPENROUTER_API_KEY;
  const main = getActiveModels()[0].id;

  delete process.env[MINE];
  process.env.OPENROUTER_API_KEY = "someone-elses";
  t.equal(attemptChain(main, {}).length, 3, "without the key, three NVIDIA models are tried");
  t.ok(!attemptChain(main, {}).includes(BACKUP_MODEL.id), "a general OpenRouter key on the machine is never used");
  t.equal(shouldTryNext("API key is not configured", ["a", "b"]), false, "a bad key ends the turn when every model shares it");

  process.env[MINE] = "backup-test-key";
  const chain = attemptChain(main, { needs: ["image"] });
  t.equal(chain.length, 3, "with the key, two NVIDIA models and the backup are tried");
  t.equal(chain.at(-1), BACKUP_MODEL.id, "the backup comes last");
  t.equal(shouldTryNext("API key is not configured", chain), true, "a bad NVIDIA key moves on to the backup");
  t.ok(!getActiveModels().some((m) => m.id === BACKUP_MODEL.id), "the backup is not offered in the picker or accepted as a request");
  t.equal(getModelById(BACKUP_MODEL.id)?.name, BACKUP_MODEL.name, "its name can be shown on a reply");
  t.equal(JSON.stringify(nimReasoningProviderOptions(BACKUP_MODEL, "high")), "{}", "it gets no NVIDIA options");

  let seen;
  const fake = async (url, init) => {
    seen = { url: String(url), key: new Headers(init.headers).get("authorization"), body: JSON.parse(init.body) };
    return Response.json({ id: "1", model: "x", choices: [{ index: 0, message: { role: "assistant", content: "hi" }, finish_reason: "stop" }] });
  };
  const { text } = await generateText({ model: backupModel(fake), prompt: "hello" });
  t.equal(text, "hi", "the backup answers");
  t.ok(seen.url.startsWith("https://openrouter.ai/api/v1/"), "the request goes to OpenRouter");
  t.equal(seen.key, "Bearer backup-test-key", "with Leopard's own key");

  if (before === undefined) delete process.env[MINE]; else process.env[MINE] = before;
  if (other === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = other;
  return t;
}
