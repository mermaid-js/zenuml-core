import { statementScene } from "@/parser/statementScene";
/**
 * One walk of the parse tree: statement metadata (from, to, label, number,
 * activation depths) plus the vertical layout both the native SVG and the
 * DOM's created lifelines read. The layout follows the HTML renderer's CSS
 * flow; `adjust` and `inner` add the return gaps that flow includes.
 */
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { invocationLayoutOf } from "@/parser/InvocationLayout";
import type { Assignment } from "@/parser/Messages/Assignment";
import { _STARTER_, OrderedParticipants } from "@/parser/OrderedParticipants";
import { AllMessages } from "@/parser/MessageCollector";
import { getLocalParticipantNames } from "@/positioning/LocalParticipants";
import { type FragmentView } from "@/parser/fragmentOf";
import { lexComment } from "@/parser/commentMarkdown";
import Comment from "@/components/Comment/Comment";
import type { RootContextNode, BlockNode, StatNode } from "@/parser/AntlrTypes";

export const MESSAGE_HEIGHT = 16;
export const SELF_MESSAGE_HEIGHT = 30;
export const ASYNC_SELF_MESSAGE_HEIGHT = 44;
export const CREATION_MESSAGE_HEIGHT = 40;
export const COMMENT_LINE_HEIGHT = 20;
export const FRAGMENT_BORDER_WIDTH = 1;
export const FRAGMENT_GUARD_HEIGHT = 28;
export const FRAGMENT_HEADER_HEIGHT = 25;
export const SECTION_SEPARATOR_HEIGHT = 9;
const STATEMENT_MARGIN = 16; // .statement-container .my-4
const FRAGMENT_PADDING_BOTTOM = 10;
const RETURN_HEIGHT = 16;

/** Guard row height of a visible alt or try/catch section. */
export const sectionGuardHeight = (kind: string, keyword?: string) =>
  keyword === "try" ? 0 : kind === "alt" ? FRAGMENT_GUARD_HEIGHT : 20;

/** An alt/tcf section is drawn when it has a block or a guard of its own. */
export const sectionVisible = (section: FragmentView["sections"][number]) =>
  Boolean(section.block) ||
  (section.guardKeyword !== "else" && section.guardKeyword !== "finally");

export interface StatementInfo {
  key: string;
  kind: "sync" | "async" | "creation" | "return" | "divider" | "fragment";
  from: string;
  to: string;
  label: string;
  isSelf: boolean;
  /** Whether this statement has a block body (creates an occurrence on the target) */
  hasBlock: boolean;
  assignment?: Assignment;
  fragment?: FragmentView;
  /** Inline comment text (e.g. // String line) */
  comment?: string;
  statNode?: StatNode;
  /** Active occurrences on the sender (0 = none) */
  senderOccurrenceDepth: number;
  targetHasOccurrence?: boolean;
  targetOccurrenceDepth?: number;
  /** Sequence number (e.g. "1", "2.1") */
  number: string;
  /** Nesting depth (0 = root block) */
  depth: number;
  parentBlockKind?: "sync" | "creation" | null;
  top: number;
  height: number;
  /** Return gaps above this statement that the CSS flow adds. */
  adjust: number;
  /** Return gaps inside this statement's block. */
  inner: number;
  /** Highest direct child ordinal of this statement's block. */
  children: number;
}

export interface Layout {
  infos: StatementInfo[];
  coordinates: Map<string, { top: number; height: number }>;
  creationTops: Map<string, number>;
  totalHeight: number;
}

interface Debt {
  owner?: StatementInfo;
  total: number;
  direct: number;
  shift: number;
}

const debt = (owner?: StatementInfo): Debt => ({
  owner,
  total: 0,
  direct: 0,
  shift: 0,
});

export const commentHeight = (node: any) => {
  const text: string | undefined = node?.getComment?.();
  if (!text?.trim() || !lexComment(new Comment(text).text ?? "").length)
    return 0;
  return text.trim().split("\n").length * COMMENT_LINE_HEIGHT;
};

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

class Walk {
  readonly infos: StatementInfo[] = [];
  readonly coordinates = new Map<string, { top: number; height: number }>();
  readonly creationTops = new Map<string, number>();
  private readonly debts = [debt()];
  constructor(private readonly participants: string[]) {}

  private leftParticipant(node: any, origin: string) {
    const local = getLocalParticipantNames(node) || [];
    return (
      this.participants.find((n) => local.includes(n)) || local[0] || origin
    );
  }

