/** Listen for moves until release or cleanup. Each drag still owns its transitions. */
export function listenToPointerDrag(
  move: (event: PointerEvent) => void,
  up: (event: PointerEvent) => void,
) {
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up, { once: true });
  return () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
  };
}
