import { layoutOf } from "@/svg/walkStatements";

/** Created participants' tops from the shared layout walk. */
export class VerticalCoordinates {
  constructor(private readonly rootContext: any) {}

  getCreationTop(participant: string): number | undefined {
    return layoutOf(this.rootContext).creationTops.get(participant);
  }
}
