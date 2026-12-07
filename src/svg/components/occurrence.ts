import type { BuildMessagesResult } from "../buildStatementGeometry";
import { esc } from "./svgUtils";

export function renderOccurrence(
  o: BuildMessagesResult["occurrences"][number],
): string {
  // SVG stroke is centered on the rect boundary. Inset it by half the 1px
  // stroke to keep its painted edge within HTML's 15px border box.
  const strokeHalf = 0.5;
  const rx = o.x + strokeHalf;
  const bar = `<rect x="${rx}" y="${o.y + strokeHalf}" width="${o.width - strokeHalf * 2}" height="${o.height - strokeHalf * 2}" rx="1.5" class="occurrence" data-participant="${esc(o.participantName)}"/>`;
  // A collapsed call shows the HTML view's 20px expand icon at its top.
  return o.collapsed
    ? `${bar}\n<g class="collapse-icon occurrence-icon" transform="translate(${o.x - 4}, ${o.y + 2}) scale(0.8)"><line x1="13" y1="1" x2="13" y2="9"/><polyline points="9 5 13 1 17 5"/><line x1="13" y1="13" x2="13" y2="13"/><line x1="13" y1="24" x2="13" y2="17"/><polyline points="9 20 13 24 17 20"/></g>`
    : bar;
}
