/**
 * SVG theme palettes.
 *
 * The DOM renderer themes itself with CSS custom properties defined per theme
 * class in src/assets/tailwind.css. The SVG renderer emits a self-contained
 * <style> block instead, so it needs the same colours as plain literals. This
 * module holds one palette per supported theme and builds that style block.
 *
 * Both backends consume the same theme tokens and fallback chains.
 */

/** Theme names renderToSvg accepts. */
export type SvgTheme =
  | "theme-default"
  | "theme-mermaid"
  | "theme-clean-light"
  | "theme-dark"
  | "theme-clean-dark"
  | "theme-darcula"
  | "theme-neon"
  | "theme-blue"
  | "theme-black-white"
  | "theme-star-uml"
  | "blue-river"
  | "theme-blue-river"
  | "theme-ws-blue"
  | "theme-ws-black-white"
  | "theme-ws-star-uml";

export interface SvgPalette {
  /** Outer frame rule and the header separator line. */
  frameBorder: string;
  /** Frame interior, header strip and group-title backdrop. */
  frameBg: string;
  /** Diagram title text. */
  titleText: string;
  titleBg?: string;
  participantBg: string;
  /** Participant box outline and icon stroke. */
  participantBorder: string;
  /** Lifeline (the DOM draws it from --color-border-base). */
  lifeline: string;
  /** Participant label, icon colour and group title text. */
  participantText: string;
  /** Message line, arrow head and return line. */
  messageArrow: string;
  /** Message label and return label/icon. */
  messageText: string;
  occurrenceBg: string;
  occurrenceBorder: string;
  fragmentBorder: string;
  fragmentHeaderBg: string;
  fragmentHeaderRule?: string;
  /** `.fragment-header` fill-opacity — 0.498 when the CSS colour carries alpha. */
  fragmentHeaderOpacity: string;
  /** Fragment label inside the header band. */
  fragmentHeaderText: string;
  /** Fragment condition, guard keyword row and section label. */
  fragmentText: string;
  /** Opacity of the condition text and the catch/finally sections. */
  guardOpacity: string;
  fragmentSeparator: string;
  commentText: string;
  commentOpacity: string;
  /** Dashed outline around a participant group. */
  groupOutline: string;
  /** Divider rule lines and the note box border. */
  dividerLine: string;
  dividerBg: string;
  dividerText: string;
  /** Sequence-number badge text; the badge fill is the same colour at `numberBgOpacity`. */
  numberText: string;
  /** A fragment's number sits in the header band. */
  fragmentNumberText: string;
  numberBg: string;
  numberBgOpacity: string;
  /** Guard keyword (`if`, `else`, `while`) in fragment sections. */
  guardText: string;
  fontFamily: string;
}

import {
  DIAGRAM_FONT_STACK,
  IBM_PLEX_SANS_FONT_FACE_CSS,
} from "./fonts/ibmPlexSans";

import { skin, resolveRole } from "@/assets/themeRoles.js";
import { variablesFor } from "@/assets/themeTokens.js";

function paletteFor(theme: string): SvgPalette {
  const vars = variablesFor(theme);
  const palette = Object.fromEntries(
    Object.entries(skin).map(([role, [, , chain]]) => [
      role,
      resolveRole(chain, vars),
    ]),
  ) as SvgPalette;

  palette.titleBg = vars["--color-bg-title"];
  palette.fragmentHeaderRule = vars["--color-border-fragment-header-rule"];
  // Standalone SVG applies fill and opacity separately.
  const header = palette.fragmentHeaderBg;
  palette.fragmentHeaderOpacity =
    header.length === 9
      ? String(Number((parseInt(header.slice(7), 16) / 255).toFixed(3)))
      : "1";
  palette.fragmentHeaderBg = header.length === 9 ? header.slice(0, 7) : header;
  const badge = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(palette.numberBg);
  palette.numberBgOpacity = badge
    ? badge[4]
    : palette.numberBg === "transparent"
      ? "0"
      : "1";
  if (badge) {
    palette.numberBg =
      "#" +
      badge
        .slice(1, 4)
        .map((n) => Number(n).toString(16).padStart(2, "0"))
        .join("");
  } else if (palette.numberBg === "transparent") {
    palette.numberBg = palette.numberText;
  }
  palette.fontFamily =
    theme === "theme-neon"
      ? `"MS Sans Serif", ${DIAGRAM_FONT_STACK}`
      : DIAGRAM_FONT_STACK;
  return palette;
}

