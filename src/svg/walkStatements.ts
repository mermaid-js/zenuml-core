/**
 * Walks the ANTLR parse tree and extracts statement metadata
 * (from, to, label, kind) that the positioning engine doesn't store.
 *
 * Returns one entry per statement, keyed by the same key used in
 * VerticalCoordinates so they can be joined.
 */
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { _STARTER_ } from "@/parser/OrderedParticipants";
import type { FragmentKind } from "./geometry";
import { fragmentOf } from "@/parser/fragmentOf";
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

    const message = stat.message?.();
    if (message) {
      const from = message.From?.() || currentOrigin;
      const to = message.Owner?.() || _STARTER_;
      const label = normalizeLabel(message.SignatureText?.() || "");
      const nestedBlock = message.braceBlock?.()?.block?.();
      results.push({
        key,
        kind: "sync",
        from,
        to,
        label,
        isSelf: from === to,
        hasBlock: !!nestedBlock,
        comment,
        statNode: stat,
        senderOccurrenceDepth: activeOccurrences.get(from) || 0,
        targetHasOccurrence: activeOccurrences.has(to),
        targetOccurrenceDepth: activeOccurrences.get(to) || 0,
        number,
        depth,
        parentBlockKind,
      });

      if (nestedBlock) {
        const innerOccs = new Map(activeOccurrences);
        innerOccs.set(to, (innerOccs.get(to) || 0) + 1);
        results.push(
          ...walkBlock(
            nestedBlock,
            to,
            innerOccs,
            number,
            depth + 1,
            "sync",
            0,
          ),
        );
      }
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
        key,
        kind: "async",
        from,
        to,
        label,
        isSelf: from === to,
        hasBlock: false,
        comment,
        senderOccurrenceDepth: activeOccurrences.get(from) || 0,
        targetHasOccurrence: activeOccurrences.has(to),
        number,
        depth,
      });
      continue;
    }

    const creation = stat.creation?.();
    if (creation) {
      const from = creation.From?.() || currentOrigin;
      const to = creation.Owner?.() || "";
      const label = normalizeLabel(creation.SignatureText?.() || "«create»");
      const creationBlock = creation.braceBlock?.()?.block?.();
      results.push({
        key,
        kind: "creation",
        from,
        to,
        label,
        isSelf: false,
        hasBlock: !!creationBlock,
        comment,
        statNode: stat,
        senderOccurrenceDepth: activeOccurrences.get(from) || 0,
        targetHasOccurrence: activeOccurrences.has(to),
        number,
        depth,
        parentBlockKind,
      });

      if (creationBlock) {
        const innerOccs = new Map(activeOccurrences);
        innerOccs.set(to, (innerOccs.get(to) || 0) + 1);
        results.push(
          ...walkBlock(
            creationBlock,
            to || currentOrigin,
            innerOccs,
            number,
            depth + 1,
            "creation",
            0,
          ),
        );
      }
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
        key,
        kind: "return",
        from,
        to,
        label,
        isSelf: from === to,
        hasBlock: false,
        comment,
        senderOccurrenceDepth: activeOccurrences.get(from) || 0,
        targetOccurrenceDepth: activeOccurrences.get(to) || 0,
        number,
        depth,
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
        key,
        kind: "divider",
        from: "",
        to: "",
        label,
        isSelf: false,
        hasBlock: false,
        senderOccurrenceDepth: 0,
        number,
        depth,
      });
      continue;
    }

    // Fragments — record with enriched metadata and recurse into their blocks.
    // extractFragmentInfo returns null for statements that match no known
    // fragment type (e.g. error-recovery artifacts from stray icon tokens like
    // `[rocket]`). The HTML renderer drops these (Statement.tsx renders nothing),
    // so the SVG walk skips them too instead of inventing a spurious Loop (#367).
    const fragmentInfo = extractFragmentInfo(stat);
    if (!fragmentInfo) continue;
    results.push({
      key,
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
      senderOccurrenceDepth: activeOccurrences.get(currentOrigin) || 0,
      number,
      depth,
    });
    walkFragmentBlocks(
      stat,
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

function extractFragmentInfo(stat: StatNode): FragmentExtract | null {
  const view = fragmentOf(stat);
  // No recognized fragment type. Rather than defaulting to a Loop fragment
  // (which produced spurious stacked loops for stray icon tokens, issue #367),
  // return null so the caller skips this statement — matching the HTML renderer.
  if (!view) return null;

  switch (view.kind) {
    case "ref":
      return {
        fragmentKind: "ref",
        label: view.context.getFormattedText?.() || "",
        sections: [],
      };

    case "alt": {
      // Guard keywords stay separate from the editable condition text.
      const sections = view.sections.map(
        (s): FragmentSectionInfo => ({
          guardKeyword: s.guardKeyword,
          condition: s.condition,
          blockNode: s.block,
        }),
      );
      const [first] = view.sections;
      const firstLabel =
        first?.guardKeyword === "if" ? (first.condition ?? "") : "";
      return { fragmentKind: "alt", label: firstLabel, sections };
    }

    case "tcf": {
      const sections = view.sections.map(
        (s): FragmentSectionInfo => ({
          guardKeyword: s.guardKeyword,
          condition: s.condition,
          blockNode: s.block,
        }),
      );
      return { fragmentKind: "tcf", label: "", sections };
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
  stat: StatNode,
  origin: string,
  results: StatementInfo[],
  activeOccurrences: Map<string, number>,
  parentNumber: string,
  depth: number,
): void {
  const view = fragmentOf(stat);
  if (!view) return;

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
