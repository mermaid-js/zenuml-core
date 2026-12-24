import {
  FRAGMENT_MIN_WIDTH,
  FRAGMENT_PADDING_X,
  FRAME_TAB_CUT,
} from "./Constants";
import { fragmentGuardKeyword, fragmentGuardWidth } from "./FragmentGuardWidth";
import type { Coordinates } from "./Coordinates";
import FrameBuilder from "@/parser/FrameBuilder";
import { contextFrame } from "./ContextFrame";
import Comment from "@/components/Comment/Comment";
import { measureCommentWidth } from "@/svg/components/comment";
import { dividerWidth } from "@/svg/components/divider";
import { measureTextWithFont } from "./WidthProviderFunc";

export const fragmentHeaderLabel = (kind: string): string => {
  const labels: Record<string, string> = {
    alt: "Alt",
    loop: "Loop",
    opt: "Opt",
    par: "Par",
    critical: "Critical",
    section: "Section",
    tcf: "Try",
    ref: "Ref",
  };
  return labels[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1);
};

export const fragmentTabWidth = (label: string, numberInset: number) =>
  26 +
  numberInset +
  measureTextWithFont(label, "14px", "all-small-caps") +
  4 +
  FRAME_TAB_CUT;

// The two frame borders and the space a DOM collapse control needs past the tab.
export const fragmentHeaderWidth = (label: string, number?: string) =>
  Math.ceil(
    fragmentTabWidth(
      label,
      number ? measureTextWithFont(number, "12px") + 14 : 0,
    ),
  ) + 22;

/** Intrinsic label width, excluding each renderer's enclosing border/inset. */
export function fragmentLabelMinimum(
  kind: string,
  heading: string,
  number: string | undefined,
  condition: string | undefined,
  keyword: string | undefined,
  sections: readonly { guardKeyword?: string; condition?: string }[],
) {
  let width = fragmentHeaderWidth(heading, number);
  if (condition)
    width = Math.max(
      width,
      fragmentGuardWidth(condition, fragmentGuardKeyword(kind, keyword)),
    );
  if (kind === "alt") {
    for (const section of sections) {
      if (section.guardKeyword) {
        width = Math.max(
          width,
          fragmentGuardWidth(section.condition ?? "", section.guardKeyword),
        );
      }
    }
  }
  return width;
}

/** Minimum span of a fragment, including the titles and guards of its descendants. */
export const fragmentMinimumWidth = (
  own: import("@/svg/walkStatements").StatementInfo,
  infos: readonly import("@/svg/walkStatements").StatementInfo[],
  coordinates: Coordinates,
  enableNumbering: boolean,
  headerLabel = own.fragment?.heading ??
    fragmentHeaderLabel(own.fragment?.kind ?? ""),
  headerNumber = own.number,
) => {
  const participants = coordinates.orderedParticipantNames();
  const builder = new FrameBuilder(participants);
  const leftEdge = (info: import("@/svg/walkStatements").StatementInfo) => {
    const frame = contextFrame(info.statNode, coordinates, builder);
    return frame.left ? frame.x : 0;
  };
  const ownLeft = leftEdge(own);
  let width = FRAGMENT_MIN_WIDTH;
  for (const info of infos) {
    const fragment = info.fragment;
    if (info !== own && !info.number?.startsWith(`${own.number}.`)) continue;
    if (info.kind === "divider") {
      const widthNeeded = dividerWidth(info.label);
      if (widthNeeded > coordinates.getWidth())
        width = Math.max(width, widthNeeded + 16);
    }
    if (!fragment) continue;
    const number = headerNumber
      ? headerNumber + info.number!.slice(own.number!.length)
      : undefined;
    const inset =
      info === own
        ? 0
        : leftEdge(info) -
          ownLeft +
          (info.depth - own.depth) * FRAGMENT_PADDING_X;
    const minimum = fragmentLabelMinimum(
      fragment.kind,
      info === own
        ? headerLabel
        : (fragment.heading ?? fragmentHeaderLabel(fragment.kind)),
      enableNumbering ? number : undefined,
      fragment.label,
      fragment.sections[0]?.guardKeyword,
      fragment.sections,
    );
    const comment = info.comment ? new Comment(info.comment).text : "";
    const commentWidth = comment ? measureCommentWidth(comment) + 5 : 0;
    width = Math.max(width, Math.max(minimum, commentWidth) + inset);
  }
  return width;
};
