import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, relative, dirname } from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import ts from "typescript";

const pin = "0d2de84a3f5932e7010db9773badf0cf2861cf4e";
if (process.argv.length !== 6) {
  throw new Error("usage: node ledger.mjs <pinned snapshot> <graph.json> <pack.json> <output.tsv>");
}
const snapshot = realpathSync(process.argv[2]);
const graph = JSON.parse(readFileSync(process.argv[3]));
const packed = new Set(JSON.parse(readFileSync(process.argv[4]))[0].files.map(file => file.path));
const output = resolve(process.argv[5]);
// The counter as of the pin: the current one leaves the site pages and the CLI out.
const counter = execFileSync("git", ["show", `${pin}:scripts/count-core-product-loc.py`]);
const counts = execFileSync("python3", ["-", "--files", pin], { input: counter, encoding: "utf8" }).trimEnd().split("\n").map(line => line.split("\t")).filter(row => row.length === 3);
if (counts.reduce((sum, row) => sum + Number(row[2]), 0) !== 28_052) throw new Error("Incorrect counted tree");
const evidence = new Map(counts.map(([, file]) => [file, new Map()]));
const bare = id => id.split("?")[0];
const sites = { "index.html": "site-workbench", "renderer.html": "site-renderer", "embed.html": "embed" };
const cssTargets = new Set();
const fixtures = new Map();
const indirectlyReached = new Map();
const source = path => readFileSync(resolve(snapshot, path), "utf8");

function record(file, artifact, proof) {
  file = bare(file);
  if (!evidence.has(file)) return;
  const proofs = evidence.get(file);
  if (!proofs.has(artifact)) proofs.set(artifact, new Set());
  proofs.get(artifact).add(proof);
}

function capture(arm, build, page, artifact) {
  const chunks = new Map(build.chunks.map(c => [c.file, c]));
  const reachable = new Set();
  const queue = page ? [...build.html[page]] : build.chunks.filter(c => c.entry).map(c => c.file);
  if (page) {
    if (arm !== "fixtures") record(page, artifact, "emitted HTML: " + page);
    else fixtures.set(page, page);
  }
  while (queue.length) {
    const item = queue.pop();
    const chunk = chunks.get(item);
    if (!chunk || reachable.has(item)) continue;
    reachable.add(item);
    queue.push(...chunk.imports, ...chunk.dynamic);
    for (const [raw, length] of Object.entries(chunk.modules)) {
      const path = bare(raw);
      const proof = `${arm}/${build.format}:${item}${length === 0 ? " (retained, 0 rendered JS bytes)" : ""}`;
      if (arm === "fixtures") {
        if (!fixtures.has(path)) fixtures.set(path, page + " → " + proof);
      } else {
        record(path, artifact, proof);
        if (!indirectlyReached.has(path)) indirectlyReached.set(path, new Set());
        indirectlyReached.get(path).add(artifact);
      }
    }
    // CSS-only Rollup modules may be folded out of the final JS chunks.
    const walkCss = (id, seen) => {
      if (seen.has(id)) return;
      seen.add(id);
      if (/\.(?:css|scss|less)$/.test(bare(id))) {
        if (arm === "fixtures") {
          if (!fixtures.has(bare(id))) fixtures.set(bare(id), page + " → CSS import " + item);
        } else {
          record(id, artifact, `CSS import from ${item}`);
          if (bare(id) === "src/assets/tailwind.css") cssTargets.add(artifact);
        }
      }
      for (const dep of build.modules[id]?.imports ?? []) {
        if (/\.(?:css|scss|less)$/.test(bare(dep))) walkCss(dep, seen);
      }
    };
    for (const id of Object.keys(chunk.modules)) walkCss(id, new Set());
    if (chunk.entry) walkCss(chunk.entry, new Set());
  }
  // Flattened live re-exports can have no chunk module at all. They still
  // resolve a build path from a retained importer to a retained target.
  const retained = new Set([...reachable].flatMap(item => Object.keys(chunks.get(item).modules)));
  const transit = new Set();
  function link(id) {
    if (retained.has(id)) return true;
    if (transit.has(id) || !build.modules[id] || !/\.[jt]sx?$/.test(id)) return false;
    transit.add(id);
    const ast = ts.createSourceFile(id, source(id), ts.ScriptTarget.Latest);
    return ast.statements.some(node => ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly)
      && build.modules[id].imports.some(link);
  }
  for (const importer of retained) for (const dep of build.modules[importer]?.imports ?? []) {
    if (!retained.has(dep) && link(dep)) {
      if (arm !== "fixtures") record(dep, artifact, `build link: flattened runtime re-export imported by ${importer}`);
      else if (!fixtures.has(dep)) fixtures.set(dep, page + " → re-export " + importer);
    }
  }
  if (page && arm !== "fixtures") {
    // Vite's HTML plugin can remove pure CSS proxy chunks before generateBundle.
    for (const id of build.modules[page]?.imports ?? []) {
      if (/\.(?:css|scss|less)$/.test(bare(id)) && build.html[page].some(asset => asset.endsWith(".css"))) {
        record(id, artifact, "HTML stylesheet → " + build.html[page].filter(x => x.endsWith(".css")).join(", "));
      }
    }
  }
}

