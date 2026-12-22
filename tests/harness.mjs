// Shared assertion helpers for the tests in this directory.

export function createAssert() {
  let passed = 0;
  let failed = 0;

  const ok = (condition, message) => {
    if (condition) {
      passed++;
      console.log(`  \x1b[32mPASS\x1b[0m ${message}`);
    } else {
      failed++;
      console.log(`  \x1b[31mFAIL\x1b[0m ${message}`);
    }
    return Boolean(condition);
  };

  const equal = (actual, expected, message) =>
    ok(
      actual === expected,
      `${message} (expected ${maskKeys(expected)}, got ${maskKeys(actual)})`,
    );

  return {
    ok,
    equal,
    get passed() {
      return passed;
    },
    get failed() {
      return failed;
    },
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function maskKeys(value) {
  return String(JSON.stringify(value)).replace(/nvapi-[\w-]+/g, "<key>");
}
