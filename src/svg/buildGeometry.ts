import { groupScenes } from "@/parser/groupScene";
import { Participants } from "@/parser";
import { isContext } from "@/parser/semantics";
/**
 * Builds DiagramGeometry from parser output + positioning engine.
 * Pure function — no DOM, no React, no side effects.
 *
 * This is the orchestrator — geometry construction for participants,
 * statements, and groups is delegated to focused modules.
 */
import type { Coordinates } from "@/positioning/Coordinates";
import { layoutOf } from "./walkStatements";
import { FRAGMENT_PADDING_X } from "@/positioning/Constants";
import {
  fragmentHeaderLabel,
  fragmentLabelMinimum,
} from "@/positioning/FragmentHeaderWidth";
import { TextType } from "@/positioning/Coordinate";
import { OrderedParticipants } from "@/parser/OrderedParticipants";
import { measureTextWithFont } from "@/positioning/WidthProviderFunc";
import { TotalWidth } from "@/components/DiagramFrame/SeqDiagram/WidthOfContext";
import { contextFrame } from "@/positioning/ContextFrame";
import type { FragmentGeometry } from "./buildStatementGeometry";
import type { RootContextNode } from "@/parser/AntlrTypes";
import { PARTICIPANT_VISUAL_HEIGHT } from "./svgConstants";
import {
  buildParticipants,
  buildLifelines,
  buildGroups,
} from "./buildParticipantGeometry";
import { buildMessages } from "./buildStatementGeometry";

export interface BuildGeometryInput {
  rootContext: RootContextNode;
  coordinates: Coordinates;
  title?: string;
  measureText?: (text: string, type: TextType) => number;
  enableNumbering?: boolean;
  /** The source is blank: draw only the frame, as the HTML view does. */
  blank?: boolean;
}

export type DiagramGeometry = ReturnType<typeof buildGeometry>;

