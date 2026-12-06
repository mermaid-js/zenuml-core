// Emits the package's TypeScript declarations from source into dist/types.
// tsc keeps the `@/` path alias and stylesheet side-effect imports in the
// emitted files; consumers resolve neither, so rewrite the alias to relative
// paths and drop the stylesheet imports.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const out = "dist/types";
rmSync(out, { recursive: true, force: true });
execFileSync("tsc", ["-p", "tsconfig.types.json"], { stdio: "inherit" });

for (const entry of readdirSync(out, { recursive: true })) {
  if (!entry.endsWith(".d.ts")) continue;
  const file = join(out, entry);
  const source = readFileSync(file, "utf8");
  const text = source
    .replace(/^import ["'][^"']+\.(css|less|scss)["'];\n/gm, "")
    .replace(/(["'])@\/([^"']+)\1/g, (_, quote, path) => {
      const target = relative(dirname(file), join(out, path));
      return quote + (target.startsWith(".") ? target : `./${target}`) + quote;
    });
  if (text !== source) writeFileSync(file, text);
}
