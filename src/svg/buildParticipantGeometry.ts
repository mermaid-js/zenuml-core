/**
 * Builds participant, lifeline, and group geometry from parser models
 * and the positioning engine output.
 */
import type { Coordinates } from "@/positioning/Coordinates";
import {
  measureSvgParticipantLabelWidth,
  measureTextWithFont,
} from "@/positioning/WidthProviderFunc";
import {
  participantDisplayName,
  participantHasIcon,
  type IParticipantModel,
} from "@/parser/IParticipantModel";
import type { groupScene } from "@/parser/groupScene";
import { GROUP_MARGIN, groupBounds } from "@/positioning/groupBounds";
import { MARGIN, MIN_PARTICIPANT_WIDTH } from "@/positioning/Constants";
import { _STARTER_ } from "@/parser/OrderedParticipants";
import {
  PARTICIPANT_TOP_SPACE,
  PARTICIPANT_BOX_PADDING,
  PARTICIPANT_ICON_ROW_WIDTH,
  PARTICIPANT_EMOJI_WIDTH,
  PARTICIPANT_VISUAL_HEIGHT,
  PARTICIPANT_NAME_MAX_WIDTH,
} from "./svgConstants";

export type ParticipantGeometry = ReturnType<typeof buildParticipants>[number];
export type LifelineGeometry = ReturnType<typeof buildLifelines>[number];
export type GroupGeometry = ReturnType<typeof buildGroups>[number];

export function buildParticipants(
  models: IParticipantModel[],
  coordinates: Coordinates,
  creationTops: Map<string, number>,
) {
  return models.map((m) => {
    const centerX = coordinates.getPosition(m.name);
    const halfWidth = coordinates.half(m.name);
    // Compute visual box width from raw text measurement + CSS decorations.
    // The positioning engine clamps labelWidth to MIN_PARTICIPANT_WIDTH, losing
    // the actual text width.  Re-measure here to get the correct box size.
    // HTML box = max(textWidth + BOX_PADDING, MIN_PARTICIPANT_WIDTH).
    let width: number;
    let measuredTextWidth: number | undefined;
    let measuredStereotypeWidth: number | undefined;
    if (m.name !== _STARTER_) {
      const textWidth = measureSvgParticipantLabelWidth(
        participantDisplayName(m),
      );
      measuredTextWidth = textWidth;
      const padding = PARTICIPANT_BOX_PADDING;
      const iconWidth = participantHasIcon(m) ? PARTICIPANT_ICON_ROW_WIDTH : 0;
      const emojiWidth = m.emoji ? PARTICIPANT_EMOJI_WIDTH : 0;
      // When a stereotype is present, the participant box must be wide enough to fit the
      // stereotype text. HTML's box = max(contentRowWidth + padding, stereotypeGlyphWidth + 8, minWidth).
      // The +8 = 4px box padding (2px * 2) + 4px border (2px * 2), both included in border-box sizing.
      const STEREOTYPE_BOX_OVERHEAD = 8;
      if (m.stereotype) {
        measuredStereotypeWidth = measureSvgParticipantLabelWidth(
          `«${m.stereotype}»`,
        );
      }
      const stereotypeBoxWidth =
        measuredStereotypeWidth != null
          ? measuredStereotypeWidth + STEREOTYPE_BOX_OVERHEAD
          : 0;
      width = Math.max(
        textWidth + padding + iconWidth + emojiWidth,
        stereotypeBoxWidth,
        MIN_PARTICIPANT_WIDTH,
      );
      if (!m.label) width = Math.min(width, PARTICIPANT_NAME_MAX_WIDTH);
    } else {
      width = halfWidth * 2 - MARGIN;
    }
    if (m.name === _STARTER_) width = Math.min(width, 80); // match HTML min-width: 80px
    const creationTop = creationTops.get(m.name);
    const isStarter = m.name === _STARTER_;
    // updateCreationTop subtracts 8px for HTML CSS padding (.life-line-layer .pt-2);
    // SVG has no such padding, so add 8 back to recover the raw VM top, plus the
    // SVG stroke-model offset is already accounted for by PARTICIPANT_TOP_SPACE.
    const y =
      creationTop != null
        ? Math.max(PARTICIPANT_TOP_SPACE, creationTop + 8)
        : PARTICIPANT_TOP_SPACE;

    return {
      name: m.name,
      label: participantDisplayName(m),
      x: centerX,
      y,
      width,
      height: PARTICIPANT_VISUAL_HEIGHT,
      isStarter,
      // Kept in the geometry returned by the published renderer.
      showBottom: creationTop == null && !isStarter,
      labelWidth: measuredTextWidth,
      type: m.type,
      stereotype: m.stereotype,
      stereotypeWidth: measuredStereotypeWidth,
      color: m.color,
      emoji: m.emoji,
      groupId: m.groupId,
    };
  });
}

export function buildLifelines(
  participants: ParticipantGeometry[],
  diagramHeight: number,
) {
  return participants.map((p) => ({
    participantName: p.name,
    x: p.x, // align with occurrence bar center (same as participant center)
    topY: p.y + p.height, // starts at bottom of participant box (visible part)
    bottomY: diagramHeight,
    dashed: true,
  }));
}

/**
 * Build group geometry, one group per `group` block.
 * Each group gets a bounding box from leftmost to rightmost participant,
 * with a small margin matching the HTML renderer's LIFELINE_GROUP_OUTLINE_MARGIN.
 */
export function buildGroups(
  participants: ParticipantGeometry[],
  diagramHeight: number,
  groupSpecs: ReturnType<typeof groupScene>[],
) {
  const byName = new Map(participants.map((p) => [p.name, p]));
  return groupSpecs.flatMap((spec) => {
    let minY = Infinity;
    const bounds = groupBounds(spec.members, (name) => {
      const participant = byName.get(name);
      if (!participant) return;
      if (participant.y < minY) minY = participant.y;
      return {
        left: participant.x - participant.width / 2,
        right: participant.x + participant.width / 2,
      };
    });
    if (!bounds) return [];
    const center = (bounds.left + bounds.right) / 2;
    const width = Math.max(
      bounds.right - bounds.left + 2 * GROUP_MARGIN,
      spec.name ? measureTextWithFont(spec.name, "13px") + 8 : 0,
    );
    const x = center - width / 2;
    // The HTML group container starts at the top of the content region and uses an
    // absolutely-positioned title strip, so the outer outline should stop at the
    // content bottom rather than adding a separate header band to its height.
    // +1.5 corrects for the SVG dominant-baseline="middle" rendering offset so that
    // the title text screen position matches the HTML title bar center exactly.
    const y = minY - 20 + 1.5;
    // renderGroup uses rectH = g.height + sw (= g.height + 1.5) with rectY = g.y - sw.
    // Rendered rect bottom = 34 + (g.y - sw) + (g.height + sw) = 34 + g.y + g.height.
    // The rect must extend past the HTML group's visible bottom to ensure visual coverage
    // of the full group area while keeping the measured <g> height close to HTML's.
    // K=14: g.height=212.5, rendered bottom=256 (clipped by viewBox=255), <g> h≈214 (dh=+2)
    // K=12: g.height=210.5, rendered bottom=254 (not clipped), <g> h=212 (dh=0) — worse pixel match
    // K=13 is a compromise: g.height=211.5, rendered bottom=255 (viewBox edge), <g> h≈213 (dh≈+1)
    const height = Math.max(0, diagramHeight - y + 13);

    return [{ name: spec.name, x, y, width, height }];
  });
}
