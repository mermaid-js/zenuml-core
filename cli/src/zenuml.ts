#!/usr/bin/env bun
import { setCanvasContext } from "@/positioning/WidthProviderFunc";
import {
  IBM_PLEX_SANS_400_WOFF2_BASE64,
  IBM_PLEX_SANS_FAMILY,
} from "@/svg/fonts/ibmPlexSans";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fail, parseArgs, loadConfigFile } from "./args";
import { serializeParseTree } from "./astSerializer";
import { checkOne, parseInput, printErrors } from "./check";
import { expandInputs, isDirectory } from "./inputs";
import { extractZenumlBlocks } from "./markdown";
import { closeBrowser } from "./png";
import { renderMarkdownFile, renderOneFile } from "./render";
import type { RenderConfig } from "./render";
import { startWatchMode } from "./watch";

export { extractZenumlBlocks, startWatchMode };
export type { ZenumlBlock } from "./markdown";
export type { WatchHandle } from "./watch";

function readVersion(): string {
  const pkgPath = fileURLToPath(new URL("../../package.json", import.meta.url));
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
    return pkg.version ?? "unknown";
  } catch {
    return "unknown";
  }
}

function printHelp(): void {
  const help = `
Usage: zenuml [options]

Render ZenUML DSL text to SVG or PNG.

Rendering:
  -i, --input <file>           Input file (use "-" for stdin; repeatable)
  -o, --output <file>          Output file (use "-" for stdout; default: <input>.svg)
  -e, --outputFormat <format>  Output format: "svg" (default) or "png"
  -s, --scale <factor>         Pixel scale factor for PNG (default: 2; ignored for SVG)
  -t, --theme <name>           Theme: default, mermaid, clean-light, dark, neon
                               (clean-dark and darcula are aliases of dark;
                               prefix "theme-"; unknown names use default)
  -c, --configFile <file>      JSON config file with { theme, scale, outputFormat }
  --md                         Markdown mode: render zenuml code blocks and produce output Markdown

Validation:
  --check                      Validate syntax without rendering (exit 0 if valid, 1 if errors)
  --parse                      Parse input and output AST as JSON (exit 0 if valid, 1 if errors)
  --json                       Machine-readable JSON output for --check mode

Batch & Watch:
  -w, --watch                  Watch input files and re-render on change (incompatible with --check, --parse, stdin)

General:
  -q, --quiet                  Suppress non-error output
  -h, --help                   Show this help message
  -V, --version                Show version number

Config file values are overridden by CLI flags.
Rendering flags (-o, -e, -t, -s) are silently ignored in --check and --parse modes.

Examples:
  zenuml -i diagram.zenuml
  zenuml -i diagram.zenuml -o output.svg
  zenuml -i diagram.zenuml -o output.png
  zenuml -i diagram.zenuml -e png -s 3
  zenuml -i diagram.zenuml -c config.json
  cat diagram.zenuml | zenuml -i - -o -
  zenuml --check -i file1.zenuml -i file2.zenuml
  zenuml --check --json -i file1.zenuml -i file2.zenuml
  zenuml --parse -i diagram.zenuml
  zenuml -i readme.md --md
  zenuml -i readme.md --md -e png

PNG output requires the optional Playwright runtime and a Chromium browser:
  npm install playwright-core
  npx playwright-core install chromium

To use an existing Chrome/Chromium binary:
  ZENUML_CHROMIUM_PATH=/path/to/chrome zenuml -i diagram.zenuml -o output.png
`.trimStart();
  process.stdout.write(help);
}

const markdown = /\.(?:md|markdown)$/i;

