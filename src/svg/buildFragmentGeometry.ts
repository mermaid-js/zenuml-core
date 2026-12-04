/**
 * Builds FragmentGeometry from statement info + positioning engine.
 * Extracted from buildGeometry.ts for clarity and to enable
 * fragment-aware comment positioning.
 */
import type { Coordinates } from "@/positioning/Coordinates";
import type { VerticalCoordinates } from "@/positioning/VerticalCoordinates";
import { measureSvgFragmentLabelWidth } from "@/positioning/WidthProviderFunc";
import { resolveEmojiInText } from "@/emoji/resolveEmoji";
import { FRAGMENT_MIN_WIDTH } from "@/positioning/Constants";
import {
  FRAGMENT_BORDER_WIDTH,
  FRAGMENT_GUARD_HEIGHT,
} from "@/positioning/vertical/LayoutMetrics";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { contextFrame } from "@/positioning/ContextFrame";
import { TotalWidth } from "@/components/DiagramFrame/SeqDiagram/WidthOfContext";
import type {
  FragmentGeometry,
  FragmentSectionGeometry,
  CommentGeometry,
} from "./geometry";
import type { StatementInfo } from "./walkStatements";

export interface BuildFragmentResult {
  fragment: FragmentGeometry;
  comment?: CommentGeometry;
}

const COMMENT_FONT_ASCENT = 15;

export function buildFragmentGeometry(
  info: StatementInfo,
  coord: { top: number; height: number },
  coordinates: Coordinates,
  verticalCoordinates: VerticalCoordinates,
  commentHeight: number = 0,
  commentText?: string,
  commentStyle?: Record<string, string>,
  commentYBase?: number,
): BuildFragmentResult | null {
  const statNode = info.statNode!;
  const frame = contextFrame(statNode, coordinates);
  const fragWidth =
    frame.left && frame.right
      ? TotalWidth(statNode, coordinates, frame)
      : Math.max(FRAGMENT_MIN_WIDTH, coordinates.getWidth());
  const fragX = frame.x;

  // Build section geometry for multi-section fragments (alt, tcf)
  const sections: FragmentSectionGeometry[] = [];
  if (info.fragmentSections && info.fragmentSections.length > 1) {
    // For multi-section fragments, compute section positions from inner block coordinates
    let sectionY = coord.top;
    for (let i = 0; i < info.fragmentSections.length; i++) {
      const section = info.fragmentSections[i];
      // First section starts at fragment top (no separator line)
      // Subsequent sections need separator lines
      if (i > 0) {
        // Find the first statement key in this section's block to determine the divider Y
        const sectionBlock = section.blockNode;
        if (sectionBlock) {
          const innerStats = sectionBlock.stat?.() || [];
          if (innerStats.length > 0) {
            const firstStatKey = createStatementKey(innerStats[0]);
            if (firstStatKey) {
              const innerCoord =
                verticalCoordinates.getStatementCoordinate(firstStatKey);
              if (innerCoord) {
                // Section separator is positioned above the first inner statement
                // Alt guard rows use 28px; catch/finally keep their 20px labels.
                const labelHeight =
                  info.fragmentKind === "alt" ? FRAGMENT_GUARD_HEIGHT : 20;
                sectionY = innerCoord.top - labelHeight - 8 - 8 - 1;
              }
            }
          }
        }
      }

      const sectionHeight =
        i < info.fragmentSections.length - 1
          ? 0 // Height computed by renderer from next section's Y
          : coord.top + coord.height - sectionY;

      sections.push({
        guardKeyword: section.guardKeyword,
        condition: section.condition,
        y: sectionY,
        height: sectionHeight,
        conditionWidth:
          section.guardKeyword === "catch"
            ? measureSvgFragmentLabelWidth(section.condition ?? "")
            : undefined,
      });
    }
  }

  // Par fragment dividers: HTML renders a 1px border-top between par child statements.
  // The par block has a flat list of statements; add separator sections so the renderer
  // draws lines between them. The renderer iterates from sections[1] onwards, drawing
  // a separator line at each section.y, so we need a dummy first section + one per divider.
  if (info.fragmentKind === "par" && sections.length === 0) {
    const parBlock = info.fragmentSections?.[0]?.blockNode;
    const innerStats = parBlock?.stat?.() || [];
    if (innerStats.length > 1) {
      // Dummy first section (renderer skips i=0)
      sections.push({ y: coord.top, height: 0 });
      for (let i = 1; i < innerStats.length; i++) {
        const statKey = createStatementKey(innerStats[i]);
        if (!statKey) continue;
        const innerCoord = verticalCoordinates.getStatementCoordinate(statKey);
        if (!innerCoord) continue;
        // HTML par divider: border-top on .statement-container with .my-4 (16px margin).
        // CSS margin collapse makes the gap 16px between statements.
        // The border-top sits at the statement-container's top edge, which is
        // messageY - messageHeight/2 in the vertical coordinate system.
        // fragment.ts adds HALF_STROKE (+0.5) to separator Y for stroke centering.
        // Net Y = innerCoord.top - 1 + 0.5 = innerCoord.top - 0.5, which places
        // the stroke center 0.5px above the HTML border — matching the pixel row.
        const dividerY = innerCoord.top - 1;
        sections.push({
          y: dividerY,
          height: 0,
          contentInsetLeft: frame.border.left + frame.halfLeft,
        });
      }
    }
  }

  // Fragment comment: positioned at the fragment's left border edge (fragX),
  // not at the sender's lifeline. HTML renders fragment comments inside the
  // fragment container, aligned with its left edge.
  let fragmentComment: CommentGeometry | undefined;
  if (commentText && commentYBase != null) {
    fragmentComment = {
      x: fragX + 1,
      y: commentYBase + 1 + COMMENT_FONT_ASCENT,
      text: commentText,
      style: commentStyle,
      fragmentComment: true,
    };
  }

  return {
    fragment: {
      kind: info.fragmentKind!,
      headerLabel: info.fragmentHeaderLabel,
      label: info.fragmentLabel || "",
      guardKeyword: info.guardKeyword,
      labelWidth: info.fragmentLabel
        ? measureSvgFragmentLabelWidth(resolveEmojiInText(info.fragmentLabel))
        : undefined,
      x: fragX,
      y: coord.top,
      width: fragWidth,
      height: coord.height,
      // The header sits just inside the fragment's 1px top border, below any
      // inline comment — the same offset FragmentSingleBlockVM.measure() applies.
      headerY: coord.top + FRAGMENT_BORDER_WIDTH + commentHeight,
      sections,
      number: info.number,
      depth: info.depth,
    },
    comment: fragmentComment,
  };
}
