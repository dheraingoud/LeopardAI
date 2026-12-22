// Tests the forked generative-ui safety helpers: the image-origin allowlist,
// the CSS background sanitizer, and the node budget that bounds a runaway
// model response.

import { allowedImageSrc } from "../leopard-ui/generative-ui/src/vocabulary/imageStyle.ts";
import { safeBackground } from "../leopard-ui/generative-ui/src/vocabulary/layoutValues.ts";
import { normalizeUINode } from "../leopard-ui/generative-ui/src/ir.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  {
    t.equal(allowedImageSrc("https://a.test/x.png", undefined), true, "no allowlist allows every source");
    t.equal(allowedImageSrc("data:image/png;base64,AAAA", undefined), true, "a data image is allowed");
    t.equal(allowedImageSrc("javascript:alert(1)", undefined), true, "an undefined allowlist does not filter");
    t.equal(allowedImageSrc("javascript:alert(1)", ["https://a.test"]), false, "a javascript url is rejected");
    t.equal(allowedImageSrc("/relative.png", ["https://a.test"]), false, "a relative url is rejected");
    t.equal(allowedImageSrc("https://a.test/x.png", ["https://a.test"]), true, "a matching origin is allowed");
    t.equal(allowedImageSrc("https://b.test/x.png", ["https://a.test"]), false, "a different origin is rejected");
    t.equal(allowedImageSrc("https://a.test.evil/x.png", ["https://a.test"]), false, "origin comparison is exact, not a prefix match");
    t.equal(allowedImageSrc("not a url", ["https://a.test"]), false, "an unparseable url is rejected");
    t.equal(allowedImageSrc(undefined, ["https://a.test"]), false, "a missing src is rejected under an allowlist");
    t.equal(allowedImageSrc("data:image/png;base64,AAAA", ["https://a.test"]), true, "a data image passes even under an allowlist");
  }

  {
    t.equal(safeBackground("#fff"), "#fff", "a plain color survives");
    t.equal(safeBackground("linear-gradient(90deg, #000, #fff)"), "linear-gradient(90deg, #000, #fff)", "a gradient survives");
    t.equal(safeBackground(42), undefined, "a non-string is rejected");
    t.equal(safeBackground(undefined), undefined, "an undefined background is rejected");
    t.equal(safeBackground("url(https://evil.test/x)"), undefined, "a url() background is rejected");
    t.equal(safeBackground("URL(https://evil.test/x)"), undefined, "a url() background is rejected regardless of case");
    t.equal(safeBackground("image-set('a.png' 1x)"), undefined, "an image-set() background is rejected");
    t.equal(safeBackground("cross-fade(url(a.png), b.png)"), undefined, "a cross-fade() background is rejected");
    t.equal(safeBackground("element(#id)"), undefined, "an element() background is rejected");
    t.equal(safeBackground("paint(worklet)"), undefined, "a paint() background is rejected");
    t.equal(safeBackground("red\\3b body"), undefined, "a css escape attempt is rejected");
  }

  {
    const many = Array.from({ length: 6000 }, () => ({ _type: "Text", value: "x" }));
    const normalized = normalizeUINode(many);
    const count = Array.isArray(normalized) ? normalized.length : 1;
    t.ok(count <= 5000, `the node budget caps a runaway tree (got ${count})`);
  }

  {
    const deep = { _type: "Text", value: "x" };
    let cursor = deep;
    for (let i = 0; i < 200; i++) {
      const next = { _type: "Box", children: [] };
      cursor.children = [next];
      cursor = next;
    }
    const normalized = normalizeUINode(deep);
    let node = normalized;
    let depth = 0;
    while (node?.children?.[0]) {
      node = node.children[0];
      depth++;
    }
    t.ok(depth <= 64, `the depth cap truncates a runaway tree (depth ${depth})`);
    t.equal(node?.children, null, "the truncated branch ends in nothing");
  }

  {
    const normalized = normalizeUINode({ _type: "Card", title: "Hi" });
    t.equal(normalized?.type, "Card", "a flat node keeps its type");
    t.equal(normalized?.props?.title, "Hi", "a flat node keeps its props");
  }

  return { passed: t.passed, failed: t.failed };
}
