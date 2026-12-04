import {
  OCCURRENCE_BAR_SIDE_WIDTH,
  OCCURRENCE_WIDTH,
} from "@/positioning/Constants";
import type { OccurrenceGeometry, ReturnGeometry } from "./geometry";
import type { StatementContext } from "./statementContext";
import type { StatementInfo } from "./walkStatements";

export interface Activation {
  occurrence?: OccurrenceGeometry;
  assignmentReturn?: ReturnGeometry;
  returnBottom?: number;
}

/** The renderers compute their own offsets; SVG call and creation share the paint records. */
export function activation(
  info: StatementInfo,
  ctx: StatementContext,
  x: number,
  y: number,
  height: number,
  reply: () => Pick<ReturnGeometry, "fromX" | "toX" | "isReverse">,
): Activation {
  if (height <= 0) return {};
  const occurrence = {
    x: x - OCCURRENCE_BAR_SIDE_WIDTH,
    y,
    height,
    width: OCCURRENCE_WIDTH,
    participantName: info.to,
  };
  const label = info.isSelf ? undefined : info.assignment?.assignee;
  if (!label) return { occurrence };
  const returnY = y + height - 2;
  return {
    occurrence,
    assignmentReturn: {
      ...reply(),
      label,
      y: returnY,
      isSelf: false,
      number: info.number
        ? `${info.number}.${(ctx.blockChildCount.get(info.number) || 0) + 1}`
        : undefined,
    },
    returnBottom: returnY + 46,
  };
}
