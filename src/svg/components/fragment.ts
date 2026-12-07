import { parseRawSvg } from "../icons";
import altIcon from "@/components/Icon/icons/alt-fragment.svg?raw";
import criticalIcon from "@/components/Icon/icons/critical-fragment.svg?raw";
import loopIcon from "@/components/Icon/icons/loop-fragment.svg?raw";
import optIcon from "@/components/Icon/icons/opt-fragment.svg?raw";
import parIcon from "@/components/Icon/icons/par-fragment.svg?raw";
import refIcon from "@/components/Icon/icons/ref-fragment.svg?raw";
import sectionIcon from "@/components/Icon/icons/section-fragment.svg?raw";
import tcfIcon from "@/components/Icon/icons/try-catch-fragment.svg?raw";
import type { FragmentGeometry } from "../buildStatementGeometry";
import { esc } from "./svgUtils";
import { resolveEmojiInText } from "@/emoji/resolveEmoji";
import {
  fragmentHeaderLabel,
  fragmentHeaderWidth,
} from "@/positioning/FragmentHeaderWidth";
import { measureTextWithFont } from "@/positioning/WidthProviderFunc";
import { FRAGMENT_HEADER_HEIGHT as HEADER_HEIGHT } from "../walkStatements";
import { fragmentGuardKeyword } from "@/positioning/FragmentGuardWidth";

// The header band the layout reserves (.fragment .leading-4).
// Vertical lift that centres a 14px all-small-caps title on the header's
// icon and number (mirrors `-translate-y-[1.5px]` on the HTML title).
const SMALL_CAPS_OPTICAL_LIFT = 1.5;
// The HTML badge centres a 12px line box in the header; with IBM Plex Sans a
// "central" SVG baseline lands 0.5px lower than that, so lift the digits.
const NUMBER_OPTICAL_LIFT = 0.5;
const TEXT_PAD_X = 4;
const NUMBER_PAD_X = 4;

/**
 * Stroke inset for SVG border-box emulation.
 * CSS border-box keeps the border INSIDE the element's width/height.
 * SVG centered stroke extends half the stroke width OUTSIDE the rect.
 * Inset the rect by half the stroke width on each side so the outer
 * stroke edge aligns with the CSS border outer edge.
 */
const STROKE_WIDTH = 1;
const HALF_STROKE = STROKE_WIDTH / 2; // 0.5px inset