export function buildGeometry(input: BuildGeometryInput) {
  const { rootContext, coordinates, title, measureText } = input;
  const layout = layoutOf(rootContext);
  // The HTML view has no parse tree, so not even a starter, for blank code.
  const empty = input.blank === true;
  const participantModels = empty ? [] : OrderedParticipants(rootContext);
  const totalHeight = layout.totalHeight;

  const rootFrame = contextFrame(rootContext, coordinates);
  const frameBorder = rootFrame.border;

  const participants = buildParticipants(
    participantModels,
    coordinates,
    layout.arrowCreationTops,
    measureText,
  );
  const buildResult = buildMessages(layout, coordinates, participants);
  const {
    messages,
    selfCalls,
    occurrences,
    creations,
    fragments,
    returns,
    dividers,
    comments,
  } = buildResult;
  // Remove references before measuring header widths and export badge padding.
  if (input.enableNumbering === false) {
    const numberedItems = [
      ...messages,
      ...selfCalls,
      ...fragments,
      ...returns,
      ...creations.map((creation) => creation.message),
    ];
    for (const numbered of numberedItems) {
      numbered.number = undefined;
    }
  }

  // Compute diagram height from the positioning engine's totalHeight (primary) or
  // max rendered content Y (fallback). Returns need more bottom overhead than other elements
  // because their Y = coord.top + adjust + 16 represents the visual bottom of a 16px element,
  // and HTML's CSS adds ~60px of space below the last return. Empirically: +47 (= viewHeight
  // overhead) gives the right frame height matching HTML. Other content uses +13 (= SVG
  // bottom space = viewHeight_overhead(47) - headerLineY(34)).
  // Reduced, not spread: a spread argument list overflows on large diagrams.
  const bottoms = [
    ...occurrences.map((o) => o.y + o.height),
    ...messages.map((m) => m.y),
    ...selfCalls.map((s) => s.y + s.height),
    ...creations.map((c) => c.message.y + PARTICIPANT_VISUAL_HEIGHT),
    ...fragments.map((f) => f.y + f.height),
    ...dividers.map((d) => d.y),
  ];
  const diagramHeight = Math.max(
    totalHeight + 28,
    13 + bottoms.reduce((max, y) => Math.max(max, y), 0),
    buildResult.maxReturnBottom,
  );
  const lifelineBottom = diagramHeight + PARTICIPANT_VISUAL_HEIGHT - 28;

  // Build lifelines AFTER height adjustment so they extend to the correct bottom
  const lifelines = buildLifelines(participants, lifelineBottom);

  // Diagram width is HTML's canonical TotalWidth (WidthOfContext.ts), which is
  // max(participantWidth, FRAGMENT_MIN_WIDTH) + border.left + border.right +
  // extraWidthDueToSelfMessage. The SVG path adds border.left/.right separately
  // during composition (see the fragment shifts below and composeSvg), so the
  // two border terms are subtracted back out here rather than threaded through
  // TotalWidth as a flag — `frameBorder` above is built from exactly the same
  // (rootContext, orderedParticipantNames) pair TotalWidth uses internally.
  let diagramWidth = empty
    ? 0
    : TotalWidth(rootContext, coordinates, rootFrame) -
      frameBorder.left -
      frameBorder.right;

  // Expand width to fit labels that extend beyond
  if (measureText) {
    // Title does not expand diagramWidth. The HTML renderer does not expand the
    // sequence diagram width for the title — TotalWidth() is participant-based only.
    // The frame may expand via CSS whitespace-nowrap for very long titles, but the
    // old * 1.15 multiplier grossly over-corrected, causing 28px+ mismatches.

    // Expand for arrow labels extending beyond the diagram edge.
    for (const arrow of [
      ...messages,
      ...returns,
      ...creations.map((c) => c.message),
    ]) {
      const labelWidth = measureText(arrow.label, TextType.MessageContent);
      diagramWidth = Math.max(
        diagramWidth,
        (arrow.fromX + arrow.toX) / 2 + labelWidth / 2 + 10,
      );
    }
  }

  // Spatial nesting depth of each fragment (how many other fragments fully
  // contain it). Fragment x already includes its own nesting border (see
  // buildFragmentGeometry); the depth is used only to extend right edges below.
  const nestDepths = new Map<FragmentGeometry, number>();
  for (const inner of fragments) {
    let nestDepth = 0;
    for (const outer of fragments) {
      if (outer === inner) continue;
      if (
        outer.x <= inner.x &&
        outer.y <= inner.y &&
        outer.x + outer.width >= inner.x + inner.width &&
        outer.y + outer.height >= inner.y + inner.height
      ) {
        nestDepth++;
      }
    }
    nestDepths.set(inner, nestDepth);
  }

  // Extend fragment right edges into the frameBorder area ONLY when the
  // fragment already spans (nearly) the full diagram width. Fragments whose
  // local participants are a subset of all participants should keep their
  // computed width — they don't stretch to the full diagram in HTML either.
  const contentRightEdge = diagramWidth + frameBorder.right;
  for (const f of fragments) {
    const nd = nestDepths.get(f) || 0;
    const targetRight = contentRightEdge - nd * FRAGMENT_PADDING_X;
    const currentRight = f.x + f.width;
    // Only extend if the fragment is already within 20px of the target
    // (i.e., it spans nearly all participants and just needs the frameBorder extension)
    if (currentRight >= targetRight - 20 && currentRight < targetRight) {
      f.width = targetRight - f.x;
    }
  }

  // Size titles after spatial nesting is established, then keep their enclosing
  // fragments and the exported viewBox large enough for the complete header.
  for (const inner of [...fragments].sort((a, b) => a.height - b.height)) {
    inner.width = Math.max(
      inner.width,
      fragmentLabelMinimum(
        inner.kind,
        inner.headerLabel ?? fragmentHeaderLabel(inner.kind),
        inner.number,
        inner.label,
        inner.guardKeyword,
        inner.sections,
      ),
      // A ref's body: its left padding, the text and 4px (Chromium: 515px frame).
      inner.body
        ? (inner.bodyLeft ?? 0) + measureTextWithFont(inner.body, "14px") + 4
        : 0,
    );
    for (const outer of fragments) {
      if (
        outer.y < inner.y &&
        outer.y + outer.height >= inner.y + inner.height &&
        outer.x <= inner.x
      ) {
        outer.width = Math.max(
          outer.width,
          inner.x + inner.width + FRAGMENT_PADDING_X - outer.x,
        );
      }
    }
    diagramWidth = Math.max(
      diagramWidth,
      inner.x + inner.width - frameBorder.right,
    );
  }

  // The HTML view draws one participant per group member plus one per distinct
  // top-level declaration, so a name in both places is drawn twice.
  const groupScenesOfHead = groupScenes(rootContext?.head?.());
  const declared = new Set(
    (rootContext?.head?.()?.children ?? [])
      .filter((node: unknown) => isContext(node, "ParticipantContext"))
      .map((node: any) => Participants(node).First()?.name),
  );
  const repeated = groupScenesOfHead
    .flatMap((group) => group.members.map((member) => member.name))
    .filter((name) => declared.has(name));

  // One group per `group` block, named or not (as the HTML renderer draws them)
  const groups = buildGroups(participants, diagramHeight, groupScenesOfHead);

  return {
    width: diagramWidth,
    height: diagramHeight,
    frameBorderLeft: frameBorder.left,
    frameBorderRight: frameBorder.right,
    title,
    participants,
    lifelines,
    messages,
    selfCalls,
    occurrences,
    creations,
    fragments,
    dividers,
    returns,
    comments,
    groups,
    // Kept out of the serialized geometry unless a name is repeated.
    ...(repeated.length ? { repeated } : {}),
  };
}
