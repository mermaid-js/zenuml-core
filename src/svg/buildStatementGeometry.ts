/**
 * Message, occurrence, creation, fragment, return, divider and comment
 * geometry, one statement of the layout walk at a time. Positions follow the
 * HTML renderer's CSS; each offset names the CSS rule it reproduces.
 */
import { retag, tagAssignment, tagSource } from "./sourceKeys";
import type { Coordinates } from "@/positioning/Coordinates";
import type { Context } from "@/parser/semantics";
import {
  FRAGMENT_MIN_WIDTH,
  LIFELINE_WIDTH,
  OCCURRENCE_BAR_SIDE_WIDTH as SIDE,
  OCCURRENCE_EMPTY_HEIGHT,
  OCCURRENCE_WIDTH,
  SELF_CALL_LINE_HEIGHT,
} from "@/positioning/Constants";
import Anchor2 from "@/positioning/Anchor2";
import { contextFrame } from "@/positioning/ContextFrame";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { measureSvgFragmentLabelWidth } from "@/positioning/WidthProviderFunc";
import { TotalWidth } from "@/components/DiagramFrame/SeqDiagram/WidthOfContext";
import { resolveEmojiInText } from "@/emoji/resolveEmoji";
import CommentClass from "@/components/Comment/Comment";
import {
  ASYNC_SELF_MESSAGE_HEIGHT,
  CREATION_MESSAGE_HEIGHT,
  FRAGMENT_BORDER_WIDTH,
  MESSAGE_HEIGHT,
  SELF_MESSAGE_HEIGHT,
  sectionVisible,
  type Layout,
  type StatementInfo,
} from "./walkStatements";
import type { ParticipantGeometry } from "./buildParticipantGeometry";
import { commentTextStyle, PARTICIPANT_VISUAL_HEIGHT } from "./svgConstants";

type Style = Record<string, string> | undefined;

const arrow = (
  fromX: number,
  toX: number,
  y: number,
  label: string,
  arrowStyle: "solid" | "open",
  number: string | undefined,
  style: Style,
) => ({
  fromX,
  toX,
  y,
  label,
  arrowStyle,
  isSelf: false,
  isReverse: toX < fromX,
  number,
  style,
});

const reply = (
  fromX: number,
  toX: number,
  y: number,
  label: string,
  isReverse: boolean,
  isSelf: boolean,
  number: string | undefined,
  type?: string,
) => ({
  fromX,
  toX,
  y,
  label,
  isReverse,
  isSelf,
  number,
  // Kept out of the serialized geometry unless the assignment is typed.
  ...(type ? { type } : {}),
});

export type MessageGeometry = ReturnType<typeof arrow>;
export type ReturnGeometry = ReturnType<typeof reply>;
export type FragmentGeometry = ReturnType<typeof fragmentGeometry>;
export type BuildMessagesResult = ReturnType<typeof buildMessages>;

export interface CommentGeometry {
  x: number;
  y: number;
  text: string;
  style: Style;
  fragmentComment?: boolean;
}

/** SVG text y is the baseline; HTML positions a comment by its visual top. */
const COMMENT_FONT_ASCENT = 15;

