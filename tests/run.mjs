// Zero-dep test runner: discovers *.test.mjs, imports each, expects run().
// Usage: node --experimental-strip-types tests/run.mjs [name-filter]

import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register } from "node:module";
import path from "node:path";

register("./ts-resolver.mjs", import.meta.url);

const here = path.dirname(fileURLToPath(import.meta.url));
const filter = process.argv[2];

const files = (await readdir(here))
  .filter((f) => f.endsWith(".test.mjs"))
  .filter((f) => !filter || f.includes(filter))
  .sort();

if (files.length === 0) {
  console.error(`No test files matched${filter ? ` filter "${filter}"` : ""}.`);
  process.exit(1);
}

let totalPassed = 0;
let totalFailed = 0;
let filesRan = 0;
const failures = [];

for (const file of files) {
  process.stdout.write(`\n\x1b[1m${file}\x1b[0m\n`);
  let mod;
  try {
    mod = await import(pathToFileURL(path.join(here, file)).href);
  } catch (err) {
    console.error(`  \x1b[31mFAIL\x1b[0m module failed to load: ${err?.stack ?? err}`);
    totalFailed++;
    failures.push(`${file}: failed to load`);
    continue;
  }
  if (typeof mod.run !== "function") {
    console.error(`  \x1b[31mFAIL\x1b[0m no run() export`);
    totalFailed++;
    failures.push(`${file}: no run() export`);
    continue;
  }
  let result;
  try {
    result = await mod.run();
  } catch (err) {
    console.error(`  \x1b[31mFAIL\x1b[0m run() threw: ${err?.stack ?? err}`);
    totalFailed++;
    failures.push(`${file}: run() threw`);
    continue;
  }
  filesRan++;
  if (
    !result ||
    typeof result.passed !== "number" ||
    typeof result.failed !== "number"
  ) {
    console.error(`  \x1b[31mFAIL\x1b[0m run() returned no {passed, failed} tally`);
    totalFailed++;
    failures.push(`${file}: no tally`);
    continue;
  }
  totalPassed += result.passed;
  totalFailed += result.failed;
  if (result.failed > 0) failures.push(`${file}: ${result.failed} assertion(s)`);
}

console.log(
  `\n${totalFailed === 0 ? "\x1b[32m" : "\x1b[31m"}${totalPassed} passed, ${totalFailed} failed\x1b[0m across ${filesRan}/${files.length} file(s)`,
);
if (failures.length) {
  console.log("\nFailures:");
  for (const f of failures) console.log(`  - ${f}`);
}
process.exitCode = totalFailed === 0 ? 0 : 1;
