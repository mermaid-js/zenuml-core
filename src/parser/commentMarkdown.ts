import { marked } from "marked";

/**
 * The one marked configuration for comment markdown. The HTML renderer, the
 * SVG renderer and the layout measurer all lex through this, so a change here
 * applies to all three.
 */
export const COMMENT_MARKDOWN_OPTIONS = { gfm: true, breaks: true };

export function lexComment(text: string): marked.TokensList {
  return marked.lexer(text, COMMENT_MARKDOWN_OPTIONS);
}

/** A codespan the HTML view draws as a REST endpoint (unanchored). */
export const ENDPOINT_PATTERN =
  /(GET|HEAD|POST|PUT|DELETE|CONNECT|OPTIONS|TRACE|PATCH)\s+(.+)/i;

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

/** marked v4 HTML-escapes inline token text; both renderers escape again. */
export const unescapeHtml = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]);
