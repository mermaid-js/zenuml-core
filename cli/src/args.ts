import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const flags = [
  "md",
  "check",
  "parse",
  "json",
  "quiet",
  "help",
  "version",
  "watch",
] as const;
const textOptions = ["output", "outputFormat", "theme", "configFile"] as const;
const aliases = {
  "-i": "--input",
  "-o": "--output",
  "-e": "--outputFormat",
  "-s": "--scale",
  "-t": "--theme",
  "-c": "--configFile",
  "-q": "--quiet",
  "-h": "--help",
  "-V": "--version",
  "-w": "--watch",
};

export type CliArgs = {
  inputs: string[];
  scale?: number;
} & Partial<Record<(typeof flags)[number], boolean>> &
  Partial<Record<(typeof textOptions)[number], string>>;

export function fail(message: string): never {
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
}

export function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { inputs: [] };
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    const option = Object.prototype.hasOwnProperty.call(aliases, raw)
      ? aliases[raw as keyof typeof aliases]
      : raw;
    const flag = flags.find((key) => option === "--" + key);
    const text = textOptions.find((key) => option === "--" + key);
    if (flag) args[flag] = true;
    else if (text) args[text] = argv[++i];
    else if (option === "--input") args.inputs.push(argv[++i]);
    else if (option === "--scale") args.scale = Number(argv[++i]);
    else {
      process.stderr.write(
        `Unknown option: ${raw}\nRun "zenuml --help" for usage.\n`,
      );
      process.exit(1);
    }
  }
  return args;
}

export function loadConfigFile(path: string): Record<string, unknown> {
  const file = resolve(path);
  let raw: string;
  try {
    raw = readFileSync(file, "utf-8");
  } catch {
    fail(`Cannot read config file: ${file}`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    fail(`Invalid JSON in config file: ${file}`);
  }
}
