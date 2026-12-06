#!/usr/bin/env node
// Apply derived dark values to the shared renderer token source.
// Idempotent; run after scripts/theme-contrast/derive-dark.mjs.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const derived = JSON.parse(
  readFileSync(
    resolve(ROOT, "docs/ux-research/evidence/theme-dark/derive-dark.json"),
    "utf8",
  ),
);
const T = Object.fromEntries(
  Object.entries(derived.tokens).map(([k, v]) => [k, v]),
);

const file = resolve(ROOT, "src/assets/themeTokens.js");
const source = readFileSync(file, "utf8");
const selector = '".theme-dark, .theme-clean-dark, .theme-darcula": {';
const start = source.indexOf(selector);
const end = source.indexOf("\n  },", start);
if (start < 0 || end < 0) throw new Error("theme-dark tokens not found");
const lines = Object.entries(T).map(
  ([name, token]) =>
    `    ${JSON.stringify(name)}: ${JSON.stringify(token.value)},`,
);
writeFileSync(
  file,
  source.slice(0, start + selector.length) +
    "\n" +
    lines.join("\n") +
    source.slice(end),
);
console.log("applied derive-dark.json to shared theme tokens");
