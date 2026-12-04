import type { FragmentSection } from "@/parser/fragmentOf";
import type { StatementCoordinate } from "../StatementCoordinate";
import { FRAGMENT_BORDER_WIDTH, FRAGMENT_GUARD_HEIGHT } from "../LayoutMetrics";
import { StatementVM } from "./StatementVM";
import type { LayoutRuntime } from "./types";

const SECTION_SEPARATOR_HEIGHT = 9; // .mt-2 and the top border
const EXCEPTION_GUARD_HEIGHT = 20;

export class FragmentMultiSectionVM extends StatementVM {
  constructor(
    statement: any,
    runtime: LayoutRuntime,
    public readonly kind: "alt" | "tcf",
    private readonly fragment: any,
    private readonly sections: FragmentSection[],
  ) {
    super(statement, runtime);
  }

  public measure(top: number, origin: string): StatementCoordinate {
    const left = this.findLeftParticipant(this.fragment, origin) || origin;
    let cursor =
      top +
      FRAGMENT_BORDER_WIDTH +
      this.metrics.fragmentHeaderHeight +
      this.measureComment(this.fragment);

    for (const { block, guardKeyword, isLeading } of this.sections) {
      // A bare else/finally has no visible row. A bare else-if/catch still
      // draws its guard and separator, even when recovery produces no block.
      if (!block && (guardKeyword === "else" || guardKeyword === "finally")) {
        continue;
      }
      if (guardKeyword !== "try") {
        cursor +=
          this.kind === "alt" ? FRAGMENT_GUARD_HEIGHT : EXCEPTION_GUARD_HEIGHT;
      }
      if (!isLeading) cursor += SECTION_SEPARATOR_HEIGHT;
      cursor = this.layoutBlock(block, left, cursor);
    }

    cursor += this.metrics.fragmentPaddingBottom + FRAGMENT_BORDER_WIDTH;
    return { top, height: cursor - top, kind: this.kind };
  }
}
