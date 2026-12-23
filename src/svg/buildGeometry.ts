import { groupScenes } from "@/parser/groupScene";
/**
 * Builds DiagramGeometry from parser output + positioning engine.
 * Pure function — no DOM, no React, no side effects.
 *
 * This is the orchestrator — geometry construction for participants,
 * statements, and groups is delegated to focused modules.
 */
import type { Coordinates } from "@/positioning/Coordinates";
import { layoutOf, type LayoutOptions } from "./walkStatements";
import {
  FRAGMENT_PADDING_X,
  SELF_CALL_LABEL_INSET,
} from "@/positioning/Constants";
import {
  fragmentHeaderLabel,
  fragmentLabelMinimum,
} from "@/positioning/FragmentHeaderWidth";
import { TextType } from "@/positioning/Coordinate";
import { OrderedParticipants } from "@/parser/OrderedParticipants";
import {
  measureTextWithFont,
  measureSelfCallLabelWidth,
  WidthProviderOnCanvas,
} from "@/positioning/WidthProviderFunc";
import { TotalWidth } from "@/components/DiagramFrame/SeqDiagram/WidthOfContext";
import { contextFrame } from "@/positioning/ContextFrame";
import type { RootContextNode } from "@/parser/AntlrTypes";
import { PARTICIPANT_VISUAL_HEIGHT } from "./svgConstants";
import {
  buildParticipants,
  buildLifelines,
  buildGroups,
} from "./buildParticipantGeometry";
import { measureCommentWidth } from "./components/comment";
import { buildMessages } from "./buildStatementGeometry";

/** The widest line of a self-call's label; the assignee is on the first. */
const selfCallLabelWidth = ({
  lines,
  label,
  assignee,
}: ReturnType<typeof buildMessages>["selfCalls"][number]) =>
  Math.max(
    ...(lines ?? [label]).map((line, i) =>
      measureSelfCallLabelWidth(line, i ? undefined : assignee),
    ),
  );

export interface BuildGeometryInput {
  rootContext: RootContextNode;
  coordinates: Coordinates;
  title?: string;
  enableNumbering?: boolean;
  /** The source is blank: draw only the frame, as the HTML view does. */
  blank?: boolean;
  /** See `RenderOptions.layout`. */
  layout?: LayoutOptions;
}

export type DiagramGeometry = ReturnType<typeof buildGeometry>;

export function buildGeometry(input: BuildGeometryInput) {
  const { rootContext, coordinates, title } = input;
  const layout = layoutOf(rootContext, {
    ...input.layout,
    selfCallLines: coordinates.selfCallLines,
  });
  // The HTML view has no parse tree, so not even a starter, for blank code.
  const empty = input.blank === true;
  const participantModels = empty ? [] : OrderedParticipants(rootContext);
  const totalHeight = layout.totalHeight;

  const rootFrame = contextFrame(rootContext, coordinates);
  const frameBorder = rootFrame.border;

  // HTML uses the unadjusted walk for lifeline placement. SVG adds the same
  // return spacing to the first creation box that it adds to its message row.
  const creationTops = new Map(layout.creationTops);
  const seen = new Set<string>();
  for (const info of layout.infos) {
    if (info.kind !== "creation" || seen.has(info.to)) continue;
    seen.add(info.to);
    if (creationTops.get(info.to) === info.top + info.note - 8)
      creationTops.set(info.to, info.top + info.note + info.adjust - 8);
  }
  const participants = buildParticipants(
    participantModels,
    coordinates,
    creationTops,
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

  // The layout's height; a trailing return's arrow can reach lower.
  const last = layout.infos.at(-1);
  const diagramHeight = Math.max(
    totalHeight + 28,
    buildResult.maxReturnBottom,
    last ? last.top + last.adjust + last.height + 28 : 0,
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

  // Expand for arrow labels extending beyond the diagram edge. The title does
  // not expand it: the HTML view's width is participant-based only.
  for (const arrow of [
    ...messages,
    ...returns,
    ...creations.map((c) => c.message),
  ]) {
    const labelWidth = WidthProviderOnCanvas(
      arrow.label,
      TextType.MessageContent,
    );
    diagramWidth = Math.max(
      diagramWidth,
      (arrow.fromX + arrow.toX) / 2 + labelWidth / 2 + 10,
    );
  }

  // Spatial nesting depth of each fragment (how many other fragments fully
  // contain it). Fragment x already includes its own nesting border (see
  // buildFragmentGeometry); the depth is used only to extend right edges below.
  const nestDepths = fragments.map(
    (inner) =>
      fragments.filter(
        (outer) =>
          outer !== inner &&
          outer.x <= inner.x &&
          outer.y <= inner.y &&
          outer.x + outer.width >= inner.x + inner.width &&
          outer.y + outer.height >= inner.y + inner.height,
      ).length,
  );

  // Extend fragment right edges into the frameBorder area ONLY when the
  // fragment already spans (nearly) the full diagram width. Fragments whose
  // local participants are a subset of all participants should keep their
  // computed width — they don't stretch to the full diagram in HTML either.
  const contentRightEdge = diagramWidth + frameBorder.right;
  fragments.forEach((f, i) => {
    const targetRight = contentRightEdge - nestDepths[i] * FRAGMENT_PADDING_X;
    const currentRight = f.x + f.width;
    // Only extend if the fragment is already within 20px of the target
    // (i.e., it spans nearly all participants and just needs the frameBorder extension)
    if (currentRight >= targetRight - 20 && currentRight < targetRight) {
      f.width = targetRight - f.x;
    }
  });

  // Preserve existing frame sizes when ink already fits in the frame or
  // the viewport's 10px composition padding. Grow only for actual overflow.
  const fitInk = (left: number, y: number, right: number) => {
    if (right > diagramWidth + frameBorder.right + 10)
      diagramWidth = right + 4 - frameBorder.right;
    for (const frame of fragments) {
      if (
        y < frame.y ||
        y >= frame.y + frame.height ||
        left < frame.x ||
        right <= frame.x + frame.width
      )
        continue;
      frame.width = right + 4 - frame.x;
    }
  };
  for (const comment of comments)
    fitInk(comment.x, comment.y, comment.x + measureCommentWidth(comment.text));
  for (const call of selfCalls) {
    const right =
      call.x + Math.max(29, SELF_CALL_LABEL_INSET + selfCallLabelWidth(call));
    fitInk(call.x, call.y, right);
  }
  for (const divider of dividers) {
    const containing = fragments.filter(
      (frame) => divider.y >= frame.y && divider.y <= frame.y + frame.height,
    );
    const left = containing.reduce((max, frame) => Math.max(max, frame.x), 0);
    const minimum = divider.labelWidth + 26 + left * 2;
    if (divider.width >= minimum) continue;
    divider.width = minimum;
    diagramWidth = Math.max(diagramWidth, minimum - frameBorder.right);
    const right = (divider.width + divider.labelWidth + 18) / 2;
    for (const frame of containing)
      frame.width = Math.max(frame.width, right + 4 - frame.x);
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
      // The ref text is centered between its inset and the trailing 8px.
      // Also reserve 4px on each side of the ink and the two frame borders.
      inner.body
        ? (inner.bodyLeft ?? 0) + measureTextWithFont(inner.body, "14px") + 18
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

  // One group per `group` block, named or not (as the HTML renderer draws them)
  const groups = buildGroups(
    participants,
    diagramHeight,
    groupScenes(rootContext?.head?.()),
  );

  for (const group of groups)
    diagramWidth = Math.max(
      diagramWidth,
      group.x + group.width + 1 - frameBorder.right,
    );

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
  };
}
