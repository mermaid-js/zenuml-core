import { build } from "vite";
import { realpathSync, writeFileSync } from "node:fs";
import { resolve, relative } from "node:path";

if (process.argv.length !== 4) throw new Error("usage: node build-graph.mjs <pinned snapshot> <graph.json>");
const snapshot = realpathSync(process.argv[2]);
const output = resolve(process.argv[3]);
process.chdir(snapshot);
process.env.RELEASE = "1";
// Only the site build label reads Git metadata. The snapshot is a git archive.
process.env.DOCKER = "1";
const clean = id => {
  id = id.replace(/^\0/, "");
  if (!id.startsWith(snapshot + "/")) return null;
  id = relative(snapshot, id);
  return id.startsWith("node_modules/") ? null : id;
};
const artifacts = {};

for (const [name, config] of [
  ["npm-main", "lib"], ["parser", "parser"], ["cli", "cli"],
  ["lsp-stdio", "lsp"], ["lsp-worker", "lsp-worker"], ["site", ""], ["fixtures", ""],
]) {
  if (name === "fixtures") process.env.INCLUDE_E2E_HTML = "1";
  else delete process.env.INCLUDE_E2E_HTML;
  const rows = [];
  const graph = {
    name: "release-reachability-evidence",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(options, bundle) {
        const chunks = Object.values(bundle).filter(x => x.type === "chunk").map(chunk => ({
          file: chunk.fileName,
          entry: clean(chunk.facadeModuleId ?? ""),
          imports: chunk.imports.filter(file => file in bundle),
          dynamic: chunk.dynamicImports.filter(file => file in bundle),
          css: [...(chunk.viteMetadata?.importedCss ?? [])],
          modules: Object.fromEntries(Object.entries(chunk.modules).flatMap(([id, meta]) => {
            const path = clean(id);
            return path ? [[path, meta.renderedLength]] : [];
          })),
        }));
        const html = Object.fromEntries(Object.values(bundle).filter(x =>
          x.type === "asset" && x.fileName.endsWith(".html")).map(asset => [
          asset.fileName,
          [...String(asset.source).matchAll(/(?:src|href)="([^"]+)"/g)]
            .map(match => match[1].replace(/^\//, "")).filter(file => file in bundle),
        ]));
        const modules = Object.fromEntries([...this.getModuleIds()].flatMap(id => {
          const path = clean(id);
          if (!path) return [];
          const info = this.getModuleInfo(id);
          return [[path, { included: info.isIncluded, imports: [...info.importedIds, ...info.dynamicallyImportedIds]
            .map(clean).filter(Boolean) }]];
        }));
        rows.push({ format: options.format, chunks, html, modules });
      },
    },
  };
  await build({
    root: snapshot,
    configFile: resolve(snapshot, "vite.config" + (config ? "." + config : "") + ".ts"),
    plugins: [graph],
    logLevel: "error",
    build: { write: false, reportCompressedSize: false },
  });
  artifacts[name] = rows;
  writeFileSync(output, JSON.stringify(artifacts));
  console.log(name, rows.length, "outputs captured");
}