for (const [arm, builds] of Object.entries(graph)) for (const build of builds) {
  if (arm === "site") {
    for (const [page, artifact] of Object.entries(sites)) capture(arm, build, page, artifact);
  } else if (arm === "fixtures") {
    for (const page of Object.keys(build.html).filter(page => page.startsWith("e2e/"))) capture(arm, build, page, "test");
  } else capture(arm, build, null, arm);
}

// Follow non-Rollup inputs which are proven by the corresponding build step.
for (const [file, generated, via] of [
  ["src/g4/sequenceLexer.g4", "src/generated-parser/sequenceLexer.js", "package.json antlr:lexer"],
  ["src/g4/sequenceParser.g4", "src/generated-parser/sequenceParser.js", "package.json antlr:parser"],
  ["src/parser-langium/zenuml.langium", "src/parser-langium/generated/grammar.ts", "langium-config.json + langium:generate"],
]) {
  const consumers = indirectlyReached.get(generated);
  if (!consumers?.size) throw new Error("Generated consumer not found: " + generated);
  for (const artifact of consumers) record(file, artifact, `generator: ${via} → ${generated} (release uses checked-in output)`);
}
for (const [file, artifact, proof] of [
  ["types/index.d.ts", "npm-main", "package exports . import/require types"],
  ["types/parser/index.d.ts", "parser", "package exports ./parser import/require types"],
]) {
  if (!packed.has(file)) throw new Error("Missing package declaration: " + file);
  record(file, artifact, "npm pack + " + proof);
}
if (!packed.has("dist/fonts/IBMPlexSans-Regular-Latin1.woff2")) throw new Error("Missing package font");
record("src/svg/fonts/packageFontFiles.ts", "npm-fonts", "vite.config.lib.ts packageFonts closeBundle → packed dist/fonts/*");
record("src/svg/fonts/ibmPlexSans.ts", "npm-fonts", "packageFontFiles.ts decodes base64 → packed dist/fonts/IBMPlexSans-Regular-Latin1.woff2");

// Resolve Sass's implicit partials from actual style sources, not filenames alone.
for (const [file, proofs] of evidence) if (file.endsWith(".scss") && proofs.size) {
  for (const match of source(file).matchAll(/@(?:use|forward|import)\s+["']([^"']+)["']/g)) {
    const partial = dirname(file) + "/_" + match[1] + ".scss";
    for (const artifact of proofs.keys()) record(partial, artifact, "Sass @use from " + file);
  }
}