export function renderFragment(f: FragmentGeometry): string {
  if (f.kind === "ref") return renderRef(f);
  const parts: string[] = [];
  const kindLabel = f.headerLabel ?? fragmentHeaderLabel(f.kind);
  const width = Math.max(f.width, fragmentHeaderWidth(kindLabel, f.number));

  // Fragment border rect — inset by half stroke width so outer stroke
  // edge matches CSS border-box model (border inside the bounding box)
  parts.push(
    `<rect x="${f.x + HALF_STROKE}" y="${f.y + HALF_STROKE}" width="${width - STROKE_WIDTH}" height="${f.height - STROKE_WIDTH}" rx="${4 - HALF_STROKE}" class="fragment-border"/>`,
  );

  // Full-width header bar (matches HTML's bg-skin-fragment-header)
  // 1px inside the border on all sides, offset by any comment height
  const headerX = f.x + 1;
  const headerY = f.headerY;
  const headerW = width - 2;
  parts.push(
    `<rect x="${headerX}" y="${headerY}" width="${headerW}" height="${HEADER_HEIGHT}" class="fragment-header"${f.kind === "opt" ? "" : ' style="clip-path: inset(0 round 4px 4px 0 0)"'}/>`,
  );

  // Kind-specific icon inside the header bar
  // Each fragment type uses its own icon matching the HTML/React renderer
  // Browser layout rounds inline widths up to its 1/64px layout unit.
  const numberWidth = f.number
    ? Math.ceil(measureTextWithFont(f.number, "12px") * 64) / 64
    : 0;
  const numberInset = f.number ? numberWidth + 14 : 0;
  const titleY = headerY + HEADER_HEIGHT / 2 - 0.5;
  if (f.number) {
    const numberBoxX = headerX + 4;
    const numberX = numberBoxX + NUMBER_PAD_X;
    parts.push(
      `<rect x="${numberBoxX}" y="${headerY + (HEADER_HEIGHT - 1 - 16) / 2}" width="${numberWidth + NUMBER_PAD_X * 2}" height="16" rx="2" class="fragment-number-bg"/>`,
      `<text x="${numberX}" y="${titleY - NUMBER_OPTICAL_LIFT}" dominant-baseline="central" class="seq-number fragment-number">${esc(f.number)}</text>`,
    );
  }
  const iconX = headerX + 4 + numberInset;
  const iconY = headerY;
  parts.push(getFragmentIcon(f.kind, iconX, iconY));

  const labelX = headerX + 26 + numberInset; // after the diamond icon
  // Small caps only fill the lower part of the em box, so a "central" baseline
  // leaves their ink ~1.5px below the icon and number centres (same nudge as
  // the HTML CollapseButton title).
  const labelY = titleY - SMALL_CAPS_OPTICAL_LIFT;
  parts.push(
    `<text x="${labelX}" y="${labelY}" dominant-baseline="central" class="fragment-label">${esc(kindLabel)}</text>`,
  );

  // A collapsed fragment shows the HTML view's 16px expand icon at the
  // header's right end.
  if (f.collapsed)
    parts.push(
      `<g class="collapse-icon" transform="translate(${headerX + headerW - 20}, ${headerY + 4}) scale(${16 / 24})"><polyline points="3 17.3 3 21 6.7 21"/><line x1="10" x2="3.8" y1="14" y2="20.2"/><line x1="14" x2="20.2" y1="10" y2="3.8"/><polyline points="21 6.7 21 3 17.3 3"/></g>`,
    );

  // Padded guard row shares a baseline across its keyword and editable condition.
  if (f.label) {
    parts.push(
      renderGuardRow(
        headerX,
        headerY + HEADER_HEIGHT,
        f.label,
        fragmentGuardKeyword(f.kind, f.guardKeyword),
      ),
    );
  }

  // Section separator lines and labels (for multi-section fragments like alt, tcf)
  if (f.sections.length > 1) {
    for (let i = 1; i < f.sections.length; i++) {
      const section = f.sections[i];
      const lineY = section.y;
      const separatorY = lineY + HALF_STROKE;
      // Separator line (inset for par content areas, full width for alt/tcf)
      const sepX1 = f.x + 1 + (section.contentInsetLeft ?? 0);
      const sepX2 = f.x + width - 1;
      parts.push(
        `<line x1="${sepX1}" y1="${separatorY}" x2="${sepX2}" y2="${separatorY}" class="fragment-separator"/>`,
      );
      // Section label, chosen by guard keyword. Alt guards (if / else if /
      // else) are padded guard rows; catch is keyword + exception; finally is
      // keyword only. catch and finally sit on a semi-transparent background.
      switch (section.guardKeyword) {
        case "if":
        case "else if":
        case "else":
          parts.push(
            renderGuardRow(
              f.x + 1,
              lineY + 1,
              section.condition ?? "",
              section.guardKeyword,
            ),
          );
          break;
        case "catch":
          parts.push(
            renderDimmedSectionLabel(
              f.x + 5,
              lineY,
              "catch",
              section.condition ?? "",
              section.conditionWidth,
            ),
          );
          break;
        case "finally":
          parts.push(
            renderDimmedSectionLabel(f.x + 5, lineY, "finally", undefined),
          );
          break;
      }
    }
  }

  return `<g class="fragment fragment-${f.kind}">\n  ${parts.join("\n  ")}\n</g>`;
}

/**
 * A ref box (FragmentRef.tsx): no header band; a pentagon label with the number
 * and "Ref" on the frame, and the content centred right of the label column.
 */
function renderRef(f: FragmentGeometry): string {
  const width = Math.max(f.width, fragmentHeaderWidth("Ref", f.number));
  const { x, y } = f;
  const numberBox = f.number
    ? Math.ceil(measureTextWithFont(f.number, "12px") * 64) / 64 +
      NUMBER_PAD_X * 2
    : 0;
  // The label row: px-1, the badge and its mr-1 plus gap-0.5, "Ref", px-1.
  const lead = numberBox ? numberBox + 6 : 0;
  const content =
    TEXT_PAD_X * 2 +
    lead +
    measureTextWithFont("Ref", "14px", "all-small-caps");
  // The pentagon is at least min-w-9 and 33px tall, 1px below the frame top.
  const w = Math.max(36, content + 2);
  const top = y + 1;
  const left = x + 1 + (w - 2 - content) / 2 + TEXT_PAD_X;
  const middle = top + 16;
  const parts = [
    `<rect x="${x + HALF_STROKE}" y="${y + HALF_STROKE}" width="${width - STROKE_WIDTH}" height="${f.height - STROKE_WIDTH}" rx="${4 - HALF_STROKE}" class="fragment-section-bg fragment-border"/>`,
    `<polyline points="${x + w - HALF_STROKE},${top} ${x + w - HALF_STROKE},${top + 21.5} ${x + 0.8 * w},${top + 32.5} ${x},${top + 32.5}" class="fragment-border ref-label-border"/>`,
  ];
  if (f.number)
    parts.push(
      `<rect x="${left}" y="${middle - 8}" width="${numberBox}" height="16" rx="2" class="fragment-number-bg"/>`,
      `<text x="${left + NUMBER_PAD_X}" y="${middle - NUMBER_OPTICAL_LIFT}" dominant-baseline="central" class="seq-number">${esc(f.number)}</text>`,
    );
  parts.push(
    `<text x="${left + lead}" y="${middle - SMALL_CAPS_OPTICAL_LIFT}" dominant-baseline="central" class="fragment-section-label fragment-section-keyword ref-label">Ref</text>`,
  );
  // The body: py-4 and mt-3 above a 20px line, centred in the padded box.
  if (f.body) {
    const bodyX = (x + 1 + (f.bodyLeft ?? 0) + x + width - 1 - 8) / 2;
    parts.push(
      `<text x="${bodyX}" y="${y + 39}" dominant-baseline="central" text-anchor="middle" class="frame-title ref-body">${esc(f.body)}</text>`,
    );
  }
  return `<g class="fragment fragment-ref">\n  ${parts.join("\n  ")}\n</g>`;
}

