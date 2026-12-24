import { arrowHeadPath } from "@/positioning/arrowHeadShape";
import type {
  BuildMessagesResult,
  MessageGeometry,
} from "../buildStatementGeometry";
import { esc, styleToAttr } from "./svgUtils";
import { resolveEmojiInText } from "@/emoji/resolveEmoji";
import { renderMessageNumber } from "./numbering";
import {
  SELF_CALL_LABEL_INSET,
  SELF_CALL_LINE_HEIGHT,
} from "@/positioning/Constants";
import { measureTextWithFont } from "@/positioning/WidthProviderFunc";

export function renderMessage(m: MessageGeometry): string {
  // HTML arrow SVG container spans from left_lifeline_center+1 to right_lifeline_center.
  // Left endpoint = center+1 (right edge of 2px lifeline), right endpoint = center.
  const isLTR = m.fromX < m.toX;
  const fromX = isLTR ? m.fromX + 1 : m.fromX;
  const toX = isLTR ? m.toX : m.toX + 1;

  // HTML centers the label between source lifeline and arrowhead tip.
  // The arrowhead is 7px wide, so CSS centering excludes half the arrowhead (3.5px),
  // shifting the label center toward the source. +0.5 for lifeline width averaging.
  const direction = Math.sign(m.toX - m.fromX);
  const labelX = (m.fromX + m.toX) / 2 - direction * 3.5 + 0.5;
  // A 15px HTML line box places its alphabetic baseline 2.5px above the shaft.
  // Number badges retain their independent 12px baseline.
  const labelY = m.y - 2.5;

  const styleAttr = m.style ? ` style="${styleToAttr(m.style)}"` : "";

  // Sequence badge sits to the left of the message with a 4px gutter.
  const numberX = Math.min(fromX, toX) - 4;
  const numberSvg = renderMessageNumber(m.number, numberX, m.y - 3.5);

  // The 1px crisp shaft and antialiased head need a shared center at a
  // half-pixel coordinate. Keep the head's outer SVG box at its old position.
  const headCenterY = m.y - 0.5;
  const lineY = headCenterY + 0.5;
  return `<g class="message">
  <line x1="${fromX}" y1="${lineY}" x2="${toX}" y2="${lineY}" class="message-line"/>
  ${renderArrowHead(toX, headCenterY, m.isReverse, m.arrowStyle)}
  <text x="${labelX}" y="${labelY}" text-anchor="middle" class="message-label"${styleAttr}>${esc(resolveEmojiInText(m.label))}</text>
  ${numberSvg}
</g>`;
}

export function renderSelfCall(
  s: BuildMessagesResult["selfCalls"][number],
): string {
  const x1 = s.x;
  // HTML SelfInvocation layout (flex-col): label on top, SVG arrow below.
  // s.y = coord.top = top of the self-invocation element.
  // Label: a sync self call's baseline is 13px below its top in the DOM.
  const isAsync = s.arrowStyle === "open";
  const labelX = x1 + SELF_CALL_LABEL_INSET;
  const labelY = s.y + (isAsync ? 15 : 13);

  // Sequence number: positioned to the left of the self-call origin.
  // HTML positions the number at the container top (flush), while the label is 2px below.
  // For async, labelY = s.y + 15, but number should be at s.y + 11 (4px higher).
  // For sync, labelY = s.y + 11, number at same Y (both flush with container).
  const numberY = s.y + 12;
  const numberSvg = renderMessageNumber(s.number, x1 - 3, numberY);

  // Reuse the exact same SVG structure as the HTML SelfInvocation component:
  //   <svg width="30" height="24">
  //     <path d="M0,2 L26,2 Q28,2 28,4 L28,13 Q28,15 26,15 L{1|14},15"/>
  //     <g transform="translate({0|7}, 10)"><ArrowHead {open|fill} rtl/></g>
  //   </svg>
  // Position: +1px right of s.x (matching HTML CSS border offset).
  // In the DOM a sync self-call's arrow starts 15px below the statement top,
  // an async one's 20px.
  const svgX = x1 + 1;
  // A wrapped label pushes it down by its further lines.
  const lines = s.lines ?? [s.label.trim()];
  const assignee = s.assigneeLines ?? (s.assignee ? [s.assignee] : []);
  const furtherRows = Math.max(assignee.length - 1, 0) + lines.length - 1;
  const svgY = s.y + (isAsync ? 20 : 15) + furtherRows * SELF_CALL_LINE_HEIGHT;

  // Async: open arrowhead at left edge (L1,15, translate(0,10), fill=none, no Z)
  // Sync: filled arrowhead at midpoint (L14,15, translate(7,10), fill=#000, Z)
  const pathEnd = isAsync ? "L1,15" : "L14,15";
  const arrowTx = isAsync ? 0 : 7;
  // Colours come from the palette classes (.self-call-line, .arrow-head);
  // an open (async) head keeps fill="none".
  const arrowFill = isAsync ? ' fill="none"' : "";
  const arrowPath = arrowHeadPath(!isAsync);

  return `<g class="message self-call">
  <svg x="${svgX}" y="${svgY}" width="30" height="24">
    <path d="M0,2 L26,2 Q28,2 28,4 L28,13 Q28,15 26,15 ${pathEnd}" class="self-call-line"/>
    <g transform="translate(${arrowTx}, 10)">
      <svg height="10" width="7" viewBox="0 0 7 9" class="arrow-head${isAsync ? " arrow-open" : ""}">
        <g transform="scale(-1, 1) translate(-7, 0)">
          <path d="${arrowPath}" stroke-linecap="round"${arrowFill} stroke-width="1"/>
        </g>
      </svg>
    </g>
  </svg>
  <text x="${labelX}" y="${labelY}" text-anchor="start" class="message-label"${s.style ? ` style="${styleToAttr(s.style)}"` : ""}>${selfCallLabel(labelX, lines, assignee)}</text>
  ${numberSvg}
</g>`;
}