async function inspect(
  args: ReturnType<typeof parseArgs>,
  inputs: string[],
): Promise<never> {
  if (!args.check) {
    if (inputs.length > 1) fail("--parse supports only a single input file.");
    const result = await parseInput(inputs[0]);
    if (result.kind === "read-failed") fail(result.message);
    if (result.errors.length) {
      printErrors(result.errors);
      process.exit(1);
    }
    process.stdout.write(
      JSON.stringify(serializeParseTree(result.tree), null, 2) + "\n",
    );
    process.exit(0);
  }

  const results: Awaited<ReturnType<typeof checkOne>>[] = [];
  for (const input of inputs) results.push(await checkOne(input));
  if (args.json) process.stdout.write(JSON.stringify(results, null, 2) + "\n");
  else
    for (const { file, errors } of results) {
      if (!errors.length) continue;
      if (inputs.length > 1) process.stderr.write(file + ":\n");
      printErrors(errors, inputs.length > 1 ? "  " : "");
    }
  process.exit(results.some((r) => !r.pass) ? 1 : 0);
}

async function renderBatch(
  inputs: string[],
  render: (input: string) => Promise<void>,
  progress: boolean,
  markdownMode: boolean,
) {
  let errors = 0;
  for (const input of inputs) {
    if (progress && !markdownMode) {
      process.stderr.write(
        `Rendering ${input === "-" ? "<stdin>" : input}...\n`,
      );
    }
    try {
      await render(input);
    } catch (error) {
      errors++;
      const prefix = markdownMode ? "Error: " : `Error: ${input}: `;
      process.stderr.write(prefix + (error as Error).message + "\n");
    }
  }
  if (progress && inputs.length > 1) {
    process.stderr.write(
      `Rendered ${inputs.length - errors} files (${errors} errors)\n`,
    );
  }
  if (errors || markdownMode) process.exit(errors ? 1 : 0);
}

async function main(): Promise<void> {
  // The measured font must be registered before creating the canvas context.
  if (!globalThis.OffscreenCanvas && typeof document === "undefined") {
    try {
      const { createCanvas, GlobalFonts } = await import("@napi-rs/canvas");
      GlobalFonts.register(
        Buffer.from(IBM_PLEX_SANS_400_WOFF2_BASE64, "base64"),
        IBM_PLEX_SANS_FAMILY,
      );
      setCanvasContext(createCanvas(1, 1).getContext("2d") as any);
    } catch {
      // Canvas is optional. The SVG renderer falls back to character estimates.
    }
  }

  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }
  if (args.version) {
    process.stdout.write(readVersion() + "\n");
    process.exit(0);
  }
  if (!args.inputs.length) fail("-i/--input is required. Use -h for help.");

  let inputs: string[];
  try {
    inputs = expandInputs(args.inputs);
  } catch (error) {
    fail((error as Error).message);
  }
  if (args.watch) {
    const conflict = args.check
      ? "--check"
      : args.parse
        ? "--parse"
        : inputs.includes("-")
          ? "stdin input"
          : "";
    if (conflict) fail(`--watch is incompatible with ${conflict}.`);
  }
  if (args.check || args.parse) return inspect(args, inputs);

  const cfg = args.configFile ? loadConfigFile(args.configFile) : {};
  if (
    inputs.length > 1 &&
    args.output &&
    args.output !== "-" &&
    !isDirectory(resolve(args.output))
  ) {
    fail("-o must be a directory when multiple input files are provided.");
  }
  const config: RenderConfig = {
    configScale: typeof cfg.scale === "number" ? cfg.scale : undefined,
    configTheme: typeof cfg.theme === "string" ? cfg.theme : undefined,
    configOutputFormat:
      typeof cfg.outputFormat === "string" ? cfg.outputFormat : undefined,
  };
  const markdownMode =
    !!args.md || inputs.some((input) => input !== "-" && markdown.test(input));
  if (markdownMode && inputs.length > 1)
    fail("--md mode supports only a single input file.");
  const [first] = inputs;
  if (args.md && first !== "-" && !markdown.test(first)) {
    fail(`--md flag requires a .md or .markdown input file, got: ${first}`);
  }

  const render = (input: string) =>
    (markdownMode ? renderMarkdownFile : renderOneFile)(input, args, config);
  if (!args.watch)
    return renderBatch(inputs, render, !args.quiet, markdownMode);
  const { shutdown } = await startWatchMode(inputs, render);
  process.on("SIGINT", () => {
    shutdown();
    process.exit(0);
  });
  await new Promise<void>(() => {});
}

if (import.meta.main) main().finally(closeBrowser);
