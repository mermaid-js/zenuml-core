import { getEmojiUnicode } from "@/emoji/resolveEmoji";
import type { ParticipantGeometry } from "../buildParticipantGeometry";
import { getIcon } from "../icons";
import { PARTICIPANT_EMOJI_WIDTH } from "../svgConstants";
import { esc } from "./svgUtils";
import { participantTextColor } from "@/utils/Color";

/**
 * Stroke inset for SVG border-box emulation.
 * CSS border-box keeps the border INSIDE the element's width/height.
 * SVG centered stroke extends half the stroke width OUTSIDE the rect.
 * Inset the rect by half the stroke width on each side so the outer
 * stroke edge aligns with the CSS border outer edge.
 */
const STROKE_WIDTH = 1;
const ICON_SIZE = 24;
const ICON_MARGIN_RIGHT = 4;
/** The label span's px-1 inline padding. */
const LABEL_PAD = 4;
const STEREOTYPE_VERTICAL_OFFSET = 8;
const STEREOTYPE_FONT_SIZE = 14;
const BOUNDARY_ICON_VERTICAL_TWEAK = 2.75;
const EMOJI_FONT_ATTRS = `font-family="'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji','Twemoji Mozilla',sans-serif"`;

interface ParticipantRowLayout {
  /** Left edge of the type icon; set only when the row reserves an icon slot. */
  iconX?: number;
  /** Left edge of the emoji glyph; set only when the participant has an emoji. */
  emojiX?: number;
  textX: number;
  textAnchor: "start" | "middle";
  /** Centre of the stereotype column; set when the row is laid out left to right. */
  columnCentre?: number;
}

/**
 * Horizontal layout of the participant label row, shared by the top and bottom
 * boxes, following the HTML view's flex boxes:
 *
 *   [icon 24 + 4] [column: stereotype above the row (emoji 18 + 4)(4 label 4)]
 *
 * The row is centred in its column, which is as wide as the wider of the row
 * and the stereotype, and icon plus column are centred on the participant.
 * Without an icon or an emoji the label is centred on the participant.
 */
function layoutParticipantRow(
  p: ParticipantGeometry,
  { withIcon }: { withIcon: boolean },
): ParticipantRowLayout {
  if (!withIcon && !p.emoji) return { textX: p.x, textAnchor: "middle" };
  const iconWidth = withIcon ? ICON_SIZE + ICON_MARGIN_RIGHT : 0;
  const emojiWidth = p.emoji ? PARTICIPANT_EMOJI_WIDTH : 0;
  const row = emojiWidth + (p.labelWidth ?? 0) + 2 * LABEL_PAD;
  const column = Math.max(row, p.stereotype ? (p.stereotypeWidth ?? 0) : 0);
  const left = p.x - (iconWidth + column) / 2;
  const columnX = left + iconWidth;
  const rowX = columnX + (column - row) / 2;
  return {
    ...(withIcon ? { iconX: left } : {}),
    ...(p.emoji ? { emojiX: rowX } : {}),
    textX: rowX + emojiWidth + LABEL_PAD,
    textAnchor: "start",
    columnCentre: columnX + column / 2,
  };
}

function renderEmojiText(x: number, y: number, emoji: string): string {
  return `<text x="${x}" y="${y}" dominant-baseline="central" ${EMOJI_FONT_ATTRS} font-size="14" class="participant-emoji">${esc(getEmojiUnicode(emoji))}</text>`;
}

// Aliased labels (e.g. "b:B") — use textLength to pin the text extent to the
// measured glyph width. HTML renders the label at natural glyph width with CSS
// padding around it (not between characters). Setting textLength = glyphWidth
// ensures SVG matches the HTML glyph rendering without artificial stretching.
function labelTextLengthAttr(p: ParticipantGeometry): string {
  const useTextLength = p.labelWidth != null && p.name.includes(":");
  return useTextLength
    ? ` textLength="${p.labelWidth}" lengthAdjust="spacing"`
    : "";
}

/** Inset the painted rectangle so its stroke matches CSS border-box. */
function participantBox(
  p: ParticipantGeometry,
  top: number,
  fillStyle = "",
  border = STROKE_WIDTH,
): string {
  const half = border / 2;
  const x = p.x - p.width / 2 + half;
  const y = top + half;
  return `<rect x="${x}" y="${y}" width="${p.width - border}" height="${p.height - border}" rx="${4 - half}" class="participant-box"${fillStyle}/>`;
}

