/**
 * renderToSvg — Renders ZenUML DSL to native SVG content.
 *
 * Pipeline: parse → layout → geometry IR → SVG primitives → compose
 */
import { RootContext } from "@/parser";
import { DIAGRAM_HEADER_HEIGHT, FRAME_TAB_CUT } from "@/positioning/Constants";
import { Coordinates } from "@/positioning/Coordinates";
import {
  measureTextWithFont,
  WidthProviderOnCanvas,
} from "@/positioning/WidthProviderFunc";
import { buildGeometry } from "./buildGeometry";
import { renderParticipant } from "./components/participant";
import { renderLifeline } from "./components/lifeline";
import { renderMessage, renderSelfCall } from "./components/message";
import { renderOccurrence } from "./components/occurrence";
import { renderFrameTab } from "./components/frameTab";
import { renderFragment } from "./components/fragment";
import { renderCreation } from "./components/creation";
import { renderReturn } from "./components/return";
import { renderDivider } from "./components/divider";
import { renderComment } from "./components/comment";
import { renderGroup } from "./components/group";
import { esc } from "./components/svgUtils";
import { messageNumberWidth } from "./components/numbering";
import { resolveEmojiInText } from "@/emoji/resolveEmoji";
import type { DiagramGeometry } from "./buildGeometry";
import type { LayoutOptions } from "./walkStatements";
import {
  buildThemeStyles,
  collapseIconStyles,
  resolvePalette,
  richCommentStyles,
  themeBorderWidth,
  themeDividerPadding,
  themeShapeStyles,
} from "./themes";
import type { SvgPalette, SvgTheme } from "./themes";
import { normaliseBackingColor, safeSvgPalette } from "@/surface";
import type { RenderSurface } from "@/surface";
import type { DiagramPalette } from "@/surface";

export interface RenderOptions {
  /** Theme name; see src/svg/themes.ts. Unknown names fall back to theme-default. */
  theme?: SvgTheme;
  /** Semantic document colours; supplied slots override the selected theme. */
  palette?: DiagramPalette;
  /** Optional opaque colour painted underneath the outer canvas once. */
  backingColor?: string;
  /** Show sequence references and their badges; defaults to true. */
  enableNumbering?: boolean;
  /**
   * Draw no title band when the diagram has no title: the content starts
   * right under the frame's top border. Off by default, which keeps the band.
   */
  omitEmptyTitleBand?: boolean;
  /**
   * @internal The editable SVG view's layout: the HTML view's first-gap
   * clearance and the collapsed fragments and calls. Off by default.
   */
  layout?: LayoutOptions;
  /**
   * @internal The editable SVG view: draw the frame background as its own
   * `rect.frame-background` under a border ring, so a host can blank it
   * as it blanks the HTML view's `.bg-skin-frame`. Off by default.
   */
  separableFrameBackground?: boolean;
}

export interface RenderResult {
  svg: string;
  /** Raw outer-canvas paint, excluding the optional export backing. */
  surface: RenderSurface;
  /** Inner SVG content (defs + g) for embedding into an existing SVG container */
  innerSvg: string;
  width: number;
  height: number;
  viewBox: string;
  /** @internal The geometry IR behind this SVG (undefined for empty input) */
  geometry?: DiagramGeometry;
}

// Legacy viewport sizing allowance: content starts at DIAGRAM_HEADER_HEIGHT + 1,
// while the geometry already includes its own bottom space. Keep this allowance
// separate from the shared, painted header height.
const FRAME_VIEWPORT_HEADER_ALLOWANCE = 28;
const FRAME_BORDER_RADIUS = 4;