const DEFAULT_PALETTE = paletteFor("theme-default");
// ADR 0004: clean-dark and darcula are aliases of the same dark theme.
const DARK_PALETTE = paletteFor("theme-dark");

/**
 * The legacy SCSS themes (src/components/Cosmetic-*.scss,
 * theme-blue-river.scss) restyle the unthemed base. Many of their rules
 * target DOM the HTML view no longer has (the lifeline, arrows and divider
 * rails), so each palette holds what the HTML view paints, not every SCSS
 * variable.
 */
const BASE_PALETTE = paletteFor("unthemed");
const legacy = (overrides: Partial<SvgPalette>): SvgPalette => ({
  ...BASE_PALETTE,
  ...overrides,
});

/**
 * Web Sequence's bundled templates (web/src/domain/templates.ts) are user CSS
 * over theme-default: 2px borders, underlined names and their own colours.
 */
const webSequence = (overrides: Partial<SvgPalette>): SvgPalette => ({
  ...DEFAULT_PALETTE,
  ...overrides,
});
const WS_BORDER = 2;
const WS_SHAPES = `
  .participant-box, .occurrence { stroke-width: 2px; }
  .participant-label { text-decoration: underline; }`;

export const THEME_PALETTES: Record<SvgTheme, SvgPalette> = {
  "theme-default": DEFAULT_PALETTE,
  "theme-mermaid": paletteFor("theme-mermaid"),
  "theme-clean-light": paletteFor("theme-clean-light"),
  "theme-dark": DARK_PALETTE,
  "theme-clean-dark": DARK_PALETTE,
  "theme-darcula": DARK_PALETTE,
  "theme-neon": paletteFor("theme-neon"),
  "theme-blue": legacy({
    participantBg: "rgba(146, 192, 240, 0.3)",
    participantBorder: "#032c72",
    messageText: "#032c72",
    occurrenceBg: "#fff",
    occurrenceBorder: "#032c72",
    fragmentBorder: "rgba(4, 46, 110, 0.3)",
    fragmentHeaderBg: "#042e6e",
    fragmentHeaderOpacity: "0.1",
    fragmentHeaderText: "#032c72",
  }),
  "theme-black-white": legacy({
    occurrenceBg: "#f5f5f5",
    fragmentBorder: "rgba(0, 0, 0, 0.3)",
    fragmentHeaderBg: "#000",
    fragmentHeaderOpacity: "0.07",
  }),
  "theme-star-uml": legacy({
    participantBg: "#fffec8",
    participantBorder: "#b94065",
    occurrenceBg: "#fffec8",
    occurrenceBorder: "#b94065",
  }),
  "blue-river": legacy({
    participantBg: "#2097f7",
    participantText: "#fff",
    occurrenceBg: "#e5fde8",
    occurrenceBorder: "#65bf73",
    fragmentBorder: "#2097f7",
  }),
  // The HTML view's SCSS selects `.blue-river`; this name draws the base.
  "theme-blue-river": BASE_PALETTE,
  // Web Sequence's bundled templates: user CSS over theme-default.
  "theme-ws-blue": webSequence({
    participantBg: "rgba(146, 192, 240, 0.3)",
    participantBorder: "#032c72",
    participantText: "#032c72",
    lifeline: "#032c72",
    messageArrow: "#032c72",
    messageText: "#032c72",
    occurrenceBg: "#fff",
    occurrenceBorder: "#032c72",
    fragmentBorder: "rgba(4, 46, 110, 0.3)",
    // The theme-default band (#dedede at 0.498) under the label's tint
    // (#042e6e at 0.1), as one fill.
    fragmentHeaderBg: "#b6beca",
    fragmentHeaderOpacity: "0.548",
    fragmentHeaderText: "#032c72",
    dividerText: "#e28553",
  }),
  "theme-ws-black-white": webSequence({
    participantBorder: "#000",
    participantText: "#000",
    lifeline: "rgba(0, 0, 0, 0.4)",
    messageArrow: "#000",
    messageText: "#000",
    occurrenceBg: "#f5f5f5",
    occurrenceBorder: "#000",
    fragmentBorder: "rgba(0, 0, 0, 0.3)",
    // The theme-default band under the label's #000 at 0.07, as one fill.
    fragmentHeaderBg: "#c1c1c1",
    fragmentHeaderOpacity: "0.533",
    fragmentHeaderText: "#000",
    fragmentText: "#000",
  }),
  "theme-ws-star-uml": webSequence({
    participantBg: "#fffec8",
    participantBorder: "#b94065",
    participantText: "#000",
    lifeline: "#b94065",
    messageArrow: "#b94065",
    messageText: "#000",
    occurrenceBg: "#fff",
    occurrenceBorder: "#b94065",
    fragmentHeaderText: "#000",
    fragmentText: "#000",
  }),
};

