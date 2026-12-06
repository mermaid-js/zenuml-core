import { renderToSvg, type RenderOptions } from "@/svg/renderToSvg";
import { ensureDiagramIconsLoaded } from "@/svg/icons";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, basename, extname, dirname, join } from "node:path";
import type { CliArgs } from "./args";
import { extractZenumlBlocks } from "./markdown";
import { rasterizeToPng } from "./png";
import { isDirectory, readCode, resolveOutput } from "./inputs";

export interface RenderConfig {
  configScale?: number;
  configTheme?: string;
  configOutputFormat?: string;
}

function settings(args: CliArgs, config: RenderConfig, output?: string) {
  const ext = output && extname(output).toLowerCase();
  const format =
    args.outputFormat ??
    config.configOutputFormat ??
    (ext === ".png" ? "png" : "svg");
  if (format !== "svg" && format !== "png") {
    throw new Error(
      `Unsupported output format: "${format}". Use "svg" or "png".`,
    );
  }
  const theme = args.theme ?? config.configTheme;
  return {
    format,
    scale: args.scale ?? config.configScale ?? 2,
    options: theme ? { theme: theme as RenderOptions["theme"] } : {},
  };
}

async function renderImage(
  code: string,
  config: ReturnType<typeof settings>,
  label: string,
  output: string,
) {
  let result: ReturnType<typeof renderToSvg>;
  try {
    await ensureDiagramIconsLoaded(code);
    result = renderToSvg(code, config.options);
  } catch (error) {
    throw new Error(`Failed to render ${label}: ${(error as Error).message}`);
  }
  // Create the directory between SVG layout and optional rasterization.
  prepareOutput(output);
  return config.format === "png"
    ? rasterizeToPng(result.svg, result.width, result.height, config.scale)
    : result.svg;
}

function prepareOutput(output: string) {
  if (output !== "-") mkdirSync(dirname(output), { recursive: true });
}

function writeOutput(
  output: string,
  bytes: string | Buffer,
  progress: boolean,
) {
  if (output === "-") process.stdout.write(bytes);
  else {
    writeFileSync(output, bytes);
    if (progress) process.stderr.write(`Wrote ${output}\n`);
  }
}

const stem = (path: string) => basename(path, extname(path));

export async function renderMarkdownFile(
  input: string,
  args: CliArgs,
  config: RenderConfig,
) {
  const document = await readCode(input);
  const image = settings(args, config);
  const inputPath = input === "-" ? undefined : resolve(input);
  const output =
    args.output === "-"
      ? "-"
      : args.output
        ? resolve(args.output)
        : inputPath
          ? join(dirname(inputPath), stem(input) + "-rendered.md")
          : "-";
  const dir =
    output !== "-"
      ? dirname(output)
      : inputPath
        ? dirname(inputPath)
        : process.cwd();
  const name = inputPath
    ? stem(input)
    : output !== "-"
      ? stem(output)
      : "diagram";
  const progress = !args.quiet && !args.watch;

  const blocks = extractZenumlBlocks(document);
  const links = new Map<number, string>();
  for (const block of blocks) {
    if (block.empty) continue;
    const file = `${name}-zenuml-${block.index}.${image.format}`;
    const path = join(dir, file);
    writeOutput(
      path,
      await renderImage(block.code, image, `zenuml block ${block.index}`, path),
      progress,
    );
    links.set(
      block.index,
      `![${block.title || `diagram ${block.index + 1}`}](${file})`,
    );
  }

  // Keep the original reverse-order replacement for repeated fences.
  const result = blocks
    .reverse()
    .reduce(
      (text, block) => text.replace(block.raw, links.get(block.index) ?? ""),
      document,
    );
  prepareOutput(output);
  writeOutput(output, result, progress);
}

export async function renderOneFile(
  input: string,
  args: CliArgs,
  config: RenderConfig,
) {
  let output = resolveOutput(input, args.output);
  const image = settings(args, config, output);
  const code = await readCode(input);
  if (
    image.format === "png" &&
    output !== "-" &&
    (!args.output || isDirectory(resolve(args.output)))
  ) {
    output = output.slice(0, -extname(output).length) + ".png";
  }
  const bytes = await renderImage(code, image, "diagram", output);
  if (output === "-") return void writeOutput(output, bytes, false);
  try {
    writeOutput(output, bytes, !args.quiet);
  } catch {
    throw new Error(`Cannot write output file: ${output}`);
  }
}
