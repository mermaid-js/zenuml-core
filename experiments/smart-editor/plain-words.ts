/**
 * Rewrite parser error messages in plain words for people who have never seen
 * ZenUML. Langium's messages name token types ('CPAR') and say "end of file";
 * a newcomer reads neither. The ANTLR language server words the same errors
 * as "missing ')' at …" and "mismatched input '}' expecting <EOF>". Messages
 * that are already plain pass through.
 */

const MISSING: Record<string, string> = {
  CPAR: "A closing ) is missing here.",
  CBRACE: "A closing } is missing. Every { needs a matching }.",
  OPAR: "An opening ( is missing here.",
  OBRACE: "An opening { is missing here.",
};

const TOKEN: Record<string, string> = {
  ")": "CPAR",
  "}": "CBRACE",
  "(": "OPAR",
  "{": "OBRACE",
};

export function plainWords(message: string): string {
  const missing =
    /^Expecting token of type '([A-Z_]+)' but found/.exec(message)?.[1] ??
    TOKEN[/^missing '(.)'/.exec(message)?.[1] ?? ""];
  if (missing !== undefined)
    return MISSING[missing] ?? "Something is missing here.";

  const found =
    /^Expecting end of file but found `([^`]*)`/.exec(message)?.[1] ??
    /^(?:mismatched|extraneous) input '(.*)' expecting \{?<EOF>/.exec(
      message,
    )?.[1];
  if (found !== undefined) {
    if (found === "}") {
      return "This } has no matching {. Remove it, or add the { it belongs to.";
    }
    if (found === "else") {
      return "`else` only works right after an if { ... } block.";
    }
    return `I did not expect \`${found}\` here. Check the line above, or delete it.`;
  }

  return message;
}