// Tailwind includes the whole src/glob and index.html as candidate class text.
// For files not otherwise connected to every Tailwind artifact, compute output
// again with only that one file excluded. A glob match alone is not evidence.
process.chdir(snapshot);
const require = createRequire(resolve(snapshot, "package.json"));
const config = require("./tailwind.config.js");
const css = "src/assets/tailwind.css";
const digest = text => createHash("sha256").update(text).digest("hex").slice(0, 12);
async function compile(content) {
  return (await postcss([tailwindcss({ ...config, content })]).process(source(css),
    { from: resolve(snapshot, css) })).css;
}
if (!cssTargets.has("npm-main") || !cssTargets.has("site-workbench")) throw new Error("Tailwind CSS graph incomplete");
const base = digest(await compile(config.content));
for (const artifact of cssTargets) {
  record("tailwind.config.js", artifact, "package.json postcss → Tailwind config → " + css + " (CSS " + base + ")");
  for (const file of ["src/assets/themeTokens.js", "src/assets/themeRoles.js"]) {
    record(file, artifact, "tailwind.config.js require → generated CSS");
  }
}
// Pre-filter omission runs with the locked Tailwind extractor/generator.
// Removing a file with no unique valid candidate cannot change generated CSS.
if (!Array.isArray(config.content)) throw new Error("Tailwind content transformer needs auditing");
const fg = require("fast-glob");
const resolveConfig = require("tailwindcss/resolveConfig");
const { createContext } = require("tailwindcss/lib/lib/setupContextUtils");
const { defaultExtractor } = require("tailwindcss/lib/lib/defaultExtractor");
const { generateRules } = require("tailwindcss/lib/lib/generateRules");
const context = createContext(resolveConfig(config));
const extract = defaultExtractor(context);
const sourceTexts = new Map(fg.sync(config.content).map(path => {
  const file = path.replace(/^\.\//, "");
  return [file, source(file)];
}));
const raw = skip => [{ extension: "html", raw: Array.from(sourceTexts, ([file, text]) =>
  file === skip ? "" : text).join("\n") }];
if (digest(await compile(raw())) !== base) throw new Error("Raw and file-glob Tailwind CSS differ");
const owners = new Map();
for (const [file, text] of sourceTexts) {
  for (const line of text.split("\n")) for (const token of extract(line.trim())) {
    if (!owners.has(token)) owners.set(token, file);
    else if (owners.get(token) !== file) owners.set(token, null);
  }
}
const candidates = new Map();
for (const [token, file] of owners) {
  const proofs = evidence.get(file);
  if (!proofs || [...cssTargets].every(a => proofs.has(a))) continue;
  if (!generateRules(new Set([token]), context).length) continue;
  if (!candidates.has(file)) candidates.set(file, []);
  candidates.get(file).push(token);
}
console.log(candidates.size, "files with unique Tailwind utility candidates outside their direct build graph");
for (const [file, tokens] of candidates) {
  const proofs = evidence.get(file);
  const omitted = digest(await compile(raw(file)));
  if (omitted !== base) for (const artifact of cssTargets) {
    if (!proofs.has(artifact)) record(file, artifact,
      `Tailwind content only: excluding this file changes CSS ${base} → ${omitted} (e.g. ${tokens.slice(0, 4).join(", ")})`);
  }
}

// Source-only imports from tests/stories may be erased by the release builds.
// Resolve their imports for the "none" rows, keeping test evidence separate.
const tests = new Map();
const compilerOptions = ts.readConfigFile(resolve(snapshot, "tsconfig.app.json"), ts.sys.readFile).config.compilerOptions;
const tsOptions = ts.convertCompilerOptionsFromJson(compilerOptions, snapshot).options;
const cache = ts.createModuleResolutionCache(snapshot, x => x, tsOptions);
function resolveSource(specifier, importer) {
  const style = specifier.startsWith(".") && /\.(?:css|scss|less)$/.test(specifier)
    ? resolve(snapshot, dirname(importer), specifier) : null;
  const found = style && existsSync(style) ? style
    : ts.resolveModuleName(specifier, resolve(snapshot, importer), tsOptions, ts.sys, cache)
      .resolvedModule?.resolvedFileName;
  if (!found?.startsWith(snapshot + "/")) return null;
  const dep = relative(snapshot, found);
  return dep.startsWith("node_modules/") ? null : dep;
}
function collect(entry, testRoot) {
  if (tests.has(entry)) return;
  tests.set(entry, testRoot);
  if (!/\.[jt]sx?$/.test(entry)) return;
  for (const imported of ts.preProcessFile(source(entry), true, true).importedFiles) {
    const dep = resolveSource(imported.fileName, entry);
    if (dep) collect(dep, testRoot);
  }
}
for (const dir of ["src", "test", "tests", "e2e"]) {
  for (const file of readdirSync(resolve(snapshot, dir), { recursive: true })) {
    const entry = dir + "/" + file;
    if (/\.(?:spec|test|stories)\.[jt]sx?$/.test(file) ||
      dir === "test" && /^setup\.[jt]s$/.test(file)) collect(entry, entry);
  }
}

for (const file of ["main.ts", "preview.ts"]) {
  const entry = ".storybook/" + file;
  if (existsSync(resolve(snapshot, entry))) collect(entry, entry);
}

const erased = new Map();
for (const [file, proofs] of evidence) {
  if (!proofs.size || !/\.[jt]sx?$/.test(file) || file.endsWith(".d.ts")) continue;
  if ([...proofs.values()].flatMap(p => [...p]).every(p => p.includes("Tailwind content only"))) continue;
  const ast = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest);
  for (const node of ast.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
    const dep = resolveSource(node.moduleSpecifier.text, file);
    if (dep && evidence.has(dep) && !evidence.get(dep).size) {
      const typeOnly = node.isTypeOnly || node.importClause?.isTypeOnly;
      erased.set(dep, (typeOnly ? "type-only import" : "import erased/tree-shaken") + " in " + file);
    }
  }
}

const clean = text => text.replace(/[\t\n]/g, " ");
const rows = ["file\tlines\tartifacts reached\tevidence"];
for (const [, file, lines] of counts) {
  const proof = evidence.get(file);
  let detail = [...proof].map(([arm, witnesses]) => arm + " ← " + [...witnesses].join(", ")).join("; ");
  if (!detail) {
    if (file === "src/pako.d.ts") detail = "dev typecheck only: tsconfig.app src include; ambient pako types for src/utils/urlParams.ts; not npm packed";
    else if (file === "src/vite-env.d.ts") detail = "dev typecheck only: tsconfig.app src include; ambient ImportMeta and Vite declarations; not npm packed";
    else if (erased.has(file)) detail = "compile-time only: " + erased.get(file) + "; no emitted chunk";
    else if (fixtures.has(file)) detail = "test fixture only: " + fixtures.get(file);
    else if (tests.has(file)) detail = "test/story source only: " + tests.get(file);
    else detail = "no shipped chunk, CSS change, npm pack entry, generator input, or resolved test/story import";
  }
  rows.push([file, lines, [...proof.keys()].join(", ") || "none", clean(detail)].join("\t"));
}
writeFileSync(output, rows.join("\n") + "\n");
console.log("Wrote", counts.length, "counted files,", "Tailwind CSS", base, "to", output);
