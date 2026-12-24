import { defineConfig, type Plugin, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";
import { execSync } from "child_process";
import svgr from "vite-plugin-svgr";
import { alias, versionDefines } from "./vite.shared";

// e2e fixtures are served via the Vite dev server (Playwright launches
// `bun run dev` — see playwright.config.ts), so they don't need to be part
// of the production site build. Set INCLUDE_E2E_HTML=1 to bundle them into
// a built site (rare; only needed if hosting the fixtures statically
// instead of running them via dev server).
function getE2eHtmlFiles() {
  const e2eFolder = resolve(__dirname, "e2e");
  const strings = execSync(`find ${e2eFolder} -name '*.html'`)
    .toString()
    .split("\n");
  // remove empty string
  strings.pop();
  return strings;
}

// The site's pages live in apps/ but keep their published URLs.
const pages: Record<string, string> = {
  "/index.html": "/apps/workbench/index.html",
  "/embed.html": "/apps/embed/embed.html",
  "/renderer.html": "/apps/renderer/renderer.html",
};

// Serves each page at its published URL, and builds it under that name.
function publishedPages(): Plugin {
  const serve = (req: { url?: string }, _: unknown, next: () => void) => {
    const [path, query = ""] = (req.url ?? "").split(/(?=\?)/);
    // `/` and `/embed` stand for `/index.html` and `/embed.html`, as in Vite.
    const page = path === "/" ? "/index.html" : path;
    const source = pages[page] ?? pages[page + ".html"];
    if (source) req.url = source + query;
    next();
  };
  return {
    name: "published-pages",
    configureServer(server) {
      server.middlewares.use(serve);
      // Again after Vite's SPA fallback, which sends unknown paths to /index.html.
      return () => server.middlewares.use(serve);
    },
    generateBundle: {
      // Vite emits the HTML pages in its own generateBundle.
      order: "post",
      handler(_, bundle) {
        for (const [url, source] of Object.entries(pages)) {
          const page = bundle[source.slice(1)];
          if (page) page.fileName = url.slice(1);
        }
      },
    },
  };
}

const includeE2eHtml = process.env.INCLUDE_E2E_HTML === "1";
const e2eHtmlFiles = includeE2eHtml ? getE2eHtmlFiles() : [];

function inlineReleasedPage(path: string, coreUrl: string): Plugin {
  return {
    name: "inline-released-page",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const page = bundle[path.slice(1)];
        if (page?.type !== "asset" || typeof page.source !== "string")
          this.error(`Missing released HTML for ${path}`);

        const scripts =
          /<script type="module" crossorigin src="([^"]+)"><\/script>/g;
        const entries = [...page.source.matchAll(scripts)].filter(
          ([, url]) => url !== coreUrl,
        );
        const chunk = entries.length === 1 && bundle[entries[0][1].slice(1)];
        if (
          !chunk ||
          chunk.type !== "chunk" ||
          chunk.imports.some((url) => url !== coreUrl) ||
          chunk.dynamicImports.length ||
          chunk.referencedFiles.length ||
          chunk.viteMetadata?.importedCss.size ||
          chunk.viteMetadata?.importedAssets.size ||
          /<\/script/i.test(chunk.code)
        ) {
          this.error(
            `Released ${path} must have one inlinable module with no local dependencies`,
          );
        }
        page.source = page.source.replace(scripts, (_, url) =>
          url === coreUrl ? "" : `<script type="module">${chunk.code}</script>`,
        );
        delete bundle[chunk.fileName];
        if (path === pages["/embed.html"]) {
          this.emitFile({
            type: "asset",
            fileName: "_headers",
            source: "/embed\n  X-ZenUML-Embed-Mode: self-contained\n",
          });
        }
      },
    },
  };
}

function releasedPages(): UserConfig {
  const release = process.env.ZENUML_WEBSITE_VERSION;
  const page = process.env.ZENUML_WEBSITE_PAGE;
  if (!release || (page !== "renderer" && page !== "embed"))
    throw new Error("Use bun run build:website to build released pages");
  const path = pages[`/${page}.html`];
  const distribution = `https://cdn.jsdelivr.net/npm/@zenuml/core@${release}/dist`;
  const coreUrl = `${distribution}/zenuml.esm.mjs`;
  return {
    publicDir: false,
    build: {
      target: "esnext",
      outDir: "dist-website",
      emptyOutDir: false,
      modulePreload: false,
      rollupOptions: {
        // A single entry keeps each document independent of release-site chunks.
        input: path.slice(1),
        external: ["@/core"],
        output: { inlineDynamicImports: true, paths: { "@/core": coreUrl } },
      },
    },
    define: {
      "import.meta.env.VITE_DIAGRAM_FONT_URL": JSON.stringify(
        `${distribution}/fonts/MS-Sans-Serif.ttf`,
      ),
    },
    resolve: { alias },
    plugins: [
      publishedPages(),
      inlineReleasedPage(path, coreUrl),
      {
        name: "website-favicon",
        transformIndexHtml: (html) =>
          html.replace('href="/vite.svg"', 'href="/assets/favicon.svg"'),
      },
    ],
  };
}

const workbenchConfig = (mode: string) => ({
  base: mode === "gh-pages" ? "/zenuml-core/" : "/",
  build: {
    target: "esnext",
    rollupOptions: {
      input: [
        ...Object.values(pages).map((source) => source.slice(1)),
        ...e2eHtmlFiles,
      ],
    },
  },
  resolve: { alias },
  server: {
    allowedHosts: ["mmd-zenuml-core-app.zenuml.com"],
  },
  plugins: [svgr(), react(), publishedPages()],
  define: {
    "process.env.NODE_ENV": JSON.stringify(mode),
    "process.env.VITE_BUILD_TIME": JSON.stringify(new Date().toISOString()),
    ...versionDefines(),
  },
  css: {
    preprocessorOptions: {
      scss: {
        api: "modern-compiler" as const,
      },
    },
  },
  test: {
    // used by vitest: https://vitest.dev/guide/#configuring-vitest
    // need this to run vitest in webstorm ide. vitest has better integration than bun
    environment: "jsdom",
    reportOnFailure: true,
    globals: true,
    coverage: {
      provider: "v8", // or 'v8'
    },
    setupFiles: resolve(__dirname, "test/setup.ts"),
    exclude: [
      "node_modules/**",
      "tests/**", // Exclude Playwright tests
    ],
  },
});

export default defineConfig(({ mode }) =>
  mode === "released-pages" ? releasedPages() : workbenchConfig(mode),
);
