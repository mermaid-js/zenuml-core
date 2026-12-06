import type { marked } from "marked";
import { lexComment } from "@/parser/commentMarkdown";
import type { CommentGeometry } from "../buildStatementGeometry";
import { esc, styleToAttr } from "./svgUtils";
import { measureTextWithFont } from "@/positioning/WidthProviderFunc";

/**
 * Convert markdown text to SVG-safe content using the same parser (marked)
 * that the HTML renderer uses. This ensures code spans like `text` have
 * their backticks stripped, bold/italic get SVG-equivalent tspan styling,
 * and the rendered text content matches what HTML shows.
 */
function markdownToSvgLines(text: string): string[] {
  const tokens = lexComment(text);
  return collectLines(tokens);
}

function collectLines(tokens: marked.TokensList | marked.Token[]): string[] {
  const lines: string[][] = [[]];

  const pushFragment = (fragment: string) => {
    if (fragment) {
      lines[lines.length - 1].push(fragment);
    }
  };

  const pushLineBreak = () => {
    lines.push([]);
  };

  const walkTokens = (tokenList: marked.TokensList | marked.Token[]) => {
    tokenList.forEach((token, index) => {
      walkToken(token);

      if (
        index < tokenList.length - 1 &&
        (token.type === "paragraph" || token.type === "code")
      ) {
        pushLineBreak();
      }
    });
  };

  const walkToken = (token: marked.Token): void => {
    switch (token.type) {
      case "paragraph":
        walkTokens(token.tokens || []);
        return;
      case "code": {
        const codeLines = token.text.split("\n");
        codeLines.forEach((line, index) => {
          if (index > 0) {
            pushLineBreak();
          }
          pushFragment(`<tspan font-family="monospace">${esc(line)}</tspan>`);
        });
        return;
      }
      case "codespan":
        pushFragment(esc(token.text));
        return;
      case "strong":
        pushFragment(
          `<tspan font-weight="bold">${collectLines(token.tokens || []).join("")}</tspan>`,
        );
        return;
      case "em":
        pushFragment(
          `<tspan font-style="italic">${collectLines(token.tokens || []).join("")}</tspan>`,
        );
        return;
      case "text":
        if ("tokens" in token && token.tokens) {
          walkTokens(token.tokens);
          return;
        }
        pushFragment(esc(token.raw));
        return;
      case "br":
        pushLineBreak();
        return;
      case "space":
        return;
      default:
        pushFragment(esc(token.raw || ""));
    }
  };

  walkTokens(tokens);

  return lines.map((line) => line.join(""));
}

export function renderComment(c: CommentGeometry): string {
  const styleAttr = c.style ? ` style="${styleToAttr(c.style)}"` : "";
  const rich = richCommentLines(c.text);
  if (rich) return renderRichComment(c, rich, styleAttr);
  const lines = markdownToSvgLines(c.text);
  const tspans = lines
    .map((line, index) =>
      index === 0
        ? `<tspan x="${c.x}" y="${c.y}">${line || " "}</tspan>`
        : `<tspan x="${c.x}" dy="20">${line || " "}</tspan>`,
    )
    .join("");
  return `<text class="comment-text"${styleAttr}>${tspans}</text>`;
}

/*
 * Rich comments: Markdown beyond paragraphs, emphasis and breaks. The HTML
 * view (markdownToReact.tsx under Tailwind preflight and Cosmetic.scss) shows
 * headings and links as plain text, list items 20px in without markers, and
 * code with a 2px-padded background. Each block starts a 20px line.
 */
interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  del?: boolean;
  mono?: boolean;
  method?: string;
  /** Opens or closes a code background. */
  open?: boolean;
  close?: boolean;
}
interface Line {
  indent: number;
  runs: Run[];
}

const PLAIN = new Set(["paragraph", "text", "strong", "em", "br", "space"]);
// Unanchored, like markdownToReact's ENDPOINT_PATTERN.
const ENDPOINT =
  /(GET|HEAD|POST|PUT|DELETE|CONNECT|OPTIONS|TRACE|PATCH)\s+(.+)/i;
const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};
const unescape = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]);

const isPlain = (tokens: marked.Token[]): boolean =>
  tokens.every(
    (token) =>
      PLAIN.has(token.type) &&
      isPlain(("tokens" in token && token.tokens) || []),
  );

/** The lines of a rich comment, or undefined for a plain one. */
export function richCommentLines(text: string): Line[] | undefined {
  const tokens = lexComment(text);
  if (isPlain(tokens)) return undefined;
  const lines: Line[] = [];
  blocks(tokens, 0, lines);
  return lines.map((line) => ({ ...line, runs: collapse(line.runs) }));
}

/**
 * markdownToReact renders paragraphs, headings, lists, code and quotes as
 * block elements, each starting a line; text and raw tokens (a table, HTML)
 * stay inline and continue the open line.
 */
