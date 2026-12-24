export const formatText = (text: string): string =>
  text
    .replace(/[\n\r]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*([,;.])\s*/g, "$1")
    .replace(/\s*(\()\s*|\s*(\))/g, "$1$2")
    .replace(/\s+$/g, "")
    .replace(/^"(.*)"$/, "$1");

/** The newline itself belongs to the previous line, for parser token ranges. */
export const getLineHead = (code: string, position: number) => {
  const from = code[position] === "\n" ? position - 1 : position;
  return from < 0 || !Number.isInteger(from)
    ? 0
    : code.lastIndexOf("\n", from) + 1;
};

export const getPrevLineHead = (code: string, position: number) =>
  getLineHead(code, getLineHead(code, position) - 1);

export const getPrevLine = (code: string, position: number) =>
  code.slice(getPrevLineHead(code, position), getLineHead(code, position));

export const getLineTail = (code: string, offset: number) => {
  const next = code.indexOf("\n", offset);
  return next < 0 ? code.length : next + 1;
};

export const indentOf = (line: string) => line.match(/^\s*/)?.[0] ?? "";
