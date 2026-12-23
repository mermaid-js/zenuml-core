import { statementScene } from "@/parser/statementScene";
/**
 * One walk of the parse tree: statement metadata (from, to, label, number,
 * activation depths) plus the vertical layout both the native SVG and the
 * DOM's created lifelines read. The layout follows the HTML renderer's CSS
 * flow; `adjust` and `inner` add the return gaps that flow includes.
 */
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { invocationLayoutOf } from "@/parser/InvocationLayout";
import { _STARTER_, OrderedParticipants } from "@/parser/OrderedParticipants";
import { AllMessages } from "@/parser/ToCollector";
import { getLocalParticipantNames } from "@/positioning/LocalParticipants";
import { SELF_CALL_LINE_HEIGHT } from "@/positioning/Constants";
import type { WrappedSelfCall } from "@/positioning/wrapSelfCallLabel";
import { type FragmentView } from "@/parser/fragmentOf";
import { lexComment } from "@/parser/commentMarkdown";
import Comment from "@/components/Comment/Comment";
import { richCommentLines } from "./components/comment";
import { isContext, type Assignment } from "@/parser/semantics";
import type {
  BlockNode,
  RootContextNode,
  RuleContext,
  StatNode,
} from "@/parser/AntlrTypes";

export const MESSAGE_HEIGHT = 16;
/** A sync self-call's label and arrow; its occurrence starts 1px lower. */
export const SELF_MESSAGE_HEIGHT = 31;
export const ASYNC_SELF_MESSAGE_HEIGHT = 44;
export const CREATION_MESSAGE_HEIGHT = 40;
export const COMMENT_LINE_HEIGHT = 20;
export const FRAGMENT_BORDER_WIDTH = 1;
export const FRAGMENT_GUARD_HEIGHT = 28;
export const FRAGMENT_HEADER_HEIGHT = 25;
export const SECTION_SEPARATOR_HEIGHT = 9;
const STATEMENT_MARGIN = 16; // .statement-container .my-4
const FRAGMENT_PADDING_BOTTOM = 10;
/** A ref box: 1px borders, py-4, the label's mt-3 and mb-2, a 20px line. */
export const REF_HEIGHT = 74;
const RETURN_HEIGHT = 16;

/** Guard row height of a visible alt or try/catch section. */
export const sectionGuardHeight = (kind: string, keyword?: string) =>
  keyword === "try" ? 0 : kind === "alt" ? FRAGMENT_GUARD_HEIGHT : 20;

/** An alt/tcf section is drawn when it has braces or a guard of its own. */
export const sectionVisible = (section: FragmentView["sections"][number]) =>
  Boolean(section.block) ||
  section.context.braceBlock()?.start?.text === "{" ||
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
  /** Height of the comment's rows above the statement. */
  note: number;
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
  /** Where the layout stood before each visible alt or tcf section. */
  sectionEnds?: number[];
  /** A fragment or call the viewer collapsed (view-only, ADR 0002). */
  collapsed?: boolean;
}

export interface Layout {
  infos: StatementInfo[];
  coordinates: Map<string, { top: number; height: number }>;
  /** Where created participants start: centred on the «create» arrow. */
  creationTops: Map<string, number>;
  /** The statement that draws each created participant's box: the first one. */
  creators: Map<string, string>;
  totalHeight: number;
}

/** Return gaps the CSS flow adds, owed by one block. */
class Debt {
  total = 0;
  direct = 0;
  shift = 0;
  constructor(readonly owner?: StatementInfo) {}
}

/** One line per source line, or per rendered line of a rich Markdown comment. */
export const commentHeight = (node: any) => {
  const text: string | undefined = node?.getComment?.();
  const body = text?.trim() ? (new Comment(text).text ?? "") : "";
  if (!lexComment(body).length) return 0;
  const lines =
    richCommentLines(body)?.length ?? text!.trim().split("\n").length;
  return lines * COMMENT_LINE_HEIGHT;
};

// The final return in a block nested in an occurrence has a collapsing CSS margin.
function collapsesReturn(stat: StatNode) {
  const block = stat.parentCtx;
  const siblings = isContext(block, "BlockContext") ? block.stat() : [];
  if (siblings[siblings.length - 1] !== stat) return false;
  for (let ctx = block?.parentCtx; ctx; ctx = ctx.parentCtx) {
    if (
      ("messageBody" in ctx && typeof ctx.messageBody === "function") ||
      ("creationBody" in ctx && typeof ctx.creationBody === "function")
    )
      return true;
  }
  return false;
}

