// Tests the real lib/ai/nim-keys.ts lease pool: concurrent health probes must
// each take a DIFFERENT key, and a key that is already leased is never handed
// out twice (sharing one key is what made NIM answer 503 and the fleet read
// red).

process.env.NVIDIA_API_KEY_1 = "lease-test-key-1";
process.env.NVIDIA_API_KEY_2 = "lease-test-key-2";
process.env.NVIDIA_API_KEY_3 = "lease-test-key-3";
process.env.NVIDIA_API_KEY = "lease-test-key-legacy";

const { leaseNimKey, usableNimKeyCount } = await import(
  "../lib/ai/nim-keys.ts?lease"
);
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  t.equal(usableNimKeyCount(), 4, "the pool holds every configured key");

  {
    const leased = new Set();
    const a = leaseNimKey(leased);
    t.ok(a !== null, "the first lease gets a key");
    leased.add(a);
    const b = leaseNimKey(leased);
    t.ok(b !== null, "the second lease gets a key");
    leased.add(b);
    t.ok(a !== b, "two concurrent leases get two DIFFERENT keys");
  }

  {
    const leased = new Set();
    const keys = ["lease-test-key-1", "lease-test-key-2", "lease-test-key-3"];
    for (const k of keys) leased.add(k);
    t.equal(usableNimKeyCount(leased), 1, "one key stays free while three are leased");
    const next = leaseNimKey(leased);
    t.ok(
      next !== null && !leased.has(next),
      "the next lease skips the leased keys",
    );
  }

  {
    const leased = new Set();
    for (const k of [
      "lease-test-key-1",
      "lease-test-key-2",
      "lease-test-key-3",
      "lease-test-key-legacy",
    ]) {
      leased.add(k);
    }
    t.equal(
      leaseNimKey(leased),
      null,
      "with every key leased there is nothing free to hand out",
    );
  }

  {
    const leased = new Set();
    const first = leaseNimKey(leased);
    leased.add(first);
    const second = leaseNimKey(leased);
    leased.add(second);
    const third = leaseNimKey(leased);
    leased.add(third);
    t.ok(
      new Set([first, second, third]).size === 3,
      "three leases yield three distinct keys",
    );
  }

  return { passed: t.passed, failed: t.failed };
}