/** Legacy theme rules beyond colour: corners and hard shadows. */
const THEME_SHAPES: Partial<Record<SvgTheme, string>> = {
  "theme-black-white": `
  .participant-box, .divider-bg { filter: drop-shadow(2px 2px 0 #000); }`,
  "blue-river": `
  .participant-box { rx: 8.5px; filter: drop-shadow(4px 4px 0 #83c4f8); }
  .occurrence { filter: drop-shadow(4px 4px 0 #93c69b); }`,
  "theme-ws-blue": `${WS_SHAPES}
  .divider-bg { stroke: #e28553; rx: 4px; }`,
  "theme-ws-black-white": `${WS_SHAPES}
  .participant-box { filter: drop-shadow(2px 2px 0 #000); }
  .fragment-border { rx: 0; }
  .divider-bg { stroke: #000; rx: 0; filter: drop-shadow(2px 2px 0 #000); }`,
  "theme-ws-star-uml": WS_SHAPES,
};

/** Border width of participant boxes and occurrences; 1 unless a theme says. */
export const themeBorderWidth = (theme?: string): number =>
  theme?.startsWith("theme-ws-") && theme in THEME_PALETTES ? WS_BORDER : 1;

/** Divider name padding, [top, left/right]; Blue and Black & White set 2px 6px. */
export const themeDividerPadding = (theme?: string): [number, number] =>
  theme === "theme-ws-blue" || theme === "theme-ws-black-white"
    ? [2, 6]
    : [0, 8];

/** A theme's rules beyond its palette; empty for every token theme. */
export const themeShapeStyles = (theme?: string): string =>
  THEME_SHAPES[theme as SvgTheme] ?? "";

/**
 * Palette for a theme name. An unknown or omitted name resolves to
 * theme-default, so a stale or misspelled `--theme` on the CLI still renders.
 */
export function resolvePalette(theme?: string): SvgPalette {
  if (theme && theme in THEME_PALETTES) {
    return THEME_PALETTES[theme as SvgTheme];
  }
  return DEFAULT_PALETTE;
}

/**
 * The `<style>` body embedded in every rendered SVG.
 *
 * Every colour comes from the palette. The DOM renderer never themed the group
 * outline, divider, sequence numbers or guard keyword before these became
 * slots, so every palette carries the theme-default literals for them until a
 * theme sets the slot.
 */
/** The expand icons of a collapsed fragment or call; only drawn then. */
export const collapseIconStyles = (p: SvgPalette) => `
  .collapse-icon { fill: none; stroke: ${p.fragmentHeaderText}; stroke-width: 1; stroke-linecap: round; stroke-linejoin: round; }
  .fragment-collapse-icon { stroke: ${p.fragmentText}; }
  .occurrence-icon { stroke: ${p.messageText}; stroke-linejoin: miter; }`;

