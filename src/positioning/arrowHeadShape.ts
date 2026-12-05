// The shared 7×9 arrow head shape. Renderers own the enclosing box and paint.
const OPEN_PATH = "M1 1.25 L6.15 4.5 L1 7.75";
export const arrowHeadPath = (filled: boolean) =>
  filled ? OPEN_PATH + " Z" : OPEN_PATH;
