import type { RootContextNode } from "@/parser/AntlrTypes";
import { layoutOf } from "@/svg/walkStatements";

/** Created participants' tops from the shared layout walk. */
export class VerticalCoordinates {
  constructor(private readonly rootContext: RootContextNode) {}

  getCreationTop(participant: string): number | undefined {
    return layoutOf(this.rootContext).creationTops.get(participant);
  }
}
