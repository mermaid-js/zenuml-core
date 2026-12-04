export const GROUP_MARGIN = 2;
export const GROUP_STROKE_WIDTH = 1;
export const GROUP_HALF_STROKE = GROUP_STROKE_WIDTH / 2;
export const GROUP_DASH_ARRAY = "4 3";

type HorizontalBox = { left: number; right: number };

/** A missing member is skipped; a temporarily hidden measurement aborts. */
export function groupBounds(
  members: readonly { name: string }[],
  boxOf: (name: string) => HorizontalBox | null | undefined,
): HorizontalBox | null {
  let left = Infinity;
  let right = -Infinity;
  for (const { name } of members) {
    const box = boxOf(name);
    if (box === null) return null;
    if (!box) continue;
    if (box.left < left) left = box.left;
    if (box.right > right) right = box.right;
  }
  return Number.isFinite(left) && Number.isFinite(right)
    ? { left, right }
    : null;
}