function participantIcon(
  icon: NonNullable<ReturnType<typeof getIcon>>,
  x: number,
  y: number,
  color?: string,
): string {
  const [, , vbW, vbH] = (icon.viewBox || "0 0 24 24").split(" ").map(Number);
  const scale = ICON_SIZE / Math.max(vbW, vbH);
  const iconAttrs = icon.attributes ? ` ${icon.attributes}` : "";
  return `<g class="participant-icon" transform="translate(${x}, ${y}) scale(${scale})"${color ? ` style="color:${participantTextColor(normalizeHexColor(color))};"` : ""}${iconAttrs}>
    ${icon.content}
  </g>`;
}

/** `border` is the theme's border width; the stroke stays inside the box. */
export function renderParticipant(
  p: ParticipantGeometry,
  border = STROKE_WIDTH,
): string {
  if (p.isStarter) return renderStarterParticipant(p, border);

  // Icon positioning (if present)
  const icon = getIcon(p.type);
  let iconSvg = "";
  let emojiIconSvg = "";

  const textY = p.y + p.height / 2 - 0.25;
  const labelY = p.stereotype ? textY + STEREOTYPE_VERTICAL_OFFSET : textY;

  const { iconX, emojiX, textX, textAnchor, columnCentre } =
    layoutParticipantRow(p, {
      withIcon: !!icon,
    });
  if (icon && iconX != null) {
    const iconType = p.type?.toLowerCase();
    const iconY =
      p.y +
      (p.height - ICON_SIZE) / 2 +
      (iconType === "boundary" ? BOUNDARY_ICON_VERTICAL_TWEAK : 0);
    iconSvg = participantIcon(icon, iconX, iconY, p.color);
  }
  if (p.emoji && emojiX != null) {
    emojiIconSvg = renderEmojiText(emojiX, labelY, p.emoji);
  }

  // An authored fill uses the same explicit black/white contrast as the HTML renderer.
  let stereotypeSvg = "";
  if (p.stereotype) {
    // The stereotype is centred over its column, or the participant.
    const stereoX = columnCentre ?? p.x;
    const stereoAnchor = "middle";
    const stereoY = textY - STEREOTYPE_VERTICAL_OFFSET;
    // The label colour comes from the palette unless the author set a fill.
    const { textStyle: stereoTextStyle } = colorAttrs(p.color);
    stereotypeSvg = `<text x="${stereoX}" y="${stereoY}" text-anchor="${stereoAnchor}" dominant-baseline="central" class="stereotype-label" font-size="${STEREOTYPE_FONT_SIZE}"${stereoTextStyle}>${esc("«" + p.stereotype + "»")}</text>`;
  }

  const textLengthAttr = labelTextLengthAttr(p);

  const { fillStyle, textStyle } = colorAttrs(p.color);

  return `<g class="participant" data-participant="${esc(p.name)}">
  ${participantBox(p, p.y, fillStyle, border)}
  ${iconSvg}
  ${emojiIconSvg}
  ${stereotypeSvg}
  <text x="${textX}" y="${labelY}" text-anchor="${textAnchor}" dominant-baseline="central" class="participant-label"${textLengthAttr}${textStyle}>${esc(p.label)}</text>
</g>`;
}

function renderStarterParticipant(
  p: ParticipantGeometry,
  border: number,
): string {
  const icon = getIcon("actor");
  if (!icon) {
    return "";
  }

  // HTML renderer places icon 2px left of box center due to CSS box-model padding.
  const iconX = p.x - ICON_SIZE / 2 - 2;
  const iconY = p.y + (p.height - ICON_SIZE) / 2;
  return `<g class="participant participant-starter" data-participant="${esc(p.name)}">
  ${participantBox(p, p.y, "", border)}
  ${participantIcon(icon, iconX, iconY)}
</g>`;
}

/**
 * Normalize a color string to a # prefixed hex value.
 * Parser may provide "FFEBE6" or "#FFEBE6".
 */
function normalizeHexColor(color: string): string {
  const c = color.startsWith("#") ? color : `#${color}`;
  return c;
}

/**
 * Build fill and text-color style attributes for a participant with a background color.
 */
function colorAttrs(color: string | undefined): {
  fillStyle: string;
  textStyle: string;
} {
  if (!color) {
    return { fillStyle: "", textStyle: "" };
  }
  const hex = normalizeHexColor(color);
  return {
    fillStyle: ` style="fill:${hex};"`,
    textStyle: ` style="fill:${participantTextColor(hex)};"`,
  };
}