  /** Lays out a block; `origin` is the walk's sender, `place` the layout's. */
  block(
    block: BlockNode | undefined,
    origin: string,
    place: string,
    top: number,
    active: Map<string, number>,
    parentNumber: string,
    depth: number,
    parentKind: "sync" | "creation" | null,
    offset = 0,
    par = false,
  ): number {
    const statements = block?.stat?.() || [];
    if (!statements.length) return top;
    let cursor = top + STATEMENT_MARGIN;
    let ordinal = offset;
    for (const [index, stat] of statements.entries()) {
      if (par && index !== 0) cursor++;
      const key = createStatementKey(stat);
      const number = key
        ? parentNumber
          ? `${parentNumber}.${++ordinal}`
          : String(++ordinal)
        : "";
      const height = this.statement(
        stat,
        key,
        number,
        origin,
        place,
        cursor,
        active,
        depth,
        parentKind,
      );
      this.coordinates.set(key, { top: cursor, height });
      cursor += height + STATEMENT_MARGIN;
    }
    return cursor;
  }

  private statement(
    stat: StatNode,
    key: string,
    number: string,
    origin: string,
    place: string,
    top: number,
    active: Map<string, number>,
    depth: number,
    parentKind: "sync" | "creation" | null,
  ): number {
    const scene = statementScene(stat);
    const depthAt = (participant: string) => active.get(participant) || 0;
    if (scene.kind === "empty") return 0;
    if (!key) {
      // Statements without a source range are laid out but not walked.
      const saved = this.debts.map((d) => ({ ...d }));
      const count = this.infos.length;
      const height = this.statement(
        stat,
        "-",
        number,
        origin,
        place,
        top,
        active,
        depth,
        parentKind,
      );
      this.infos.length = count;
      this.debts.length = saved.length;
      saved.forEach((d, i) => Object.assign(this.debts[i], d));
      return height;
    }
    const debts = this.debts;
    while (debts.length <= depth) debts.push(debt());
    const info = {
      key,
      number,
      depth,
      comment: stat.getComment?.() || "",
      hasBlock: false,
      isSelf: false,
      top,
      height: 0,
      adjust: debts.reduce((sum, d) => sum + d.total + d.shift, 0),
      inner: 0,
      children: 0,
    } as StatementInfo;
    this.infos.push(info);
    if (scene.kind === "fragment")
      return (info.height = this.fragment(
        info,
        stat,
        scene.fragment,
        origin,
        place,
        top,
        active,
        depth,
      ));
    const { kind, context } = scene;
    const note = commentHeight(context);
    let from = "";
    let to = "";
    let label = "";
    let height = 0;
    switch (kind) {
      case "sync":
      case "creation": {
        from = context.From?.() || origin;
        to = context.Owner?.() || (kind === "sync" ? _STARTER_ : "");
        label =
          context.SignatureText?.() || (kind === "creation" ? "«create»" : "");
        const { block, assignment } = invocationLayoutOf(context);
        const creation = kind === "creation";
        const owner = context.Owner?.();
        const self =
          !creation && (context.From?.() || _STARTER_) === (owner || _STARTER_);
        if (creation && (owner || place))
          this.creationTops.set(owner || place, top + note - 8);
        Object.assign(info, {
          kind,
          from,
          to,
          statNode: stat,
          assignment,
          hasBlock: Boolean(block),
          parentBlockKind: parentKind,
        });
        info.isSelf = !creation && from === to;
        info.senderOccurrenceDepth = depthAt(from);
        info.targetHasOccurrence = active.has(to);
        if (kind === "sync") info.targetOccurrenceDepth = depthAt(to);
        let end =
          top +
          note +
          (creation
            ? CREATION_MESSAGE_HEIGHT
            : self
              ? SELF_MESSAGE_HEIGHT
              : MESSAGE_HEIGHT);
        if (block) {
          const blockDebt = debt(info);
          debts.push(blockDebt);
          const before = this.infos.length;
          const inner = new Map(active).set(to, depthAt(to) + 1);
          end =
            this.block(
              block,
              to || origin,
              this.leftParticipant(context, place),
              end,
              inner,
              number,
              depth + 1,
              kind,
            ) + 2;
          for (const child of this.infos.slice(before))
            if (
              child.depth === depth + 1 &&
              child.number.startsWith(number + ".")
            )
              info.children = Math.max(
                info.children,
                +child.number.slice(number.length + 1),
              );
          this.close(blockDebt);
        } else end += 22;
        if (assignment && !self) end += 12;
        height = end - top;
        break;
      }
      case "async": {
        from =
          context.From?.() ||
          context.ProvidedFrom?.() ||
          context.Origin?.() ||
          origin;
        to = context.Owner?.() || context.to?.()?.getFormattedText?.() || from;
        label =
          context.content?.()?.getText?.() || context.SignatureText?.() || "";
        const source =
          context.From?.() ||
          context.ProvidedFrom?.() ||
          context.Origin?.() ||
          place;
        const target =
          context.Owner?.() || context.to?.()?.getFormattedText?.() || source;
        Object.assign(info, {
          kind,
          from,
          to,
          isSelf: from === to,
          senderOccurrenceDepth: depthAt(from),
          targetHasOccurrence: active.has(to),
        });
        height =
          note +
          (source === target ? ASYNC_SELF_MESSAGE_HEIGHT : MESSAGE_HEIGHT);
        break;
      }
      case "return": {
        const reply = context.asyncMessage?.();
        from = reply?.From?.() || context.From?.() || origin;
        to =
          reply?.to?.()?.getFormattedText?.() ||
          context.ReturnTo?.() ||
          _STARTER_;
        label = context.SignatureText?.() || "";
        const source = reply?.From?.() || context.From?.() || _STARTER_;
        height = note + (source === to ? 20 : collapsesReturn(stat) ? 0 : 16);
        Object.assign(info, {
          kind,
          from,
          to,
          isSelf: from === to,
          senderOccurrenceDepth: depthAt(from),
          targetOccurrenceDepth: depthAt(to),
          parentBlockKind: parentKind,
        });
        const block = debts[depth];
        if (!info.isSelf && !(height > 0)) {
          // The first shifted sync return changes the gap from 15 to 16px.
          if (!block.direct && info.adjust && parentKind === "sync")
            block.shift++;
          block.direct += RETURN_HEIGHT;
          block.total += RETURN_HEIGHT;
        }
        break;
      }
      case "divider":
        label = context.getFormattedText?.() || context.getText?.() || "";
        Object.assign(info, { kind, from, to, senderOccurrenceDepth: 0 });
        height = 40;
        break;
    }
    info.label = label.trim();
    info.height = height;
    return height;
  }

