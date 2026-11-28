/* eslint-env node */
import { resolve } from "path";
import { defineConfig } from "vite";
import { alias } from "./vite.shared";

// Headless parser build: bundles the DOM-free ANTLR parser layer into a
// Node-safe ESM + CJS module published at the `@zenuml/core/parser` subpath.
// The main `.` entry (`src/core.tsx`) pulls in the React/DOM renderer and
// cannot be imported server-side; this entry can.
// The entry is `src/parser/public.ts` (not `index.ts`) so the published bundle
// exports ONLY `validate`/`parse` — matching `types/parser/index.d.ts` — instead
// of also leaking `index.js`'s in-repo ANTLR helpers into the public contract.
// `antlr4` stays external so consumers resolve it from their own node_modules.
// Since 4.13 antlr4 ships a CommonJS build next to its ESM one, so
// `require("antlr4")` in the CJS bundle loads `dist/antlr4.node.cjs`. That
// module is `{ __esModule, default, ...named }`, and Rollup's default interop
// would read the default export's API off the module instead of `.default`;
// `interop: "auto"` honors `__esModule`. (antlr4 4.11 was ESM-only: the CJS
// entry then needed a Node with `require(esm)` on by default, which is where
// the 22.12 floor of `engines.node` came from.)
export default defineConfig({
  build: {
    target: "esnext",
    lib: {
      entry: resolve(__dirname, "src/parser/public.ts"),
      formats: ["es", "cjs"],
      fileName: (format) => (format === "es" ? "index.mjs" : "index.cjs"),
    },
    outDir: "dist/parser",
    emptyOutDir: true,
    copyPublicDir: false,
    sourcemap: process.env.RELEASE === "1",
    rollupOptions: {
      external: ["antlr4"],
      output: { interop: "auto" },
    },
  },
  resolve: { alias },
});