/** Where a block sits: the walk's sender, the layout's, and the activations. */
interface Scope {
  origin: string;
  place: string;
  active: Map<string, number>;
  number: string;
  depth: number;
  kind: "sync" | "creation" | null;
  /** The block of a collapsed call: only its returns are drawn. */
  hidden?: boolean;
}

type SelfCallLines = ReadonlyMap<string, WrappedSelfCall>;

class Walk {
  readonly infos: StatementInfo[] = [];
  readonly coordinates = new Map<string, { top: number; height: number }>();
  readonly creationTops = new Map<string, number>();
  readonly creators = new Map<string, string>();
  private readonly debts = [new Debt()];
  /** Highest numbered non-empty statement of the last block laid out. */
  private last = 0;
  constructor(
    private readonly participants: string[],
    private readonly collapsed: ReadonlySet<string>,
    private readonly selfCallLines?: SelfCallLines,
    /** The expanded layout's creators, when some statements are collapsed. */
    private readonly expandedCreators?: ReadonlyMap<string, string>,
  ) {}

  /** What a self-call's label adds to its height when it wraps. */
  private wrappedHeight(key: string) {
    const rows = this.selfCallLines?.get(key)?.rows ?? 1;
    return (rows - 1) * SELF_CALL_LINE_HEIGHT;
  }

  private leftParticipant(node: RuleContext, origin: string) {
    const local = getLocalParticipantNames(node) || [];
    return (
      this.participants.find((n) => local.includes(n)) || local[0] || origin
    );
  }

  block(
    block: BlockNode | undefined,
    scope: Scope,
    top: number,
    offset = 0,
    par = false,
  ): number {
    const statements = block?.stat?.() || [];
    let last = 0;
    let cursor = top + STATEMENT_MARGIN;
    for (const [index, stat] of statements.entries()) {
      if (par && index !== 0) cursor++;
      const key = createStatementKey(stat);
      const ordinal = key ? ++offset : 0;
      const number = !key
        ? ""
        : scope.number
          ? `${scope.number}.${ordinal}`
          : `${ordinal}`;
      if (key && statementScene(stat).kind !== "empty") last = ordinal;
      // A collapsed call hides its statements but keeps their margins, as
      // the HTML view's hidden statement containers do.
      if (scope.hidden && statementScene(stat).kind !== "return") {
        this.coordinates.set(key, { top: cursor, height: 0 });
        cursor += STATEMENT_MARGIN;
        continue;
      }
      const firstInfo = this.infos.length;
      const height = this.statement(stat, key, number, scope, cursor);
      const info = this.infos[firstInfo];
      this.coordinates.set(key, { top: cursor + (info?.adjust ?? 0), height });
      cursor += height + STATEMENT_MARGIN;
    }
    this.last = last;
    return statements.length ? cursor : top;
  }

  private get adjustment() {
    return this.debts.reduce((sum, debt) => sum + debt.total + debt.shift, 0);
  }

