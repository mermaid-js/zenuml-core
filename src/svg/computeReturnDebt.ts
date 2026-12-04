import type { VerticalCoordinates } from "@/positioning/VerticalCoordinates";
import type { StatementInfo } from "./walkStatements";

interface BlockDebt {
  owner?: StatementInfo;
  total: number;
  direct: number;
  shift: number;
}

const openBlock = (owner?: StatementInfo): BlockDebt => ({
  owner,
  total: 0,
  direct: 0,
  shift: 0,
});

/** Correct SVG layout for return gaps that the HTML block's CSS flow includes. */
export function computeReturnDebt(
  statements: readonly StatementInfo[],
  verticalCoordinates: VerticalCoordinates,
  returnHeight: number,
): Map<string, number> {
  const result = new Map<string, number>();
  const blocks = [openBlock()];
  const closeBlock = () => {
    const { owner, total, direct } = blocks.pop()!;
    if (!owner) return;
    // The first direct return doesn't shift itself. Descendant growth still counts.
    const inner = total - direct + Math.max(direct - returnHeight, 0);
    if (inner > 0) result.set(`inner:${owner.key}`, inner);
    if (owner.kind === "sync") {
      const parent = blocks[blocks.length - 1];
      parent.total += inner + (owner.assignment && !owner.isSelf ? 4 : 0);
    }
  };

  for (const info of statements) {
    const { depth } = info;
    while (blocks.length > depth + 1) closeBlock();
    while (blocks.length <= depth) blocks.push(openBlock());

    const block = blocks[depth];
    if (info.sectionReset) {
      block.total = 0;
      block.direct = 0;
    }

    const adjustment = blocks.reduce(
      (sum, { total, shift }) => sum + total + shift,
      0,
    );
    result.set(info.key, adjustment);

    // The engine already allocates space for some returns, e.g. non-final ones.
    if (
      info.kind === "return" &&
      !info.isSelf &&
      !((verticalCoordinates.getStatementCoordinate(info.key)?.height ?? 0) > 0)
    ) {
      // The first shifted sync return changes the gap from 15 to 16px. This
      // extra pixel moves following siblings without growing the occurrence.
      if (!block.direct && adjustment && info.parentBlockKind === "sync") {
        block.shift++;
      }
      block.direct += returnHeight;
      block.total += returnHeight;
    }

    if ((info.kind === "sync" || info.kind === "creation") && info.hasBlock) {
      blocks.push(openBlock(info));
    }
  }

  while (blocks.length > 1) closeBlock();
  return result;
}