export function renderToSvg(
  code: string,
  options?: RenderOptions,
): RenderResult {
  const safeOptions = options
    ? { ...options, palette: safeSvgPalette(options.palette) }
    : undefined;
  const surface = {
    backgroundColor: safeOptions?.palette?.canvasBg ?? "transparent",
  };
  // 1. Parse
  const rootContext = RootContext(code);
  if (!rootContext) {
    return {
      svg: "<svg></svg>",
      surface,
      innerSvg: "",
      width: 0,
      height: 0,
      viewBox: "0 0 0 0",
      geometry: undefined,
    };
  }

  // 2. Layout (uses canvas provider — no DOM)
  const coordinates = new Coordinates(rootContext, WidthProviderOnCanvas);

  // 3. Extract title (resolve emoji shortcodes)
  const titleContext = rootContext.title?.();
  const rawTitle =
    typeof titleContext?.content === "function"
      ? titleContext.content()
      : undefined;
  const title = rawTitle ? resolveEmojiInText(rawTitle) : undefined;

  // 4. Build geometry IR
  const geometry = buildGeometry({
    rootContext,
    coordinates,
    title,
    enableNumbering: options?.enableNumbering,
    blank: !code.trim(),
    layout: options?.layout,
  });

  // 5. Render to SVG
  return { ...composeSvg(geometry, safeOptions, surface), geometry };
}