function blocks(tokens: marked.Token[], indent: number, out: Line[]) {
  let open: Run[][] | undefined;
  const inlineRows = (runs: Run[][]) => {
    if (open) open[open.length - 1].push(...runs[0]);
    else out.push({ indent, runs: runs[0] });
    for (const row of runs.slice(1)) out.push({ indent, runs: row });
    open = [out[out.length - 1].runs];
  };
  for (const token of tokens) {
    switch (token.type) {
      case "space":
        break;
      case "hr":
        open = undefined;
        break;
      case "list":
        open = undefined;
        for (const item of token.items) blocks(item.tokens, indent + 20, out);
        break;
      case "blockquote":
        open = undefined;
        blocks(token.tokens, indent, out);
        break;
      case "code":
        open = undefined;
        for (const text of token.text.split("\n"))
          out.push({
            indent,
            runs: [{ text, mono: true, open: true, close: true }],
          });
        break;
      case "paragraph":
      case "heading": {
        open = undefined;
        const rows: Run[][] = [[]];
        inline(token.tokens ?? [], {}, rows);
        for (const runs of rows) out.push({ indent, runs });
        break;
      }
      default: {
        const rows: Run[][] = [[]];
        if ("tokens" in token && token.tokens) inline(token.tokens, {}, rows);
        else rows[0].push({ text: unescape(token.raw ?? "") });
        inlineRows(rows);
      }
    }
  }
}

function inline(
  tokens: marked.Token[],
  style: Omit<Run, "text">,
  rows: Run[][],
) {
  const add = (run: Run) => rows[rows.length - 1].push({ ...style, ...run });
  for (const token of tokens) {
    switch (token.type) {
      case "br":
        rows.push([]);
        break;
      case "strong":
      case "em":
      case "del":
      case "link":
        inline(
          token.tokens ?? [],
          {
            ...style,
            ...(token.type === "strong" && { bold: true }),
            ...(token.type === "em" && { italic: true }),
            ...(token.type === "del" && { del: true }),
          },
          rows,
        );
        break;
      case "codespan": {
        const code = unescape(token.text);
        const found = ENDPOINT.exec(code);
        if (!found) {
          add({ text: code, open: true, close: true });
          break;
        }
        // renderCodespan: " " method " " path " " inside one code box.
        add({ text: " ", open: true });
        add({ text: found[1], method: found[1].toLowerCase() });
        add({ text: " " });
        add({ text: found[2] });
        add({ text: " ", close: true });
        break;
      }
      case "text":
        if ("tokens" in token && token.tokens?.length)
          inline(token.tokens, style, rows);
        else add({ text: unescape(token.text) });
        break;
      case "escape":
      case "html":
        add({ text: unescape(token.text) });
        break;
      default:
        add({ text: unescape(token.raw ?? "") });
    }
  }
}

/** HTML white-space: normal, except in code blocks. */
function collapse(runs: Run[]): Run[] {
  let space = true;
  const out = runs.map((run) => {
    if (run.mono) return run;
    let text = run.text.replace(/\s+/g, " ");
    if (space && text.startsWith(" ")) text = text.slice(1);
    if (text) space = text.endsWith(" ");
    return { ...run, text };
  });
  const last = out[out.length - 1];
  if (last && !last.mono) last.text = last.text.replace(/ $/, "");
  return out;
}

const width = (run: Run) =>
  run.mono
    ? run.text.length * 14 * 0.6
    : measureTextWithFont(`|${run.text}|`, "14px") -
      measureTextWithFont("||", "14px");

function renderRichComment(
  c: CommentGeometry,
  lines: Line[],
  styleAttr: string,
) {
  const boxes: string[] = [];
  const rows = lines.map((line, index) => {
    const baseline = c.y + index * 20;
    let x = c.x + line.indent;
    let start = x;
    let pending = 0;
    const spans = line.runs.map((run) => {
      if (run.open) {
        start = x;
        pending += 2;
        x += 2;
      }
      x += width(run);
      const attributes = [
        pending && `dx="${pending}"`,
        run.bold && 'font-weight="bold"',
        run.italic && 'font-style="italic"',
        run.del && 'text-decoration="line-through"',
        run.mono && 'font-family="monospace" style="white-space: pre"',
        run.method && `class="http-method-${run.method}"`,
      ].filter(Boolean);
      pending = 0;
      if (run.close) {
        x += 2;
        pending = 2;
        boxes.push(
          `<rect x="${start}" y="${baseline - 16}" width="${x - start}" height="22" rx="2" class="comment-text comment-code"/>`,
        );
      }
      return `<tspan${attributes.length ? " " + attributes.join(" ") : ""}>${esc(run.text)}</tspan>`;
    });
    return `<tspan x="${c.x + line.indent}" y="${baseline}">${spans.join("") || " "}</tspan>`;
  });
  return `${boxes.join("")}<text class="comment-text"${styleAttr}>${rows.join("")}</text>`;
}