export function buildThemeStyles(p: SvgPalette): string {
  return `
  ${IBM_PLEX_SANS_FONT_FACE_CSS}
  .frame-border-outer { fill: ${p.frameBorder}; }
  .frame-border-inner { fill: ${p.frameBg}; }
  .frame-header-bg { fill: ${p.titleBg ?? p.frameBg}; }
  .frame-header-line { fill: none; stroke: ${p.frameBorder}; stroke-width: 1; }
  .frame-title { font-family: ${p.fontFamily}; font-size: 14px; font-weight: 400; fill: ${p.titleText}; }
  .participant-box { fill: ${p.participantBg}; stroke: ${p.participantBorder}; stroke-width: 1; }
  .participant-label { font-family: ${p.fontFamily}; font-size: 14px; fill: ${p.participantText}; }
  .stereotype-label { font-family: ${p.fontFamily}; fill: ${p.participantText}; }
  .participant-icon { color: ${p.participantText}; }
  .lifeline { stroke: ${p.lifeline}; stroke-width: 1; }
  .message-line { stroke: ${p.messageArrow}; stroke-width: 1; shape-rendering: crispEdges; }
  .message-label { font-family: ${p.fontFamily}; font-size: 15px; fill: ${p.messageText}; }
  .arrow-head { fill: ${p.messageArrow}; stroke: ${p.messageArrow}; stroke-width: 1; }
  .arrow-open { fill: none; }
  .self-call-line { stroke: ${p.messageArrow}; stroke-width: 1; fill: none; }
  .occurrence { fill: ${p.occurrenceBg}; stroke: ${p.occurrenceBorder}; stroke-width: 1; shape-rendering: crispEdges; }
  .fragment-border { fill: none; stroke: ${p.fragmentBorder}; stroke-width: 1; }
  .fragment-header { fill: ${p.fragmentHeaderBg}; fill-opacity: ${p.fragmentHeaderOpacity}; stroke: none; }
  .fragment-header-rule { fill: none; stroke: ${p.fragmentHeaderRule ?? p.fragmentSeparator}; stroke-width: 1; }
  .fragment-number-bg { fill: ${p.numberBg}; fill-opacity: ${p.numberBgOpacity}; stroke: none; }
  .message-number-bg { fill: ${p.numberBg}; fill-opacity: ${p.numberBgOpacity}; stroke: none; }
  .fragment-label { font-family: ${p.fontFamily}; font-size: 14px; font-weight: 400; font-variant-caps: all-small-caps; fill: ${p.fragmentHeaderText}; }
  .fragment-condition { font-family: ${p.fontFamily}; font-size: 14px; fill: ${p.fragmentText}; opacity: ${p.guardOpacity}; }
  .fragment-section-dim { opacity: ${p.guardOpacity}; }
  .fragment-section-bg { fill: ${p.frameBg}; }
  .fragment-icon { color: ${p.fragmentHeaderText}; }
  .fragment-separator { stroke: ${p.fragmentSeparator}; stroke-width: 1; shape-rendering: crispEdges; }
  .fragment-section-keyword { font-variant-caps: all-small-caps; }
  .fragment-section-label { font-family: ${p.fontFamily}; font-size: 14px; fill: ${p.fragmentText}; }
  .return-line { stroke: ${p.messageArrow}; stroke-width: 1; stroke-dasharray: 6,4; shape-rendering: crispEdges; }
  .return-arrow { stroke: ${p.messageArrow}; stroke-width: 1; fill: none; }
  .return-label { font-family: ${p.fontFamily}; font-size: 15px; fill: ${p.messageText}; }
  .return-icon { fill: ${p.messageText}; }
  .divider-line { stroke: ${p.dividerLine}; stroke-width: 1; }
  .divider-bg { fill: ${p.dividerBg}; stroke: ${p.dividerLine}; stroke-width: 1; }
  .divider-label { font-family: ${p.fontFamily}; font-size: 14px; fill: ${p.dividerText}; }
  .comment-text { font-family: ${p.fontFamily}; font-size: 14px; fill: ${p.commentText}; opacity: ${p.commentOpacity}; }
  .guard-keyword { font-family: ${p.fontFamily}; font-size: 12px; font-weight: 400; font-variant-caps: all-small-caps; fill: ${p.guardText}; }
  .seq-number { font-family: ${p.fontFamily}; font-size: 12px; font-weight: 400; fill: ${p.numberText}; }
  .fragment-number { fill: ${p.fragmentNumberText}; }
  .group-outline { fill: none; stroke: ${p.groupOutline}; }
  .group-title-bg { fill: ${p.frameBg}; stroke: none; }
  .group-title-text { font-family: ${p.fontFamily}; font-size: 13px; font-weight: 400; fill: ${p.participantText}; }
`;
}

/**
 * Rules for rich-comment code spans, added only to SVGs that draw one so
 * every other SVG keeps its style block. Fallbacks match tailwind.config.js.
 */
export function richCommentStyles(theme?: string): string {
  const vars: Record<string, string> = variablesFor(
    theme && theme in THEME_PALETTES ? theme : "theme-default",
  );
  const color = (name: string, fallback: string) =>
    vars[`--color-${name}`] ?? fallback;
  return `
  .comment-code { fill: ${color("bg-comment-code", "#f9f2f4")}; }
  .http-method-post { fill: ${color("text-http-post", "#0d4b3b")}; }
  .http-method-get { fill: ${color("text-http-get", "#2f3d89")}; }
  .http-method-delete { fill: ${color("text-http-delete", "#7e1e23")}; }
`;
}
