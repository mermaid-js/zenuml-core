// Builds the package's TypeScript declarations from source: one
// self-contained file per entry in dist/types, holding only what each entry
// exports. `--check` fails when they differ from the committed public API in
// api/; `--update` rewrites api/ after an intended change.
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { rollup } from "rollup";
import { dts } from "rollup-plugin-dts";

// Outside node_modules: the bundler leaves anything under it external.
const tmp = mkdtempSync(join(tmpdir(), "zenuml-types-"));
const entries = { index: "core.d.ts", parser: "parser/public.d.ts" };
rmSync("dist/types", { recursive: true, force: true });
execFileSync("tsc", ["-p", "tsconfig.types.json", "--outDir", tmp], {
  stdio: "inherit",
});

// tsc keeps the `@/` alias and stylesheet imports; neither resolves here.
for (const entry of readdirSync(tmp, { recursive: true })) {
  if (!entry.endsWith(".d.ts")) continue;
  const file = join(tmp, entry);
  writeFileSync(
    file,
    readFileSync(file, "utf8")
      .replace(/^import ["'][^"']+\.(css|less|scss)["'];\n/gm, "")
      .replace(/(["'])@\/([^"']+)\1/g, (_, quote, path) => {
        const target = relative(dirname(file), join(tmp, path));
        return (
          quote + (target.startsWith(".") ? target : `./${target}`) + quote
        );
      }),
  );
}

const mode = process.argv[2];
let stale = false;
for (const [name, input] of Object.entries(entries)) {
  const bundle = await rollup({ input: join(tmp, input), plugins: [dts()] });
  const { output } = await bundle.generate({ format: "es" });
  // Private members would make the class nominal for consumers.
  const text = output[0].code.replace(
    /^(?:[ \t]*\/\*\*(?:[^*]|\*(?!\/))*\*\/\n)?[ \t]*private [^\n]*;\n/gm,
    "",
  );
  if (/^import |^export .* from /m.test(text))
    throw new Error(`dist/types/${name}.d.ts must not import other modules`);
  mkdirSync("dist/types", { recursive: true });
  // .d.mts types the ESM files as ESM for node16/nodenext consumers.
  writeFileSync(`dist/types/${name}.d.ts`, text);
  writeFileSync(`dist/types/${name}.d.mts`, text);
  const api = `api/${name}.d.ts`;
  if (mode === "--update") writeFileSync(api, text);
  else if (mode === "--check" && readFileSync(api, "utf8") !== text) {
    console.error(`${api} differs from the declarations built from source.`);
    stale = true;
  }
}
rmSync(tmp, { recursive: true, force: true });
if (stale) {
  console.error(
    "Review the public API change, then run: bun run build:types --update",
  );
  process.exit(1);
}