export function buildMessages(
  layout: Layout,
  coordinates: Coordinates,
  participants: ParticipantGeometry[],
) {
  const out = {
    messages: [] as MessageGeometry[],
    selfCalls: [] as (Omit<
      MessageGeometry,
      "fromX" | "toX" | "isReverse" | "isSelf"
    > & {
      x: number;
      width: number;
      height: number;
      assignee?: string;
      /** The signature's lines, when the label wraps. */
      lines?: readonly string[];
      /** The assignee's lines, when it wraps too. */
      assigneeLines?: readonly string[];
    })[],
    occurrences: [] as {
      x: number;
      y: number;
      height: number;
      width: number;
      participantName: string;
      collapsed?: boolean;
    }[],
    creations: [] as {
      participant: ParticipantGeometry;
      message: MessageGeometry;
    }[],
    fragments: [] as FragmentGeometry[],
    returns: [] as ReturnGeometry[],
    dividers: [] as {
      y: number;
      width: number;
      label: string;
      labelWidth: number;
    }[],
    comments: [] as CommentGeometry[],
    maxReturnBottom: 0,
  };
  const x = (name: string) => coordinates.getPosition(name);

  for (const info of layout.infos) {
    const top = info.top + info.adjust;
    const comment = info.comment ? new CommentClass(info.comment) : undefined;
    const style = comment
      ? commentTextStyle(comment.messageClassNames, comment.messageStyle)
      : undefined;
    // Start at the sender's right occurrence wall. HTML wraps backtick
    // text in <code> with 2px padding.
    // Ordinary comments historically have no fragmentComment own key.
    const note = (left: number, y: number, fragmentComment?: true) => ({
      x: left,
      y,
      text: comment!.text,
      style: commentTextStyle(
        comment!.commentClassNames,
        comment!.commentStyle,
      ),
      ...(fragmentComment && { fragmentComment }),
    });
    const commentAt = (participant: string, depth: number) =>
      note(
        (participant ? x(participant) : 10) +
          (depth * SIDE + 1) +
          (comment!.text.trimStart().startsWith("`") ? 2 : 0),
        top + COMMENT_FONT_ASCENT,
      );
    if (
      comment?.text &&
      info.kind !== "fragment" &&
      !(info.kind === "return" && !info.isSelf)
    ) {
      // An RTL creation's comment sits at the created participant.
      const rtlCreation =
        info.kind === "creation" &&
        info.from &&
        info.to &&
        x(info.from) > x(info.to);
      out.comments.push(
        commentAt(
          rtlCreation ? info.to : info.from,
          info.senderOccurrenceDepth,
        ),
      );
    }

    const activate = (
      toX: number,
      y: number,
      height: number,
      ends: () => [number, number, boolean],
    ) => {
      if (height <= 0) return;
      out.occurrences.push(
        tagSource(
          {
            x: toX - SIDE,
            y,
            width: OCCURRENCE_WIDTH,
            height,
            participantName: info.to,
            ...(info.collapsed && { collapsed: true }),
          },
          info.key,
        ),
      );
      const label = info.isSelf ? undefined : info.assignment?.assignee;
      if (!label) return;
      const returnY = y + height - 2;
      const [start, end, reverse] = ends();
      out.returns.push(
        tagAssignment(
          reply(
            start,
            end,
            returnY,
            label,
            reverse,
            false,
            info.number ? `${info.number}.${info.children + 1}` : undefined,
            info.assignment?.type,
          ),
          info.key,
        ),
      );
      out.maxReturnBottom = Math.max(out.maxReturnBottom, returnY + 46);
    };

    switch (info.kind) {
      case "sync":
      case "async": {
        let fromX = x(info.from);
        const toX = x(info.to);
        const isAsync = info.kind === "async";
        const wrapped = info.isSelf
          ? coordinates.selfCallLines.get(info.key)
          : undefined;
        const height = !info.isSelf
          ? MESSAGE_HEIGHT
          : (isAsync ? ASYNC_SELF_MESSAGE_HEIGHT : SELF_MESSAGE_HEIGHT) +
            ((wrapped?.rows ?? 1) - 1) * SELF_CALL_LINE_HEIGHT;
        const messageY = top + info.note + height - 0.5;
        if (info.senderOccurrenceDepth >= 1 && !info.isSelf)
          fromX = new Anchor2(fromX, info.senderOccurrenceDepth).facingEdge(
            fromX < toX,
          );
        // A target with active occurrences nests the new one inward.
        const nesting =
          (info.targetOccurrenceDepth || (info.targetHasOccurrence ? 1 : 0)) *
          SIDE;
        const toRight = fromX < toX;
        // SVG offsets nested activations from a one-layer wall, regardless of direction.
        const wall = new Anchor2(toX, 1).facingEdge(!toRight) + nesting;
        if (info.isSelf) {
          const call: (typeof out.selfCalls)[number] = {
            x: new Anchor2(
              fromX,
              info.senderOccurrenceDepth,
            ).rightEdgeOfRightWall(),
            y: top + info.note,
            width: isAsync ? 28 : OCCURRENCE_WIDTH,
            height,
            label: info.label,
            arrowStyle: isAsync ? "open" : "solid",
            number: info.number,
            style,
            ...(wrapped && { lines: wrapped.signature }),
            ...(wrapped?.assignee && { assigneeLines: wrapped.assignee }),
            // As the HTML view: `assignee:type =` before the signature.
            ...(!isAsync && info.assignment
              ? { assignee: info.assignment.getText() }
              : {}),
          };
          out.selfCalls.push(tagSource(call, info.key));
        } else {
          const arrowToX = isAsync
            ? new Anchor2(toX, info.targetOccurrenceDepth ?? 0).facingEdge(
                !toRight,
              )
            : wall;
          out.messages.push(
            tagSource(
              arrow(
                fromX,
                arrowToX,
                messageY,
                info.label,
                isAsync ? "open" : "solid",
                info.number,
                style,
              ),
              info.key,
            ),
          );
        }
        if (isAsync) break;
        const assignee = info.isSelf ? undefined : info.assignment?.assignee;
        // Stroke is centered; block returns need the remaining 4px of CSS height.
        activate(
          toX,
          messageY - 1.5,
          info.height -
            height -
            info.note +
            2 +
            info.inner +
            (assignee && info.hasBlock ? 4 : 0),
          () => {
            // SVG endpoints include the lifeline or activation stroke.
            let senderX = fromX;
            if (info.senderOccurrenceDepth === 0)
              senderX += toRight ? LIFELINE_WIDTH + 1 : LIFELINE_WIDTH;
            else if (toRight) senderX += 2;
            return [wall + 1, senderX, toRight];
          },
        );
        break;
      }
      case "creation": {
        const rawFromX = x(info.from);
        const toX = x(info.to);
        const isLTR = rawFromX < toX;
        const depth = info.senderOccurrenceDepth;
        // The arrow starts from the sender's near occurrence edge.
        const fromX =
          depth >= 1 ? rawFromX + (isLTR ? 1 : -1) * depth * SIDE : rawFromX;
        const target = participants.find((p) => p.name === info.to);
        const creationTop = top + info.note;
        const arrowToX =
          info.targetOccurrenceDepth === undefined
            ? toX
            : new Anchor2(toX, info.targetOccurrenceDepth).facingEdge(!isLTR);
        if (target)
          out.creations.push({
            participant: target,
            message: tagSource(
              arrow(
                fromX,
                arrowToX,
                creationTop + PARTICIPANT_VISUAL_HEIGHT / 2,
                info.label,
                "open",
                info.number,
                style,
              ),
              info.key,
            ),
          });
        // -2px matches HTML's Occurrence mt-[-2px].
        const occY =
          creationTop +
          (target ? PARTICIPANT_VISUAL_HEIGHT : CREATION_MESSAGE_HEIGHT) -
          2;
        activate(
          toX,
          occY,
          Math.max(top + info.height - occY, OCCURRENCE_EMPTY_HEIGHT),
          () => {
            // The created lifeline is not shifted by earlier activations.
            const nest = Math.max(depth - 1, 0) * SIDE;
            const sender =
              depth >= 1
                ? rawFromX + nest + (isLTR ? SIDE + 2 : -SIDE)
                : rawFromX;
            const created = isLTR ? toX - SIDE + 1 : toX + SIDE + 1;
            return [created, sender, created > sender];
          },
        );
        break;
      }
      case "fragment": {
        const isRef = info.fragment!.kind === "ref";
        out.fragments.push(
          tagSource(
            fragmentGeometry(
              info,
              top,
              isRef ? 0 : info.note,
              layout,
              coordinates,
            ),
            info.key,
          ),
        );
        // A fragment comment aligns with the fragment's left border; a ref's
        // sits above the box (the HTML view's absolute -top-4).
        if (comment?.text)
          out.comments.push(
            note(
              out.fragments[out.fragments.length - 1].x + 1,
              top + 1 + (isRef ? -18 : 0) + COMMENT_FONT_ASCENT,
              true,
            ),
          );
        break;
      }
      case "return": {
        const rawFromX = x(info.from);
        const rawToX = x(info.to);
        const isReverse = rawToX < rawFromX;
        // Edge to edge between occurrence walls (the HTML Anchor2 arithmetic);
        // +1 is the stroke beyond the fill, LIFELINE_WIDTH the RTL inner edge.
        const from = new Anchor2(rawFromX, info.senderOccurrenceDepth);
        const to = new Anchor2(rawToX, info.targetOccurrenceDepth || 0);
        // A non-self return's comment takes its own row (#721). With it removed,
        // a zero height (4 for a self return) marks the CSS margin collapse
        // (16.5) from the rest (15.5).
        const offset = info.isSelf ? 0 : info.note;
        const collapsed = info.isSelf
          ? info.height - info.note === 4
          : info.height - offset === 0;
        const y = top + (collapsed ? 16.5 : 15.5) + offset;
        out.returns.push(
          tagSource(
            reply(
              isReverse
                ? from.leftEdgeOfRightWall()
                : from.rightEdgeOfRightWall() + 1,
              isReverse
                ? to.rightEdgeOfRightWall() + LIFELINE_WIDTH
                : to.leftEdgeOfRightWall(),
              y,
              info.label,
              isReverse,
              info.isSelf,
              info.number,
            ),
            info.key,
          ),
        );
        // Above a return, the comment starts at the arrow's left end (#721).
        if (comment?.text && !info.isSelf)
          out.comments.push(
            commentAt(
              isReverse ? info.to : info.from,
              isReverse
                ? info.targetOccurrenceDepth || 0
                : info.senderOccurrenceDepth,
            ),
          );
        out.maxReturnBottom = Math.max(
          out.maxReturnBottom,
          y + (collapsed ? 45.5 : 44.5),
        );
        break;
      }
      case "divider":
        out.dividers.push({
          y: top + info.height / 2,
          width: coordinates.getWidth(),
          label: info.label,
          labelWidth: measureSvgFragmentLabelWidth(
            resolveEmojiInText(info.label.replace(/^=+\s*|\s*=+$/g, "").trim()),
          ),
        });
        break;
    }
  }

  // Returns overlap only where an assignment return meets an explicit one.
  out.returns.sort((a, b) => a.y - b.y);
  for (let i = 1; i < out.returns.length; i++) {
    if (out.returns[i].y - out.returns[i - 1].y < 16)
      out.returns[i] = retag(
        { ...out.returns[i], y: out.returns[i - 1].y + 16 },
        out.returns[i],
      );
  }
  // HTML nests an inner occurrence of the same participant in the outer one,
  // SIDE px to the right per level; detect nesting by y-range containment.
  out.occurrences = out.occurrences.map((inner, i) => {
    const depth = out.occurrences.filter(
      (outer, j) =>
        i !== j &&
        outer.participantName === inner.participantName &&
        outer.y <= inner.y &&
        outer.y + outer.height >= inner.y + inner.height,
    ).length;
    return depth ? { ...inner, x: inner.x + depth * SIDE } : inner;
  });
  return out;
}

