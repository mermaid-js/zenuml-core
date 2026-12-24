/** Shared parse path for the CLI's check and AST output modes. */
import Parser from "@/parser/index";
import { readCode } from "./inputs";

export async function parseInput(input: string) {
  let code: string;
  try {
    code = await readCode(input);
  } catch (err: any) {
    return { kind: "read-failed", message: err.message as string } as const;
  }
  Parser.ErrorDetails.length = 0;
  const tree = Parser.RootContext(code);
  return {
    kind: "parsed" as const,
    tree,
    errors: Parser.ErrorDetails.map(({ line, column, msg }) => ({
      line,
      column,
      msg,
    })),
  };
}

export async function checkOne(input: string) {
  const file = input === "-" ? "<stdin>" : input;
  const result = await parseInput(input);
  const errors =
    result.kind === "read-failed"
      ? [{ line: 0, column: 0, msg: result.message }]
      : result.errors;
  return { file, pass: errors.length === 0, errors };
}

export function printErrors(
  errors: Array<{ line: number; column: number; msg: string }>,
  prefix = "",
) {
  for (const { line, column, msg } of errors) {
    process.stderr.write(`${prefix}line ${line}, col ${column}: ${msg}\n`);
  }
}
