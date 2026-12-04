/** Command-line argument and config file parsing. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface CliArgs {
  inputs: string[];
  output?: string;
  outputFormat?: string;
  scale?: number;
  theme?: string;
  configFile?: string;
  check: boolean;
  parse: boolean;
  json: boolean;
  quiet: boolean;
  help: boolean;
  version: boolean;
  md: boolean;
  watch: boolean;
}

type Flag =
  | "md"
  | "check"
  | "parse"
  | "json"
  | "quiet"
  | "help"
  | "version"
  | "watch";
type TextOption = "output" | "outputFormat" | "theme" | "configFile";

const flags = new Map<string, Flag>([
  ["--md", "md"],
  ["--check", "check"],
  ["--parse", "parse"],
  ["--json", "json"],
  ["-q", "quiet"],
  ["--quiet", "quiet"],
  ["-h", "help"],
  ["--help", "help"],
  ["-V", "version"],
  ["--version", "version"],
  ["-w", "watch"],
  ["--watch", "watch"],
]);

const textOptions = new Map<string, TextOption>([
  ["-o", "output"],
  ["--output", "output"],
  ["-e", "outputFormat"],
  ["--outputFormat", "outputFormat"],
  ["-t", "theme"],
  ["--theme", "theme"],
  ["-c", "configFile"],
  ["--configFile", "configFile"],
]);

export function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    inputs: [],
    check: false,
    parse: false,
    json: false,
    quiet: false,
    help: false,
    version: false,
    md: false,
    watch: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const option = argv[i];
    const flag = flags.get(option);
    const text = textOptions.get(option);
    if (flag) {
      args[flag] = true;
    } else if (text) {
      args[text] = argv[++i];
    } else if (option === "-i" || option === "--input") {
      args.inputs.push(argv[++i]);
    } else if (option === "-s" || option === "--scale") {
      args.scale = Number(argv[++i]);
    } else {
      process.stderr.write(
        `Unknown option: ${option}\nRun "zenuml --help" for usage.\n`,
      );
      process.exit(1);
    }
  }
  return args;
}

/** Load and merge config file values (if any). CLI flags override config. */
export function loadConfigFile(filePath: string): Record<string, unknown> {
  const resolved = resolve(filePath);
  let raw: string;
  try {
    raw = readFileSync(resolved, "utf-8");
  } catch {
    process.stderr.write(`Error: Cannot read config file: ${resolved}\n`);
    process.exit(1);
  }
  try {
    return JSON.parse(raw);
  } catch {
    process.stderr.write(`Error: Invalid JSON in config file: ${resolved}\n`);
    process.exit(1);
  }
}