function composeSvg(
  g: DiagramGeometry,
  options: RenderOptions | undefined,
  surface: RenderSurface,
): RenderResult {
  const padding = 10;
  const headerH = FRAME_VIEWPORT_HEADER_ALLOWANCE;
  // Content left offset = 1 (frame border) + 10 (seq-diagram px-2.5 padding) + frameBorderLeft
  // This matches the HTML layout: .frame(1px border) > .sequence-diagram(px-2.5) > div(paddingLeft:frameBorderLeft) > content
  let contentLeftMargin = 1 + padding + g.frameBorderLeft;
  // Deep sequence references can be wider than their source participant's
  // left margin. Keep their full badge inside the exported frame.
  const badge = (right: number, number?: string) =>
    number ? right - messageNumberWidth(number) : 0;
  const numberLeft = [
    ...[...g.messages, ...g.creations.map((c) => c.message)].map((m) =>
      badge(Math.min(m.fromX, m.toX) + 1 - 4, m.number),
    ),
    ...g.selfCalls.map((call) => badge(call.x - 3, call.number)),
    ...g.returns.map((r) =>
      r.isSelf ? 0 : badge(Math.min(r.fromX, r.toX) - 4, r.number),
    ),
  ].reduce((min, x) => Math.min(min, x), 0);
  contentLeftMargin += Math.max(0, padding - contentLeftMargin - numberLeft);
  const titleTabWidth = g.title
    ? measureTextWithFont(g.title.replace(/\s+/g, " "), "14px") +
      8 +
      FRAME_TAB_CUT
    : 0;
  const viewWidth = Math.max(
    g.width + contentLeftMargin + padding + g.frameBorderRight + 1,
    Math.ceil(titleTabWidth) + 2,
  );
  const band = !(options?.omitEmptyTitleBand && !g.title);
  const contentTop = 1 + (band ? DIAGRAM_HEADER_HEIGHT : 0);
  // Subtract the inner edge to match the HTML border-box height.
  const viewHeight =
    g.height + padding * 2 + headerH - 1 - (band ? 0 : DIAGRAM_HEADER_HEIGHT);

  // Paint order: groups and lifelines at the back; created participants
  // after occurrences so their box covers the bar; fragments, dividers and
  // comments on top.
  const created = new Set(g.creations.map((c) => c.participant.name));
  const border = themeBorderWidth(options?.theme);
  const participant = (p: (typeof g.participants)[number]) =>
    renderParticipant(p, border);
  const parts = [
    ...g.groups.map(renderGroup),
    ...g.lifelines.map(renderLifeline),
    ...g.participants.filter((p) => !created.has(p.name)).map(participant),
    ...g.occurrences.map((o) => renderOccurrence(o, border)),
    ...g.participants.filter((p) => created.has(p.name)).map(participant),
    ...g.messages.map(renderMessage),
    ...g.selfCalls.map(renderSelfCall),
    ...g.creations.map(renderCreation),
    ...g.returns.map(renderReturn),
    ...g.fragments.map(renderFragment),
    ...g.dividers.map((d) =>
      renderDivider(d, themeDividerPadding(options?.theme)),
    ),
    ...g.comments.map(renderComment),
  ];

  // Frame: border as two nested rects (matches CSS border-box rendering)
  const r = FRAME_BORDER_RADIUS;
  const frameSvg = options?.separableFrameBackground
    ? [
        `<rect class="frame-background" x="1" y="1" width="${viewWidth - 2}" height="${viewHeight - 2}" rx="${r - 1}" fill="#fff"/>`,
        `<path class="frame-border-outer" fill-rule="evenodd" d="${roundedRect(0, 0, viewWidth, viewHeight, r)} ${roundedRect(1, 1, viewWidth - 2, viewHeight - 2, r - 1)}" fill="#666"/>`,
      ].join("\n")
    : [
        `<rect class="frame-border-outer" x="0" y="0" width="${viewWidth}" height="${viewHeight}" rx="${r}" fill="#666"/>`,
        `<rect class="frame-border-inner" x="1" y="1" width="${viewWidth - 2}" height="${viewHeight - 2}" rx="${Math.max(0, r - 1)}" fill="#fff"/>`,
      ].join("\n");
  const titleSvg = g.title
    ? renderFrameTab(
        1,
        1,
        titleTabWidth,
        DIAGRAM_HEADER_HEIGHT,
        "frame-header-bg",
        "frame-header-line",
        Math.max(0, r - 1),
      ) +
      `<text x="5" y="${(contentTop - 0.5) / 2}" dominant-baseline="central" class="frame-title">${esc(g.title)}</text>`
    : "";

  const viewBox = `0 0 ${viewWidth} ${viewHeight}`;

  const body = parts.join("\n");
  const rich = /class="(?:comment-text comment-code|http-method-)/.test(body)
    ? richCommentStyles(options?.theme)
    : "";
  const palette = resolveSvgPalette(options);
  const collapse = body.includes('class="collapse-icon')
    ? collapseIconStyles(palette)
    : "";
  const separable = options?.separableFrameBackground
    ? `\n  .frame-background { fill: ${palette.frameBg}; }${palette.titleBg ? "" : "\n  .frame-header-bg { fill: none; }"}`
    : "";
  const shapes = themeShapeStyles(options?.theme);
  const defs = `<defs>\n  <style>${buildThemeStyles(palette)}${shapes}${rich}${collapse}${separable}</style>\n</defs>`;
  const frame = titleSvg ? `${frameSvg}\n${titleSvg}` : frameSvg;
  const content = `<g transform="translate(${contentLeftMargin}, ${contentTop})">\n${body}\n</g>`;
  const backing =
    options?.backingColor !== undefined
      ? `<rect class="export-backing" x="0" y="0" width="${viewWidth}" height="${viewHeight}" style="fill: ${normaliseBackingColor(options.backingColor)} !important"/>`
      : "";
  const background =
    surface.backgroundColor !== "transparent"
      ? `<rect class="canvas-background" x="0" y="0" width="${viewWidth}" height="${viewHeight}" fill="${surface.backgroundColor}"/>`
      : "";
  const innerSvg = `${defs}\n${backing}\n${background}\n${frame}\n${content}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${viewWidth}" height="${viewHeight}" viewBox="${viewBox}">\n${innerSvg}\n</svg>`;

  return {
    svg,
    innerSvg,
    width: viewWidth,
    height: viewHeight,
    viewBox,
    surface,
  };
}

/** A closed rounded-rectangle subpath, as `<rect rx>` draws it. */
function roundedRect(x: number, y: number, w: number, h: number, r: number) {
  const arc = (dx: number, dy: number) => `a${r},${r} 0 0 1 ${dx},${dy}`;
  return `M${x + r},${y}h${w - 2 * r}${arc(r, r)}v${h - 2 * r}${arc(-r, r)}h${-(w - 2 * r)}${arc(-r, -r)}v${-(h - 2 * r)}${arc(r, -r)}z`;
}

function resolveSvgPalette(options?: RenderOptions): SvgPalette {
  const theme = resolvePalette(options?.theme);
  const palette = options?.palette;
  if (!palette) return theme;
  return {
    ...theme,
    ...palette,
    ...(palette.fragmentHeaderBg ? { fragmentHeaderOpacity: "1" } : {}),
    ...(palette.numberBg ? { numberBgOpacity: "1" } : {}),
  };
}