/**
 * A self-call's label. An assignment comes first as in SelfInvocation.tsx:
 * the assignee with px-1, then "=", then the signature with px-1.
 */
function selfCallLabel(
  x: number,
  lines: readonly string[],
  assignee: readonly string[],
) {
  const rows = (texts: readonly string[]) =>
    texts
      .map((text, i) =>
        i
          ? `<tspan x="${x}" dy="${SELF_CALL_LINE_HEIGHT}">${esc(text)}</tspan>`
          : esc(text),
      )
      .join("");
  const signature = rows(lines.map(resolveEmojiInText));
  const last = assignee.at(-1);
  if (!last) return signature;
  const assigneeWidth = measureTextWithFont(last, "15px");
  const equals = x + assigneeWidth + 4;
  return (
    `<tspan class="message-assignee">${rows(assignee)}</tspan>` +
    `<tspan x="${equals}">=</tspan>` +
    `<tspan x="${equals + measureTextWithFont("=", "15px") + 4}" class="message-signature">${signature}</tspan>`
  );
}

/**
 * Renders an arrowhead using the exact same structure as HTML's ArrowHead.tsx:
 * <svg width="7" height="10" viewBox="0 0 7 9"> with path M1,1.25 L6.15,4.5 L1,7.75
 * RTL uses scale(-1,1) translate(-7,0) to mirror.
 *
 * The viewBox 7x9 → display 7x10 creates a slight vertical stretch (10/9)
 * that matches HTML's rendering. The tip is at viewBox (6.15, 4.5).
 */
function renderArrowHead(
  tipX: number,
  tipY: number,
  pointsLeft: boolean,
  style: string,
): string {
  const isFilled = style !== "open";
  const pathD = arrowHeadPath(isFilled);

  // Match the HTML renderer's placement exactly: the 7x10 arrowhead SVG is
  // anchored flush to the message edge, and the path sits inside that box.
  // Aligning the mathematical tip directly makes the native SVG paint about
  // 0.85px too far outward on both LTR and RTL arrows.
  const svgX = pointsLeft ? tipX : tipX - 7;
  const svgY = tipY - 5;
  const rtlTransform = pointsLeft
    ? ' transform="scale(-1, 1) translate(-7, 0)"'
    : "";

  return `<svg x="${svgX}" y="${svgY}" width="7" height="10" viewBox="0 0 7 9" overflow="visible" class="arrow-head${isFilled ? "" : " arrow-open"}">
    <g${rtlTransform}>
      <path d="${pathD}" transform="translate(1 0.5)" stroke-linecap="round" stroke-width="1"${!isFilled ? ' fill="none"' : ""}/>
    </g>
  </svg>`;
}
