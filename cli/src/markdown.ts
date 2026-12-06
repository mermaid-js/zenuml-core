export interface ZenumlBlock {
  index: number;
  code: string;
  title: string;
  raw: string;
  empty: boolean;
}

export function extractZenumlBlocks(document: string): ZenumlBlock[] {
  const fence = /^(`{3,})zenuml([^\n]*)\n([\s\S]*?)\n?\1\s*$/gm;
  return Array.from(
    document.matchAll(fence),
    ([raw, , title, code], index) => ({
      index,
      code,
      title: title.trim(),
      raw,
      empty: code.trim().length === 0,
    }),
  );
}
