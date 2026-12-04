/**
 * Walks the ANTLR parse tree and extracts statement metadata
 * (from, to, label, kind) that the positioning engine doesn't store.
 *
 * Returns one entry per statement, keyed by the same key used in
 * VerticalCoordinates so they can be joined.
 */
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { invocationLayoutOf } from "@/parser/InvocationLayout";
import type { Assignment } from "@/parser/Messages/Assignment";
import { _STARTER_ } from "@/parser/OrderedParticipants";
import type { FragmentKind } from "./geometry";
import { fragmentOf, type FragmentView } from "@/parser/fragmentOf";
import type { RootContextNode, BlockNode, StatNode } from "@/parser/AntlrTypes";

export interface FragmentSectionInfo {
  /** if / else if / else (alt); try / catch / finally (tcf). Unset for single-block fragments, whose guard lives on the fragment. */
  guardKeyword?: string;
  /** Guard text: the condition of if / else if, the exception of catch. */
  condition?: string;
  /** The parse tree block node for this section (used for inner statement key lookups) */
  blockNode: BlockNode | undefined;
}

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
  /** For fragments: specific fragment type */
  fragmentKind?: FragmentKind;
  /** For fragments: condition/label text */
  fragmentLabel?: string;
  fragmentHeaderLabel?: string;
  guardKeyword?: string;
  /** For fragments: section info (for alt/tcf with multiple sections) */
  fragmentSections?: FragmentSectionInfo[];
  /** Inline comment text (e.g. // String line) */
  comment?: string;
  /** The ANTLR parse tree node — needed for local participant extraction */
  statNode?: StatNode;
  /** Nesting depth of active occurrences on the sender (0 = none, 1 = one level, etc.) */
  senderOccurrenceDepth: number;
  /** Whether the target (to) already has an active occurrence (new one will be nested) */
  targetHasOccurrence?: boolean;
  /** Nesting depth of active occurrences on the target (0 = none, 1 = one level, etc.) */
  targetOccurrenceDepth?: number;
  /** Sequence number (e.g. "1", "2.1") computed from block nesting and statement index */
  number?: string;
  /** Nesting depth (0 = root block, 1 = first nested block, etc.) */
  depth: number;
  /** Kind of the parent block that contains this statement ("sync" | "creation" | null for root) */
  parentBlockKind?: "sync" | "creation" | null;
  /** True on first statement of a non-first fragment section (else, catch, finally).
   *  Used by computeReturnDebt to reset debt between independent CSS sections. */
  sectionReset?: boolean;
}

export function walkStatements(rootContext: RootContextNode): StatementInfo[] {
  const block = rootContext?.block?.();
  if (!block) return [];
  return walkBlock(block, _STARTER_, new Map(), "", 0, null, 0);
}

const walkedOnce = new WeakMap<object, readonly StatementInfo[]>();

/**
 * {@link walkStatements}, computed once per parse tree. The DOM renderer asks
 * for the list from every fragment of a diagram, so walking the tree each
 * time made a render quadratic in the number of statements.
 *
 * The result is shared between callers and must not be changed. A parse tree
 * is not changed after parsing, so the list stays valid for the tree's life.
 */
export function statementInfosOf(
  rootContext: RootContextNode | null | undefined,
): readonly StatementInfo[] {
  if (!rootContext) return [];
  let infos = walkedOnce.get(rootContext);
  if (!infos) {
    infos = walkStatements(rootContext);
    walkedOnce.set(rootContext, infos);
  }
  return infos;
}

function normalizeLabel(label: string): string {
  return label.trim();
}