/** catch / finally section label: small-caps keyword, optional exception text, dimmed background. */
function renderDimmedSectionLabel(
  keywordX: number,
  lineY: number,
  keyword: string,
  condition: string | undefined,
  conditionWidth?: number,
): string {
  const labelY = lineY + 16;
  const keywordWidth = measureTextWithFont(keyword, "14px", "all-small-caps");
  const keywordText = `<text x="${keywordX}" y="${labelY}" class="fragment-section-label fragment-section-keyword">${esc(keyword)}</text>`;
  if (condition === undefined) {
    return (
      `<g class="fragment-section-dim">` +
      `<rect x="${keywordX - TEXT_PAD_X}" y="${lineY + 1}" width="${keywordWidth + TEXT_PAD_X * 2}" height="20" class="fragment-section-bg"/>` +
      keywordText +
      `</g>`
    );
  }
  const conditionX = keywordX + keywordWidth + TEXT_PAD_X * 2;
  const bgWidth =
    keywordWidth + (conditionWidth ?? condition.length * 7) + TEXT_PAD_X * 4;
  // Group with opacity 0.65 matches HTML parent opacity (affects both bg and text together)
  return (
    `<g class="fragment-section-dim">` +
    `<rect x="${keywordX - TEXT_PAD_X}" y="${lineY + 1}" width="${bgWidth}" height="20" class="fragment-section-bg"/>` +
    keywordText +
    `<text x="${conditionX}" y="${labelY}" class="fragment-section-label">${esc(condition)}</text>` +
    `</g>`
  );
}

function renderGuardRow(
  x: number,
  rowY: number,
  innerText: string,
  keyword?: string,
): string {
  const baseline = rowY + 19;
  const textX = x + 4;
  const conditionX =
    textX +
    (keyword ? measureTextWithFont(keyword, "12px", "all-small-caps") + 4 : 0);
  return (
    `<g class="guard-row">` +
    (keyword
      ? `<text x="${textX}" y="${baseline}" class="guard-keyword">${esc(keyword)}</text>`
      : "") +
    (innerText
      ? `<text x="${conditionX}" y="${baseline}" class="fragment-condition">${esc(resolveEmojiInText(innerText))}</text>`
      : "") +
    `</g>`
  );
}

const fragmentIcons = Object.fromEntries(
  Object.entries({
    alt: altIcon,
    critical: criticalIcon,
    loop: loopIcon,
    opt: optIcon,
    par: parIcon,
    ref: refIcon,
    section: sectionIcon,
    tcf: tcfIcon,
  }).map(([kind, raw]) => [kind, parseRawSvg(raw)]),
);

function getFragmentIcon(kind: string, x: number, y: number): string {
  const { viewBox, attributes, content } =
    fragmentIcons[kind] ?? fragmentIcons.alt;
  // Filled icons inherit the export's root paint rather than carrying authoring
  // metadata on their paths. Outlined icons keep their own stroke presentation.
  const filled = kind === "loop" || kind === "section" || kind === "tcf";
  const paint = filled ? 'fill="currentColor" stroke="none"' : attributes;
  const body = filled
    ? content
        .replace(
          / (?:fill|fill-opacity|stroke-width|stroke-linejoin)="[^"]*"/g,
          "",
        )
        .replace(/ +"\/>$/, '"/>')
    : content;
  const lines = body.replace(/\n\s+(?=[\w-]+=)/g, " ").replace(/\s+\/>/g, "/>");
  return `<svg x="${x}" y="${y}" width="20" height="24" viewBox="${viewBox}" class="fragment-icon" ${paint}>
      ${lines.replace(/\n\s*/g, "\n      ")}
    </svg>`;
}
