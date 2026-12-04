import { fragmentOf } from "@/parser/fragmentOf";
import { invocationLayoutOf } from "@/parser/InvocationLayout";
import { _STARTER_ } from "@/parser/OrderedParticipants";
import { getLocalParticipantNames } from "@/positioning/LocalParticipants";
import {
  ASYNC_SELF_MESSAGE_HEIGHT,
  CREATION_MESSAGE_HEIGHT,
  DEFAULT_LAYOUT_METRICS as metrics,
  FRAGMENT_BORDER_WIDTH,
  FRAGMENT_GUARD_HEIGHT,
  MESSAGE_HEIGHT,
  SELF_MESSAGE_HEIGHT,
} from "./LayoutMetrics";
import { MarkdownMeasurer } from "./MarkdownMeasurer";
import { sectionLayout, SECTION_SEPARATOR_HEIGHT } from "./SectionLayout";
import type { StatementCoordinate } from "./StatementCoordinate";
import type { StatementKind } from "./StatementTypes";

export interface LayoutRuntime {
  participants: string[];
  recordCoordinate: (statement: any, coordinate: StatementCoordinate) => void;
  updateCreationTop: (participant: string, top: number) => void;
}

const comments = new MarkdownMeasurer();
const commentHeight = (node: any) => {
  const text = node?.getComment?.();
  return text ? comments.measure(text) : 0;
};

function leftParticipant(runtime: LayoutRuntime, node: any, origin: string) {
  const local = getLocalParticipantNames(node) || [];
  return (
    runtime.participants.find((name) => local.includes(name)) ||
    local[0] ||
    origin
  );
}

export function layoutBlock(
  runtime: LayoutRuntime,
  block: any,
  origin: string,
  top: number,
  parent?: StatementKind,
): number {
  const statements = block?.stat?.() || [];
  if (!statements.length) return top;
  let cursor = top + metrics.statementMarginY;

  for (const [index, statement] of statements.entries()) {
    if (parent === "par" && index !== 0) cursor++;
    const coordinate = measure(runtime, statement, origin, cursor);
    runtime.recordCoordinate(statement, coordinate);
    cursor = coordinate.top + coordinate.height + metrics.statementMarginY;
  }
  return cursor;
}

function measure(
  runtime: LayoutRuntime,
  stat: any,
  origin: string,
  top: number,
): StatementCoordinate {
  const creation = stat.creation?.();
  const call = creation || stat.message?.();
  if (call) {
    const kind = creation ? "creation" : "sync";
    const owner = call.Owner?.();
    const note = commentHeight(call);
    const { block, assignment } = invocationLayoutOf(call);
    const self =
      !creation && (call.From?.() || _STARTER_) === (owner || _STARTER_);
    if (creation && (owner || origin))
      runtime.updateCreationTop(owner || origin, top + note);
    let end =
      top +
      note +
      (creation
        ? CREATION_MESSAGE_HEIGHT
        : self
          ? SELF_MESSAGE_HEIGHT
          : MESSAGE_HEIGHT);
    // The activation box includes the block border or a minimum empty height.
    end = block
      ? layoutBlock(
          runtime,
          block,
          leftParticipant(runtime, call, origin),
          end,
          kind,
        ) + 2
      : end + 22;
    if (assignment && !self) end += 12;
    return { top, height: end - top, kind };
  }

  const async = stat.asyncMessage?.();
  if (async) {
    const source =
      async.From?.() || async.ProvidedFrom?.() || async.Origin?.() || origin;
    const target =
      async.Owner?.() || async.to?.()?.getFormattedText?.() || source;
    return {
      top,
      height:
        commentHeight(async) +
        (source === target ? ASYNC_SELF_MESSAGE_HEIGHT : MESSAGE_HEIGHT),
      kind: "async",
    };
  }

  const ret = stat.ret?.();
  if (ret) {
    const async = ret.asyncMessage?.();
    const source = async?.From?.() || ret.From?.() || _STARTER_;
    const target =
      async?.to?.()?.getFormattedText?.() || ret.ReturnTo?.() || _STARTER_;
    let end = top + commentHeight(ret);
    if (source === target) end += 20;
    else if (!collapsesReturn(stat)) end += 16;
    return { top, height: end - top, kind: "return" };
  }

  if (stat.divider?.()) return { top, height: 40, kind: "divider" };

  const fragment = fragmentOf(stat);
  if (!fragment) return { top, height: 0, kind: "empty" };
  const { kind, context, sections } = fragment;
  const note = commentHeight(context);
  if (kind === "ref") {
    return {
      top,
      height:
        note + metrics.fragmentHeaderHeight + metrics.fragmentPaddingBottom,
      kind,
    };
  }

  let end = top + FRAGMENT_BORDER_WIDTH + metrics.fragmentHeaderHeight + note;
  const left = leftParticipant(runtime, context, origin);
  if (kind === "alt" || kind === "tcf") {
    for (const section of sections) {
      const layout = sectionLayout(kind, section);
      if (!layout.visible) continue;
      end +=
        layout.guardHeight + (layout.separated ? SECTION_SEPARATOR_HEIGHT : 0);
      end = layoutBlock(runtime, section.block, left, end);
    }
  } else {
    const [section] = sections;
    if (section.conditionContext) end += FRAGMENT_GUARD_HEIGHT;
    end = layoutBlock(runtime, section.block, left, end, kind);
  }
  end += metrics.fragmentPaddingBottom + FRAGMENT_BORDER_WIDTH;
  return { top, height: end - top, kind };
}

// The final return in a block nested in an occurrence has a collapsing CSS margin.
function collapsesReturn(stat: any) {
  const block = stat.parentCtx;
  const siblings = block?.stat?.() || [];
  if (siblings[siblings.length - 1] !== stat) return false;
  for (let ctx = block?.parentCtx; ctx; ctx = ctx.parentCtx) {
    if (
      typeof ctx.messageBody === "function" ||
      typeof ctx.creationBody === "function"
    )
      return true;
  }
  return false;
}
