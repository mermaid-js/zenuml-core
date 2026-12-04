import type { FragmentSection } from "@/parser/fragmentOf";
import type { StatementCoordinate } from "../StatementCoordinate";
import { FRAGMENT_BORDER_WIDTH } from "../LayoutMetrics";
import { StatementVM } from "./StatementVM";
import type { LayoutRuntime } from "./types";

import { sectionLayout, SECTION_SEPARATOR_HEIGHT } from "../SectionLayout";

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

    for (const section of this.sections) {
      const { visible, separated, guardHeight } = sectionLayout(
        this.kind,
        section,
      );
      if (!visible) continue;
      cursor += guardHeight + (separated ? SECTION_SEPARATOR_HEIGHT : 0);
      cursor = this.layoutBlock(section.block, left, cursor);
    }

    cursor += this.metrics.fragmentPaddingBottom + FRAGMENT_BORDER_WIDTH;
    return { top, height: cursor - top, kind: this.kind };
  }
}
