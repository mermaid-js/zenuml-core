import { readFileSync, statSync } from "node:fs";
import { resolve, basename, extname, dirname, join } from "node:path";

export function expandInputs(inputs: string[]): string[] {
  return inputs.flatMap((input) => {
    if (!/[*?[]/.test(input)) return [input];
    const matches = [...new Bun.Glob(input).scanSync({ onlyFiles: true })];
    if (!matches.length)
      throw new Error(`Glob pattern "${input}" matched no files`);
    return matches.sort();
  });
}

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export async function readCode(input: string): Promise<string> {
  if (input === "-") {
    const chunks: Uint8Array[] = [];
    for await (const chunk of Bun.stdin.stream())
      chunks.push(chunk as Uint8Array);
    return Buffer.concat(chunks).toString("utf-8");
  }
  const path = resolve(input);
  try {
    return readFileSync(path, "utf-8");
  } catch {
    throw new Error(`Cannot read input file: ${path}`);
  }
}

export function resolveOutput(input: string, output?: string): string {
  const path = output === undefined ? undefined : resolve(output);
  if (output === "-") return "-";
  if (path && !isDirectory(path)) return path;
  if (input === "-") return "-";
  const filename = basename(input, extname(input)) + ".svg";
  return join(path ?? dirname(resolve(input)), filename);
}