function walkBlock(
  block: BlockNode,
  currentOrigin: string,
  activeOccurrences: Map<string, number>,
  parentNumber: string,
  depth: number,
  parentBlockKind: "sync" | "creation" | null,
  indexOffset: number,
): StatementInfo[] {
  const statements = block?.stat?.() || [];
  const results: StatementInfo[] = [];
  let index = 0;

  for (const stat of statements) {
    const key = createStatementKey(stat);
    if (!key) continue;

    index++;
    const ordinal = indexOffset + index;
    const number = parentNumber
      ? `${parentNumber}.${ordinal}`
      : String(ordinal);
    const comment = stat.getComment?.() || "";

    const base = { key, number, depth };
    const depthAt = (participant: string) =>
      activeOccurrences.get(participant) || 0;
    const addBlockOwner = (owner: any, kind: "sync" | "creation") => {
      const from = owner.From?.() || currentOrigin;
      const to = owner.Owner?.() || (kind === "sync" ? _STARTER_ : "");
      const { block: nested, assignment } = invocationLayoutOf(owner);
      results.push({
        ...base,
        kind,
        from,
        to,
        label: normalizeLabel(
          owner.SignatureText?.() || (kind === "creation" ? "«create»" : ""),
        ),
        isSelf: kind === "sync" && from === to,
        hasBlock: Boolean(nested),
        assignment,
        comment,
        statNode: stat,
        senderOccurrenceDepth: depthAt(from),
        targetHasOccurrence: activeOccurrences.has(to),
        // Creation uses the presence flag; the numeric depth is for sync calls.
        ...(kind === "sync" ? { targetOccurrenceDepth: depthAt(to) } : {}),
        parentBlockKind,
      });

      if (nested) {
        const inner = new Map(activeOccurrences).set(to, depthAt(to) + 1);
        results.push(
          ...walkBlock(
            nested,
            to || currentOrigin,
            inner,
            number,
            depth + 1,
            kind,
            0,
          ),
        );
      }
    };

    const message = stat.message?.();
    if (message) {
      addBlockOwner(message, "sync");
      continue;
    }

    const asyncMsg = stat.asyncMessage?.();
    if (asyncMsg) {
      const from =
        asyncMsg.From?.() ||
        asyncMsg.ProvidedFrom?.() ||
        asyncMsg.Origin?.() ||
        currentOrigin;
      const to =
        asyncMsg.Owner?.() || asyncMsg.to?.()?.getFormattedText?.() || from;
      const label = normalizeLabel(
        asyncMsg.content?.()?.getText?.() || asyncMsg.SignatureText?.() || "",
      );
      results.push({
        ...base,
        kind: "async",
        from,
        to,
        label,
        isSelf: from === to,
        hasBlock: false,
        comment,
        senderOccurrenceDepth: depthAt(from),
        targetHasOccurrence: activeOccurrences.has(to),
      });
      continue;
    }

    const creation = stat.creation?.();
    if (creation) {
      addBlockOwner(creation, "creation");
      continue;
    }

    const ret = stat.ret?.();
    if (ret) {
      const label = normalizeLabel(ret.SignatureText?.() || "");
      const asyncMessage = ret?.asyncMessage?.();
      const from = asyncMessage?.From?.() || ret?.From?.() || currentOrigin;
      const to =
        asyncMessage?.to?.()?.getFormattedText?.() ||
        ret?.ReturnTo?.() ||
        _STARTER_;
      results.push({
        ...base,
        kind: "return",
        from,
        to,
        label,
        isSelf: from === to,
        hasBlock: false,
        comment,
        senderOccurrenceDepth: depthAt(from),
        targetOccurrenceDepth: depthAt(to),
        parentBlockKind,
      });
      continue;
    }

    const divider = stat.divider?.();
    if (divider) {
      const label = normalizeLabel(
        divider.getFormattedText?.() || divider.getText?.() || "",
      );
      results.push({
        ...base,
        kind: "divider",
        from: "",
        to: "",
        label,
        isSelf: false,
        hasBlock: false,
        senderOccurrenceDepth: 0,
      });
      continue;
    }

    // Fragments — record with enriched metadata and recurse into their blocks.
    // extractFragmentInfo returns null for statements that match no known
    // fragment type (e.g. error-recovery artifacts from stray icon tokens like
    // `[rocket]`). The HTML renderer drops these (Statement.tsx renders nothing),
    // so the SVG walk skips them too instead of inventing a spurious Loop (#367).
    const view = fragmentOf(stat);
    if (!view) continue;
    const fragmentInfo = extractFragmentInfo(view);
    results.push({
      ...base,
      kind: "fragment",
      from: currentOrigin,
      to: "",
      label: fragmentInfo.label,
      isSelf: false,
      hasBlock: false,
      fragmentKind: fragmentInfo.fragmentKind,
      fragmentLabel: fragmentInfo.label,
      fragmentHeaderLabel: fragmentInfo.headerLabel,
      guardKeyword: fragmentInfo.guardKeyword,
      fragmentSections: fragmentInfo.sections,
      comment,
      statNode: stat,
      senderOccurrenceDepth: depthAt(currentOrigin),
    });
    walkFragmentBlocks(
      view,
      currentOrigin,
      results,
      activeOccurrences,
      number,
      depth,
    );
  }

  return results;
}

interface FragmentExtract {
  headerLabel?: string;
  fragmentKind: FragmentKind;
  label: string;
  guardKeyword?: string;
  sections: FragmentSectionInfo[];
}

function extractFragmentInfo(view: FragmentView): FragmentExtract {
  switch (view.kind) {
    case "ref":
      return {
        fragmentKind: "ref",
        label: view.context.getFormattedText?.() || "",
        sections: [],
      };

    case "alt":
    case "tcf": {
      const [first] = view.sections;
      return {
        fragmentKind: view.kind,
        label: first?.guardKeyword === "if" ? (first.condition ?? "") : "",
        sections: view.sections.map((section) => ({
          guardKeyword: section.guardKeyword,
          condition: section.condition,
          blockNode: section.block,
        })),
      };
    }

    default: {
      const [section] = view.sections;
      const label = section.condition ?? "";
      return {
        fragmentKind: view.kind,
        headerLabel: view.context.atom?.()?.getFormattedText?.(),
        label,
        guardKeyword: section.guardKeyword,
        sections: [{ blockNode: section.block }],
      };
    }
  }
}

function blockLength(block: BlockNode): number {
  return (block?.stat?.() || []).filter(
    (stat: StatNode) => !!createStatementKey(stat),
  ).length;
}

/** Recurse into fragment inner blocks (loop, opt, alt, try/catch, etc.) */
function walkFragmentBlocks(
  view: FragmentView,
  origin: string,
  results: StatementInfo[],
  activeOccurrences: Map<string, number>,
  parentNumber: string,
  depth: number,
): void {
  let sectionOffset = 0;
  for (const section of view.sections) {
    const block = section.block;
    if (!block) continue;
    const sectionStmts = walkBlock(
      block,
      origin,
      activeOccurrences,
      parentNumber,
      depth + 1,
      null,
      sectionOffset,
    );
    if (!section.isLeading && sectionStmts.length > 0) {
      sectionStmts[0].sectionReset = true;
    }
    results.push(...sectionStmts);
    sectionOffset += blockLength(block);
  }
}
