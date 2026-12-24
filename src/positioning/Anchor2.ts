import {
  LIFELINE_WIDTH,
  OCCURRENCE_BAR_SIDE_WIDTH,
} from "@/positioning/Constants";

export default class Anchor2 {
  constructor(
    private position: number,
    private layers: number,
  ) {}

  /**
   * centerToEdge is used for translateX calculations.
   */
  centerToEdge(other: Anchor2): number {
    return other.rightEdgeOfRightWall() - this.centerOfRightWall();
  }

  centerToCenter(other: Anchor2): number {
    return other.centerOfRightWall() - this.centerOfRightWall();
  }
  /**
   * edgeOffset is used for interactionWidth calculations.
   */
  edgeOffset(other: Anchor2): number {
    const isRightToLeft = other.position < this.position;

    const from = this.facingEdge(!isRightToLeft);
    const to = other.facingEdge(isRightToLeft);
    return to - from + (isRightToLeft ? LIFELINE_WIDTH : -LIFELINE_WIDTH);
  }

  /** The painted wall on the side facing the other participant. */
  facingEdge(facesRight: boolean): number {
    return facesRight
      ? this.rightEdgeOfRightWall()
      : this.leftEdgeOfRightWall();
  }

  centerOfRightWall(): number {
    return this.layers <= 1
      ? this.position
      : this.position + OCCURRENCE_BAR_SIDE_WIDTH * (this.layers - 1);
  }

  rightEdgeOfRightWall() {
    return this.position + OCCURRENCE_BAR_SIDE_WIDTH * this.layers;
  }

  leftEdgeOfRightWall() {
    return this.layers === 0
      ? this.position
      : this.centerOfRightWall() - OCCURRENCE_BAR_SIDE_WIDTH;
  }
}