  private statement(
    stat: StatNode,
    key: string,
    number: string,
    scope: Scope,
    top: number,
  ): number {
    const { origin, place, active, depth } = scope;
    const scene = statementScene(stat);
    const depthAt = (participant: string) => active.get(participant) || 0;
    // Do not invent a Loop for a recovery artifact such as a stray icon.
    // The HTML renderer also omits these unrecognized statements (#367).
    if (scene.kind === "empty") return 0;
    const debts = this.debts;
    while (debts.length <= depth) debts.push(new Debt());
    const info = {
      key,
      number,
      depth,
      // A divider draws no comment, as in the HTML view.
      comment: scene.kind === "divider" ? "" : stat.getComment?.() || "",
      hasBlock: false,
      isSelf: false,
      top,
      adjust: this.adjustment,
      inner: 0,
      note: 0,
      children: 0,
      label: "",
      from: "",
      to: "",
      senderOccurrenceDepth: 0,
    } as StatementInfo;
    this.infos.push(info);
    if (scene.kind === "fragment")
      return (info.height = this.fragment(info, stat, scene.fragment, scope));
    const { kind, context } = scene;
    const note = (info.note = commentHeight(context));
    const from = (info.from =
      kind === "divider"
        ? ""
        : kind === "return"
          ? context.asyncMessage?.()?.From?.() || context.From?.() || origin
          : context.From?.() ||
            (kind === "async" &&
              (context.ProvidedFrom?.() || context.Origin?.())) ||
            origin);
    info.to =
      kind === "sync" || kind === "creation"
        ? context.Owner?.() || (kind === "sync" ? _STARTER_ : "")
        : kind === "async"
          ? context.Owner?.() || context.to?.()?.getFormattedText?.() || from
          : kind === "return"
            ? context.asyncMessage?.()?.to?.()?.getFormattedText?.() ||
              context.ReturnTo?.() ||
              _STARTER_
            : "";
    const label =
      kind === "divider"
        ? context.getFormattedText?.() || context.getText?.()
        : kind === "async"
          ? context.content?.()?.getText?.() || context.SignatureText?.()
          : context.SignatureText?.() ||
            (kind === "creation" ? "«create»" : "");
    info.label = (label || "").trim();
    info.kind = kind;
    info.isSelf = kind !== "creation" && kind !== "divider" && from === info.to;
    if (kind !== "divider") info.senderOccurrenceDepth = depthAt(from);
    if (kind !== "return" && kind !== "divider")
      info.targetHasOccurrence = active.has(info.to);
    if (kind === "sync" || kind === "async" || kind === "return")
      info.targetOccurrenceDepth = depthAt(info.to);
    if (kind === "sync" || kind === "creation" || kind === "return")
      info.parentBlockKind = scope.kind;
    switch (kind) {
      case "sync":
      case "creation": {
        const { block, assignment } = invocationLayoutOf(context);
        const owner = context.Owner?.();
        const creation = kind === "creation";
        const self =
          !creation && (context.From?.() || _STARTER_) === (owner || _STARTER_);
        const created = owner || place;
        if (creation && created) {
          const creator =
            this.expandedCreators?.get(created) ??
            this.creators.get(created) ??
            key;
          if (creator === key) {
            this.creators.set(created, key);
            this.creationTops.set(created, top + note - 8);
          } else {
            // The box is already drawn: the arrow ends on the lifeline or on
            // the activation open there, as a message's does.
            info.targetOccurrenceDepth = depthAt(created);
          }
        }
        Object.assign(info, {
          statNode: stat,
          assignment,
          hasBlock: Boolean(block),
          collapsed: Boolean(block) && this.collapsed.has(key),
        });
        let end =
          top +
          note +
          (creation
            ? CREATION_MESSAGE_HEIGHT
            : self
              ? SELF_MESSAGE_HEIGHT + this.wrappedHeight(key)
              : MESSAGE_HEIGHT);
        if (block) {
          const blockDebt = new Debt(info);
          debts.push(blockDebt);
          const inner = {
            origin: info.to || origin,
            place: this.leftParticipant(context, place),
            active: new Map(active).set(info.to, depthAt(info.to) + 1),
            number,
            depth: depth + 1,
            kind,
            hidden: info.collapsed,
          };
          end = this.block(block, inner, end) + 2;
          info.children = this.last;
          this.close(blockDebt);
        } else end += 22;
        if (assignment && !self) end += 12;
        // An assigned creation with a block is 4px taller in the HTML view.
        if (assignment && creation && block) end += 4;
        info.height = end - top;
        break;
      }
      case "async": {
        const source =
          context.From?.() ||
          context.ProvidedFrom?.() ||
          context.Origin?.() ||
          place;
        const target =
          context.Owner?.() || context.to?.()?.getFormattedText?.() || source;
        info.height =
          note +
          (source === target
            ? ASYNC_SELF_MESSAGE_HEIGHT + this.wrappedHeight(key)
            : MESSAGE_HEIGHT);
        break;
      }
      case "return": {
        // A comment above a non-self return takes a separate row (#721).
        const source =
          context.asyncMessage?.()?.From?.() || context.From?.() || _STARTER_;
        const collapses = collapsesReturn(stat);
        // A self return closing an occurrence collapses too (MessageLayer.scss).
        const selfCollapse = source === info.to && collapses ? 16 : 0;
        info.height =
          note + (source === info.to ? 20 - selfCollapse : collapses ? 0 : 16);
        const block = debts[depth];
        if (!info.isSelf && !(info.height > 0)) {
          // The first shifted sync return changes the gap from 15 to 16px.
          if (!block.direct && info.adjust && scope.kind === "sync")
            block.shift++;
          block.direct += RETURN_HEIGHT;
          block.total += RETURN_HEIGHT;
        }
        break;
      }
      case "divider":
        info.height = 40;
        break;
    }
    return info.height;
  }

