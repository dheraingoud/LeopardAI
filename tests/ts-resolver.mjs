// Resolve + load hooks so Node can import the vendored leopard sources directly:
// their internal imports are extensionless (bundler-style) and use the
// tsconfig path aliases, which ESM will not resolve on its own. Registered by
// tests/run.mjs. esbuild (already a transitive dependency) compiles TSX, which
// Node's own type-stripper cannot do.

import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { transform } from "esbuild";

const CANDIDATES = ["", ".ts", ".tsx", ".js", "/index.ts", "/index.tsx"];

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const aliasMap = readAliases(path.join(repoRoot, "tsconfig.json"));

function readAliases(tsconfigPath) {
  const raw = readFileSync(tsconfigPath, "utf8");
  const pathsBlock = raw.match(/"paths"\s*:\s*\{([\s\S]*?)\n\s{4}\}/);
  const map = [];
  if (!pathsBlock) return map;
  const entry = /"([^"]+)"\s*:\s*\[([^\]]*)\]/g;
  let match;
  while ((match = entry.exec(pathsBlock[1])) !== null) {
    const pattern = match[1];
    const targets = match[2]
      .split(",")
      .map((t) => t.trim().replace(/^"|"$/g, ""))
      .filter(Boolean);
    map.push({ pattern, targets });
  }
  map.sort((a, b) => b.pattern.length - a.pattern.length);
  return map;
}

function resolveAlias(specifier) {
  for (const { pattern, targets } of aliasMap) {
    const star = pattern.indexOf("*");
    if (star === -1) {
      if (pattern !== specifier) continue;
      return targets.map((t) => path.join(repoRoot, t));
    }
    const prefix = pattern.slice(0, star);
    const suffix = pattern.slice(star + 1);
    if (!specifier.startsWith(prefix)) continue;
    if (suffix && !specifier.endsWith(suffix)) continue;
    const middle = specifier.slice(prefix.length, specifier.length - suffix.length || undefined);
    return targets.map((t) => path.join(repoRoot, t.replace("*", middle)));
  }
  return [];
}

function firstFile(base) {
  for (const suffix of CANDIDATES) {
    const candidate = base + suffix;
    if (!existsSync(candidate)) continue;
    try {
      if (!statSync(candidate).isFile()) continue;
    } catch {
      continue;
    }
    return candidate;
  }
  return null;
}

export function resolve(specifier, context, nextResolve) {
  const bases = [];

  if (specifier.startsWith(".") && context.parentURL) {
    bases.push(
      path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier),
    );
  }

  if (
    specifier.startsWith("@/") ||
    aliasMap.some(
      ({ pattern }) =>
        pattern === specifier ||
        (pattern.includes("*") &&
          specifier.startsWith(pattern.slice(0, pattern.indexOf("*")))),
    )
  ) {
    bases.push(...resolveAlias(specifier));
  }

  for (const base of bases) {
    const file = firstFile(base);
    if (file) {
      return {
        url: pathToFileURL(file).href,
        shortCircuit: true,
        format: /\.tsx?$/.test(file) ? "module" : undefined,
      };
    }
  }

  if (/convex\/_generated\/api$/.test(specifier)) {
    return { url: new URL("./convex-api.mjs", import.meta.url).href, shortCircuit: true };
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && /\.tsx?$/.test(url)) {
    const filePath = fileURLToPath(url);
    const source = readFileSync(filePath, "utf8");
    const { code } = await transform(source, {
      loader: filePath.endsWith(".tsx") ? "tsx" : "ts",
      format: "esm",
      target: "esnext",
      jsx: "automatic",
      sourcefile: filePath,
    });
    return { format: "module", source: code, shortCircuit: true };
  }
  return nextLoad(url, context);
}