function fragmentGeometry(
  info: StatementInfo,
  top: number,
  note: number,
  layout: Layout,
  coordinates: Coordinates,
) {
  const fragment = info.fragment!;
  const frame = contextFrame(info.statNode, coordinates);
  const coordinateOf = (stat: any) =>
    layout.coordinates.get(createStatementKey(stat) || "\0");
  const sections: {
    guardKeyword?: string;
    condition?: string;
    y: number;
    height: number;
    conditionWidth?: number;
    contentInsetLeft?: number;
  }[] = [];
  // Incomplete sections without a guard and collapsed sections are hidden.
  const shown = info.collapsed ? [] : fragment.sections.filter(sectionVisible);
  if (shown.length > 1) {
    // A later section starts 8px below where the layout stood before it.
    const ends = info.sectionEnds ?? [];
    let y = top;
    fragment.sections.forEach((section, i) => {
      if (!sectionVisible(section)) return;
      if (section !== shown[0] && ends[i] !== undefined) y = ends[i] + 8;
      sections.push({
        guardKeyword: section.guardKeyword,
        condition: section.condition,
        y,
        height: section !== shown[shown.length - 1] ? 0 : top + info.height - y,
        conditionWidth:
          section.guardKeyword === "catch"
            ? measureSvgFragmentLabelWidth(section.condition ?? "")
            : undefined,
      });
    });
  }
  // Par separators: HTML draws a 1px border-top above each later statement.
  // The renderer skips sections[0] and draws a line at each later section.y.
  const parStatements = fragment.sections[0]?.block?.stat?.() || [];
  if (
    fragment.kind === "par" &&
    !info.collapsed &&
    !sections.length &&
    parStatements.length > 1
  ) {
    sections.push({ y: top, height: 0 });
    for (const stat of parStatements.slice(1)) {
      const inner = coordinateOf(stat);
      if (inner)
        sections.push({
          y: inner.top - 1,
          height: 0,
          contentInsetLeft: frame.border.left + frame.halfLeft,
        });
    }
  }
  // A ref writes only its content, centred right of its label column.
  const ref =
    fragment.kind === "ref"
      ? {
          body:
            (fragment.context as Context<"RefContext">)
              .Content()
              ?.getFormattedText() ?? "",
          bodyLeft: frame.border.left + frame.halfLeft,
        }
      : undefined;
  return {
    kind: fragment.kind,
    headerLabel: fragment.heading,
    label: ref || info.collapsed ? "" : fragment.label || "",
    guardKeyword:
      fragment.kind === "loop" ? fragment.sections[0]?.guardKeyword : undefined,
    labelWidth:
      !ref && fragment.label
        ? measureSvgFragmentLabelWidth(resolveEmojiInText(fragment.label))
        : undefined,
    x: frame.x,
    y: top,
    width:
      frame.left && frame.right
        ? TotalWidth(info.statNode, coordinates, frame)
        : Math.max(FRAGMENT_MIN_WIDTH, coordinates.getWidth()),
    height: info.height,
    // The header sits inside the 1px top border, below any inline comment.
    headerY: top + FRAGMENT_BORDER_WIDTH + note,
    sections,
    number: info.number as string | undefined,
    depth: info.depth,
    ...(info.collapsed && { collapsed: true }),
    ...ref,
  };
}