  private close(block: Debt) {
    while (this.debts.length && this.debts.pop() !== block);
    const { owner, total, direct } = block;
    const inner = total - direct + Math.max(direct - RETURN_HEIGHT, 0);
    owner!.inner = Math.max(inner, 0);
    if (owner!.kind === "sync") {
      this.debts[this.debts.length - 1].total +=
        inner + (owner!.assignment && !owner!.isSelf ? 4 : 0);
    }
  }

  private fragment(
    info: StatementInfo,
    stat: StatNode,
    view: FragmentView,
    origin: string,
    place: string,
    top: number,
    active: Map<string, number>,
    depth: number,
  ): number {
    const { kind, context, sections } = view;
    Object.assign(info, {
      kind: "fragment",
      from: origin,
      to: "",
      label: view.label,
      fragment: view,
      statNode: stat,
      senderOccurrenceDepth: active.get(origin) || 0,
    });
    const note = commentHeight(context);
    if (kind === "ref")
      return note + FRAGMENT_HEADER_HEIGHT + FRAGMENT_PADDING_BOTTOM;
    const multi = kind === "alt" || kind === "tcf";
    const left = this.leftParticipant(context, place);
    let end = top + FRAGMENT_BORDER_WIDTH + FRAGMENT_HEADER_HEIGHT + note;
    let offset = 0;
    for (const section of multi ? sections : sections.slice(0, 1)) {
      const statements = section.block?.stat?.() || [];
      const sectionDebt = this.debts[depth + 1];
      if (
        !section.isLeading &&
        sectionDebt &&
        statements.some(
          (s: StatNode) =>
            createStatementKey(s) && statementScene(s).kind !== "empty",
        )
      ) {
        sectionDebt.total = 0;
        sectionDebt.direct = 0;
      }
      if (multi) {
        if (!sectionVisible(section)) continue;
        end +=
          sectionGuardHeight(kind, section.guardKeyword) +
          (section.isLeading ? 0 : SECTION_SEPARATOR_HEIGHT);
      } else if (section.conditionContext) end += FRAGMENT_GUARD_HEIGHT;
      end = this.block(
        section.block,
        origin,
        left,
        end,
        active,
        info.number,
        depth + 1,
        null,
        offset,
        kind === "par",
      );
      offset += statements.filter(
        (s: StatNode) => !!createStatementKey(s),
      ).length;
    }
    // A fragment's inner return gaps do not carry past it.
    this.debts.length = depth + 1;
    return end + FRAGMENT_PADDING_BOTTOM + FRAGMENT_BORDER_WIDTH - top;
  }
}

const layouts = new WeakMap<object, Layout>();

/** The layout of a parse tree, computed once; the result must not be changed. */
export function layoutOf(
  rootContext: RootContextNode | null | undefined,
): Layout {
  const empty = {
    infos: [],
    coordinates: new Map(),
    creationTops: new Map(),
    totalHeight: 56,
  };
  if (!rootContext) return empty;
  let layout = layouts.get(rootContext);
  if (!layout) {
    const block = (rootContext as any)?.block?.() ?? rootContext;
    const messages = AllMessages(rootContext);
    const origin = messages[0]?.from || _STARTER_;
    const walk = new Walk(OrderedParticipants(rootContext).map((p) => p.name));
    const totalHeight = walk.block(
      block,
      _STARTER_,
      origin,
      56,
      new Map(),
      "",
      0,
      null,
    );
    layout = {
      infos: walk.infos,
      coordinates: walk.coordinates,
      creationTops: walk.creationTops,
      totalHeight,
    };
    layouts.set(rootContext, layout);
  }
  return layout;
}

export const statementInfosOf = (
  rootContext: RootContextNode | null | undefined,
): readonly StatementInfo[] => layoutOf(rootContext).infos;