  private close(block: Debt) {
    while (this.debts.length && this.debts.pop() !== block);
    const { owner, total, direct } = block;
    // Child debt grows the parent activation. Only direct returns after the
    // first extend it because the positioning engine budgets the first one.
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
    scope: Scope,
  ): number {
    const { kind, context, sections } = view;
    const { origin, depth } = scope;
    Object.assign(info, {
      kind: "fragment",
      from: origin,
      label: view.label,
      fragment: view,
      statNode: stat,
      senderOccurrenceDepth: scope.active.get(origin) || 0,
    });
    const note = (info.note = commentHeight(context));
    // The HTML view draws a ref's comment absolutely, above the box.
    if (kind === "ref") return REF_HEIGHT;
    const multi = kind === "alt" || kind === "tcf";
    const inner = {
      ...scope,
      place: this.leftParticipant(context, scope.place),
      number: info.number,
      depth: depth + 1,
      kind: null,
    };
    let end = info.top + FRAGMENT_BORDER_WIDTH + FRAGMENT_HEADER_HEIGHT + note;
    let offset = 0;
    info.sectionEnds = [];
    // A collapsed fragment keeps its comment and header only.
    if (this.collapsed.has(info.key)) {
      info.collapsed = true;
      return end + FRAGMENT_PADDING_BOTTOM + FRAGMENT_BORDER_WIDTH - info.top;
    }
    for (const [index, section] of (multi
      ? sections
      : sections.slice(0, 1)
    ).entries()) {
      const statements = section.block?.stat?.() || [];
      if (multi) info.sectionEnds[index] = end + info.adjust;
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
      end = this.block(section.block, inner, end, offset, kind === "par");
      offset += statements.filter(
        (s: StatNode) => !!createStatementKey(s),
      ).length;
    }
    // A fragment's inner return gaps do not carry past it.
    this.debts.length = depth + 1;
    return end + FRAGMENT_PADDING_BOTTOM + FRAGMENT_BORDER_WIDTH - info.top;
  }
}

/** What the SVG view lays out differently from native output (all off there). */
export interface LayoutOptions {
  /**
   * The space the HTML view's editing mode opens above the first root
   * statement for its insert handle.
   */
  firstGapClearance?: number;
  /** Statement keys of the fragments and calls the viewer collapsed. */
  collapsed?: ReadonlySet<string>;
  /** Wrapped self-call labels (`Coordinates.selfCallLines`): they are taller. */
  selfCallLines?: SelfCallLines;
}

const layouts = new WeakMap<object, Map<string, Layout>>();
const noKeys: ReadonlySet<string> = new Set();

/** The layout of a parse tree, computed once; the result must not be changed. */
export function layoutOf(
  rootContext: RootContextNode | BlockNode | null | undefined,
  options: LayoutOptions = {},
): Layout {
  const firstGapClearance = options.firstGapClearance ?? 0;
  const collapsed = options.collapsed ?? noKeys;
  const { selfCallLines } = options;
  const wrapped = [...(selfCallLines ?? [])].map(
    ([key, { rows }]) => `${key}:${rows}`,
  );
  const cacheKey = `${firstGapClearance}|${[...collapsed].sort().join(",")}|${wrapped.join(",")}`;
  const empty = {
    infos: [],
    coordinates: new Map(),
    creationTops: new Map(),
    creators: new Map(),
    totalHeight: 56,
  };
  if (!rootContext) return empty;
  let cached = layouts.get(rootContext);
  if (!cached) layouts.set(rootContext, (cached = new Map()));
  let layout = cached.get(cacheKey);
  if (!layout) {
    const block = "block" in rootContext ? rootContext.block?.() : rootContext;
    const clearance = block?.stat?.()?.length ? firstGapClearance : 0;
    const origin = AllMessages(rootContext)[0]?.from || _STARTER_;
    const expanded = collapsed.size
      ? layoutOf(rootContext, { firstGapClearance, selfCallLines })
      : undefined;
    const walk = new Walk(
      OrderedParticipants(rootContext).map((p) => p.name),
      collapsed,
      selfCallLines,
      expanded?.creators,
    );
    const scope = {
      origin: _STARTER_,
      place: origin,
      active: new Map(),
      number: "",
      depth: 0,
      kind: null,
    };
    const totalHeight = walk.block(block, scope, 56 + clearance);
    layout = {
      infos: walk.infos,
      coordinates: walk.coordinates,
      // A creation the viewer collapsed away keeps the top the expanded
      // layout gives it, as in the HTML view; a drawn one moves with its
      // «create» arrow.
      creationTops: expanded
        ? new Map([...expanded.creationTops, ...walk.creationTops])
        : walk.creationTops,
      creators: expanded?.creators ?? walk.creators,
      totalHeight,
    };
    cached.set(cacheKey, layout);
  }
  return layout;
}

export const statementInfosOf = (
  rootContext: RootContextNode | null | undefined,
  options?: LayoutOptions,
): readonly StatementInfo[] => layoutOf(rootContext, options).infos;
