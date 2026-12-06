import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix } from "node:path";

// Experiments and demos (`experiments/`) may import the core library, but the
// library (`src/`) must never import them: they are not product code, are not
// counted as product code, and must not reach the published bundle.
//
// Every specifier in `src/` is resolved the way the build resolves it (`@/`,
// a relative path, or a bare path from the repository root, which the root
// tsconfig `baseUrl` allows), then checked against `experiments/`.
const SPECIFIER = [
  /\bfrom\s*["']([^"']+)["']/g, // import … from "x", export … from "x"
  /\bimport\s*["']([^"']+)["']/g, // import "x"
  /\bimport\s*\(\s*["']([^"']+)["']/g, // import("x")
  /\brequire\s*\(\s*["']([^"']+)["']/g, // require("x")
  /\bnew\s+URL\s*\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/g, // new URL("x", import.meta.url)
];

function resolveSpecifier(file: string, spec: string): string {
  if (spec.startsWith("@/")) return posix.join("src", spec.slice(2));
  if (spec.startsWith(".")) return posix.join(posix.dirname(file), spec);
  return posix.normalize(spec);
}

function experimentImports(file: string, source: string): string[] {
  const found: string[] = [];
  for (const re of SPECIFIER) {
    for (const match of source.matchAll(re)) {
      const target = resolveSpecifier(file, match[1]);
      if (target === "experiments" || target.startsWith("experiments/")) {
        found.push(`${file}: ${match[1]}`);
      }
    }
  }
  return found;
}

describe("experiments boundary", () => {
  it("finds a planted import of experiments/ in every form", () => {
    const file = "src/writing/motion.ts";
    const planted = [
      'import { x } from "../../experiments/writing-trial/trial";',
      'export * from "@/../experiments/smart-editor";',
      'import "experiments/smart-editor/index.ts";',
      'const m = await import("../../experiments/writing-trial/trial-page");',
      'new Worker(new URL("../../experiments/smart-editor/w.ts", import.meta.url));',
    ];
    for (const line of planted) {
      expect(experimentImports(file, line)).toHaveLength(1);
    }
    expect(
      experimentImports(file, 'import { motion } from "./motion";'),
    ).toEqual([]);
  });

  it("has no file under src/ that imports from experiments/", () => {
    const files = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" })
      .split("\n")
      .filter((f) => /\.[cm]?[jt]sx?$/.test(f));

    const offenders = files.flatMap((f) =>
      experimentImports(f, readFileSync(f, "utf8")),
    );

    expect(offenders).toEqual([]);
  });
});
